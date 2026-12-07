import type { Request, Response } from "express"
import { Types } from "mongoose"
import { z } from "zod"
import { Fixture } from "../models/Fixtures.js"

const fixtureSchema = z.object({
  competition: z
    .string()
    .trim()
    .min(1, { message: "Enter the competition name." }),
  home: z
    .string()
    .trim()
    .min(1, { message: "Enter the home team." }),
  away: z
    .string()
    .trim()
    .min(1, { message: "Enter the away team." }),
  date: z.string().refine((date) => !Number.isNaN(Date.parse(date)), {
    message: "Enter a valid match date.",
  }),
  time: z.string().trim().min(1, { message: "Enter the match time." }),
  venue: z.string().trim().min(1, { message: "Enter the venue." }),
})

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
    console.error("Fixture creation error:", error)
    return res.status(500).json({
      message:
        "We could not save this match. Please try again shortly.",
    })
  }
}

export const updateFixture = async (req: Request, res: Response) => {
  const fixtureId = req.params.id
  if (typeof fixtureId !== "string" || !Types.ObjectId.isValid(fixtureId)) {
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
    const duplicate = await Fixture.findOne({
      ...result.data,
      _id: { $ne: fixtureId },
    })
    if (duplicate) {
      return res.status(409).json({
        message:
          "A match with these details is already on the schedule.",
      })
    }

    const fixture = await Fixture.findByIdAndUpdate(fixtureId, result.data, {
      new: true,
      runValidators: true,
    })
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
    console.error("Fixture update error:", error)
    return res.status(500).json({
      message:
        "We could not update this match. Please try again shortly.",
    })
  }
}

export const deleteFixture = async (req: Request, res: Response) => {
  const fixtureId = req.params.id
  if (typeof fixtureId !== "string" || !Types.ObjectId.isValid(fixtureId)) {
    return res
      .status(400)
      .json({ message: "The selected match is invalid." })
  }

  try {
    const fixture = await Fixture.findByIdAndDelete(fixtureId)
    if (!fixture) {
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
