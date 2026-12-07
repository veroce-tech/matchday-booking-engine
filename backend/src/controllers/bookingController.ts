import type { Request, Response } from "express"
import { Types } from "mongoose"
import { z } from "zod"
import { Booking } from "../models/Booking.js"
import { Fixture, type IFixture } from "../models/Fixtures.js"
import { CATEGORY_PRICES } from "../utils/bookingPricing.js"
import { getFixtureTimingStatus } from "../utils/fixtureTiming.js"

const bookingSchema = z.object({
  fixtureId: z.string().refine((value) => Types.ObjectId.isValid(value), {
    message: "The selected match is invalid.",
  }),
  category: z.enum(["pitch-side", "lower-tier", "upper-tier"]),
  seats: z
    .array(z.string().regex(/^[A-E][1-8]$/, "Select a valid seat."))
    .min(1, { message: "Select at least one seat." })
    .max(6, { message: "You may reserve up to six seats per match." })
    .refine((seats) => new Set(seats).size === seats.length, {
      message: "Select each seat only once.",
    }),
})

const bookingHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
})

const BOOKING_HISTORY_PAGE_SIZE = 20
type FixtureHistoryDetails = Pick<
  IFixture,
  "competition" | "home" | "away" | "date" | "time" | "venue"
>

export const getBookingHistory = async (req: Request, res: Response) => {
  if (!req.auth?.userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to view your reservation history." })
  }

  const result = bookingHistoryQuerySchema.safeParse(req.query)
  if (!result.success) {
    return res.status(400).json({
      message: "The requested history page is invalid.",
      errors: z.flattenError(result.error).fieldErrors,
    })
  }

  try {
    const totalReservations = await Booking.countDocuments({
      user: req.auth.userId,
    })
    const totalPages = Math.ceil(
      totalReservations / BOOKING_HISTORY_PAGE_SIZE,
    )
    const page = Math.min(result.data.page, Math.max(totalPages, 1))
    const bookings = await Booking.find({ user: req.auth.userId })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * BOOKING_HISTORY_PAGE_SIZE)
      .limit(BOOKING_HISTORY_PAGE_SIZE)
      .populate<{ fixture: FixtureHistoryDetails | null }>(
        "fixture",
        "competition home away date time venue",
      )

    return res.status(200).json({
      reservations: bookings.map((booking) => {
        const fixture = booking.fixtureSnapshot ?? booking.fixture
        return {
          _id: booking._id.toString(),
          category: booking.category,
          seats: booking.seats,
          unitPriceCents: booking.unitPriceCents,
          totalCents: booking.totalCents,
          status: booking.status,
          createdAt: booking.createdAt.toISOString(),
          fixture: fixture
            ? {
                competition: fixture.competition,
                home: fixture.home,
                away: fixture.away,
                date: fixture.date.toISOString(),
                time: fixture.time,
                venue: fixture.venue,
              }
            : null,
        }
      }),
      page,
      totalPages,
      totalReservations,
    })
  } catch (error) {
    console.error("Reservation history retrieval failed:", error)
    return res.status(500).json({
      message:
        "We could not load your reservation history. Please try again shortly.",
    })
  }
}

export const getFixtureSeats = async (req: Request, res: Response) => {
  const fixtureId = req.params.fixtureId
  if (typeof fixtureId !== "string" || !Types.ObjectId.isValid(fixtureId)) {
    return res
      .status(400)
      .json({ message: "The selected match is invalid." })
  }

  const fixture = await Fixture.findById(fixtureId).select("soldSeats")
  if (!fixture) {
    return res
      .status(404)
      .json({ message: "We could not find the requested match." })
  }

  return res.status(200).json({ occupiedSeats: fixture.soldSeats })
}

export const createBooking = async (req: Request, res: Response) => {
  if (!req.auth?.userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to reserve seats." })
  }

  const result = bookingSchema.safeParse(req.body)
  if (!result.success) {
    return res
      .status(400)
      .json({ errors: z.flattenError(result.error).fieldErrors })
  }

  const { fixtureId, category, seats } = result.data

  try {
    const selectedFixture = await Fixture.findById(fixtureId).select("date time")
    if (!selectedFixture) {
      return res
        .status(404)
        .json({ message: "We could not find the requested match." })
    }

    const timingStatus = getFixtureTimingStatus(
      selectedFixture.date,
      selectedFixture.time,
    )
    if (timingStatus !== "available") {
      const message =
        timingStatus === "booking-closed"
          ? "Ticket sales close 48 hours before kickoff."
          : timingStatus === "in-progress"
            ? "This match is already in progress."
            : timingStatus === "finished"
              ? "This match has finished."
              : "This match is unavailable for booking."
      return res.status(409).json({ message })
    }

    const fixture = await Fixture.findOneAndUpdate(
      { _id: fixtureId, soldSeats: { $nin: seats } },
      { $addToSet: { soldSeats: { $each: seats } } },
      { new: true },
    )

    if (!fixture) {
      const exists = await Fixture.exists({ _id: fixtureId })
      return res.status(exists ? 409 : 404).json({
        message: exists
          ? "One or more selected seats have just been reserved by another guest. Please choose different seats."
          : "We could not find the requested match.",
      })
    }

    const unitPriceCents = CATEGORY_PRICES[category]
    try {
      const booking = await Booking.create({
        user: req.auth.userId,
        fixture: fixtureId,
        fixtureSnapshot: {
          competition: fixture.competition,
          home: fixture.home,
          away: fixture.away,
          date: fixture.date,
          time: fixture.time,
          venue: fixture.venue,
        },
        category,
        seats,
        unitPriceCents,
        totalCents: unitPriceCents * seats.length,
        status: "confirmed",
      })

      return res.status(201).json({
        booking: {
          _id: booking._id.toString(),
          fixture: fixtureId,
          category,
          seats,
          unitPriceCents,
          totalCents: booking.totalCents,
          status: booking.status,
        },
      })
    } catch (error) {
      await Fixture.updateOne(
        { _id: fixtureId },
        { $pull: { soldSeats: { $in: seats } } },
      )
      throw error
    }
  } catch (error) {
    console.error("Booking creation error:", error)
    return res.status(500).json({
      message:
        "We could not complete your reservation. Please try again shortly.",
    })
  }
}
