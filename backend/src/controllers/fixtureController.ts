import type { Request, Response } from "express"
import { startSession } from "mongoose"
import { z } from "zod"
import { Booking } from "../models/Booking.js"
import { Fixture } from "../models/Fixtures.js"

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
        message:
          "A match with these details is already on the schedule.",
      })
    }

    const fixture = await Fixture.create(result.data)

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
      message:
        "We could not save this match. Please try again shortly.",
    })
  }
}

export const updateFixture = async (req: Request, res: Response) => {
  const fixtureId = req.params.id
  if (typeof fixtureId !== "string" || !/^[a-f\d]{24}$/i.test(fixtureId)) {
    return res
      .status(400)
      .json({ message: "The selected match is invalid." })
  }

  const result = fixtureSchema.safeParse(req.body)
  if (!result.success) {
    return res
      .status(400)
      .json({ errors: z.flattenError(result.error).fieldErrors })
  }

  try {
    const fixture = await Fixture.findOneAndUpdate(
      { _id: fixtureId },
      { $set: result.data },
      { new: true, runValidators: true },
    )
    if (!fixture) {
      return res
        .status(404)
        .json({ message: "We could not find the requested match." })
    }

    return res.status(200).json({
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
    console.error("Fixture update error:", error)
    return res.status(500).json({
      message:
        "We could not update this match. Please try again shortly.",
    })
  }
}

export const deleteFixture = async (req: Request, res: Response) => {
  const fixtureId = req.params.id
  if (typeof fixtureId !== "string" || !/^[a-f\d]{24}$/i.test(fixtureId)) {
    return res
      .status(400)
      .json({ message: "The selected match is invalid." })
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

      const fixture = await Fixture.findOneAndDelete({ _id: fixtureId }).session(
        transactionSession,
      )
      return fixture
        ? ({ kind: "deleted" } as const)
        : ({ kind: "missing" } as const)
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
      message:
        "We could not remove this match. Please try again shortly.",
    })
  } finally {
    await session?.endSession()
  }
}

export const getFixtures = async (_req: Request, res: Response) => {
  try {
    const fixtures = await Fixture.find().sort({ date: 1, time: 1 })
    return res.status(200).json({ fixtures })
  } catch (error) {
    console.error("Fixture retrieval error:", error)
    return res.status(500).json({
      message:
        "We could not load matches. Please try again shortly.",
    })
  }
}
