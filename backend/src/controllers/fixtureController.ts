import type { Request, Response } from "express"
import { startSession, type Types } from "mongoose"
import { z } from "zod"
import { Booking } from "../models/Booking.js"
import { FixtureHistory } from "../models/FixtureHistory.js"
import { Fixture } from "../models/Fixtures.js"
import { isFixtureVisibleInActiveSchedule } from "../utils/fixtureTiming.js"

const fixtureSchema = z.strictObject({
  competition: z
    .string()
    .trim()
    .min(1, { message: "Enter the competition name." })
    .max(100),
  home: z
    .string()
    .trim()
    .min(1, { message: "Enter the home team." })
    .max(100),
  away: z
    .string()
    .trim()
    .min(1, { message: "Enter the away team." })
    .max(100),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid match date.")
    .refine((date) => {
      const parsed = new Date(`${date}T00:00:00.000Z`)
      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date
      )
    }, "Enter a valid match date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: "Enter a valid kickoff time.",
  }),
  venue: z
    .string()
    .trim()
    .min(1, { message: "Enter the venue." })
    .max(100),
})

const isDuplicateKeyError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000

const recordFixtureHistory = async (
  fixtureId: Types.ObjectId | string,
  fields: {
    competition: string
    home: string
    away: string
    date: Date
    time: string
    venue: string
    editedAt?: Date
    isDeleted: boolean
    deletedAt?: Date
  },
) => {
  await FixtureHistory.findOneAndUpdate(
    { fixtureId },
    { $set: { fixtureId, ...fields } },
    { upsert: true, new: true },
  )
}

export const newFixture = async (req: Request, res: Response) => {
  try {
    const result = fixtureSchema.safeParse(req.body)
    if (!result.success) {
      return res
        .status(400)
        .json({ errors: z.flattenError(result.error).fieldErrors })
    }

    const existingFixture = await Fixture.findOne(result.data)
    if (existingFixture) {
      return res.status(409).json({
        message: "A match with these details is already on the schedule.",
      })
    }

    const fixture = await Fixture.create(result.data)
    await recordFixtureHistory(fixture._id, {
      competition: fixture.competition,
      home: fixture.home,
      away: fixture.away,
      date: fixture.date,
      time: fixture.time,
      venue: fixture.venue,
      isDeleted: false,
    })

    return res.status(201).json({
      fixture: {
        competition: fixture.competition,
        home: fixture.home,
        away: fixture.away,
        date: fixture.date,
        time: fixture.time,
        venue: fixture.venue,
        _id: fixture._id.toString(),
      },
    })
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        message: "A match with these details is already on the schedule.",
      })
    }
    console.error("Fixture creation error:", error)
    return res.status(500).json({
      message: "We could not save this match. Please try again shortly.",
    })
  }
}

export const updateFixture = async (req: Request, res: Response) => {
  const fixtureId = req.params.id
  if (typeof fixtureId !== "string" || !/^[a-f\d]{24}$/i.test(fixtureId)) {
    return res.status(400).json({ message: "The selected match is invalid." })
  }

  const result = fixtureSchema.safeParse(req.body)
  if (!result.success) {
    return res
      .status(400)
      .json({ errors: z.flattenError(result.error).fieldErrors })
  }

  try {
    const editedAt = new Date()
    const fixture = await Fixture.findOneAndUpdate(
      { _id: fixtureId },
      { $set: { ...result.data, lastEditedAt: editedAt } },
      { new: true, runValidators: true },
    )
    if (!fixture) {
      return res
        .status(404)
        .json({ message: "We could not find the requested match." })
    }

    await recordFixtureHistory(fixture._id, {
      competition: fixture.competition,
      home: fixture.home,
      away: fixture.away,
      date: fixture.date,
      time: fixture.time,
      venue: fixture.venue,
      editedAt,
      isDeleted: false,
    })

    return res.status(200).json({
      fixture: {
        competition: fixture.competition,
        home: fixture.home,
        away: fixture.away,
        date: fixture.date,
        time: fixture.time,
        venue: fixture.venue,
        lastEditedAt: fixture.lastEditedAt?.toISOString() ?? null,
        _id: fixture._id.toString(),
      },
    })
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        message: "A match with these details is already on the schedule.",
      })
    }
    console.error("Fixture update error:", error)
    return res.status(500).json({
      message: "We could not update this match. Please try again shortly.",
    })
  }
}

export const deleteFixture = async (req: Request, res: Response) => {
  const fixtureId = req.params.id
  if (typeof fixtureId !== "string" || !/^[a-f\d]{24}$/i.test(fixtureId)) {
    return res.status(400).json({ message: "The selected match is invalid." })
  }

  let session: Awaited<ReturnType<typeof startSession>> | undefined
  try {
    const transactionSession = await startSession()
    session = transactionSession
    const outcome = await transactionSession.withTransaction(async () => {
      const hasBookings = await Booking.exists({ fixture: fixtureId }).session(
        transactionSession,
      )
      if (hasBookings) return { kind: "bookings-exist" } as const

      const fixture = await Fixture.findOneAndDelete({
        _id: fixtureId,
      }).session(transactionSession)
      if (!fixture) return { kind: "missing" } as const

      const deletedAt = new Date()
      await FixtureHistory.findOneAndUpdate(
        { fixtureId: fixture._id },
        {
          $set: {
            fixtureId: fixture._id,
            competition: fixture.competition,
            home: fixture.home,
            away: fixture.away,
            date: fixture.date,
            time: fixture.time,
            venue: fixture.venue,
            ...(fixture.lastEditedAt
              ? { editedAt: fixture.lastEditedAt }
              : {}),
            isDeleted: true,
            deletedAt,
          },
        },
        { upsert: true, new: true, session: transactionSession },
      )

      return { kind: "deleted" } as const
    })

    if (!outcome) {
      throw new Error("The fixture deletion transaction returned no outcome.")
    }
    if (outcome.kind === "bookings-exist") {
      return res.status(409).json({
        message:
          "This match cannot be removed because reservations are associated with it.",
      })
    }
    if (outcome.kind === "missing") {
      return res
        .status(404)
        .json({ message: "We could not find the requested match." })
    }

    return res
      .status(200)
      .json({ message: "The match has been removed from the schedule." })
  } catch (error) {
    console.error("Fixture deletion error:", error)
    return res.status(500).json({
      message: "We could not remove this match. Please try again shortly.",
    })
  } finally {
    await session?.endSession()
  }
}

export const getFixtures = async (_req: Request, res: Response) => {
  try {
    const allFixtures = await Fixture.find().sort({ date: 1, time: 1 })
    const now = Date.now()
    const fixtures = allFixtures.filter((fixture) =>
      isFixtureVisibleInActiveSchedule(fixture.date, fixture.time, now),
    )
    return res.status(200).json({ fixtures })
  } catch (error) {
    console.error("Fixture retrieval error:", error)
    return res.status(500).json({
      message: "We could not load matches. Please try again shortly.",
    })
  }
}

export interface FixtureHistoryEntry {
  _id: string
  competition: string
  home: string
  away: string
  date: string
  time: string
  venue: string
  editedAt: string | null
  isDeleted: boolean
  deletedAt: string | null
}

export const getFixtureHistory = async (req: Request, res: Response) => {
  if (!req.auth) {
    return res
      .status(401)
      .json({ message: "Please sign in to view fixture history." })
  }
  if (req.auth.role !== "admin") {
    return res
      .status(403)
      .json({ message: "Only administrators can view fixture history." })
  }

  try {
    const [activeFixtures, historyRecords] = await Promise.all([
      Fixture.find().sort({ date: 1, time: 1 }),
      FixtureHistory.find().sort({ date: 1, time: 1 }),
    ])

    const byId = new Map<string, FixtureHistoryEntry>()

    for (const record of historyRecords) {
      const id = record.fixtureId.toString()
      byId.set(id, {
        _id: id,
        competition: record.competition,
        home: record.home,
        away: record.away,
        date: record.date.toISOString(),
        time: record.time,
        venue: record.venue,
        editedAt: record.editedAt?.toISOString() ?? null,
        isDeleted: record.isDeleted,
        deletedAt: record.deletedAt?.toISOString() ?? null,
      })
    }

    for (const fixture of activeFixtures) {
      const id = fixture._id.toString()
      const existing = byId.get(id)
      const editedAt =
        fixture.lastEditedAt?.toISOString() ?? existing?.editedAt ?? null
      byId.set(id, {
        _id: id,
        competition: fixture.competition,
        home: fixture.home,
        away: fixture.away,
        date: fixture.date.toISOString(),
        time: fixture.time,
        venue: fixture.venue,
        editedAt,
        isDeleted: false,
        deletedAt: null,
      })
    }

    const fixtures = Array.from(byId.values()).sort((a, b) => {
      const dateDiff = Date.parse(a.date) - Date.parse(b.date)
      if (dateDiff !== 0) return dateDiff
      return a.time.localeCompare(b.time)
    })

    return res.status(200).json({ fixtures })
  } catch (error) {
    console.error("Fixture history retrieval error:", error)
    return res.status(500).json({
      message:
        "We could not load the fixture history. Please try again shortly.",
    })
  }
}
