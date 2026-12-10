import type { Request, Response } from "express"
import { startSession } from "mongoose"
import { z } from "zod"
import { Booking, type IBooking } from "../models/Booking.js"
import { BookingSeat } from "../models/BookingSeat.js"
import { Fixture, type IFixture } from "../models/Fixtures.js"
import {
  claimSeatLocksForBooking,
  publishSeatsBooked,
  publishSeatsReleased,
  releaseBookingClaims,
} from "../realtime/seatReservations.js"
import { CATEGORY_PRICES } from "../utils/bookingPricing.js"
import {
  getFixtureTimingStatus,
  type FixtureTimingStatus,
} from "../utils/fixtureTiming.js"
import { hashBookingRequest } from "../utils/bookingRequest.js"

const bookingSchema = z.strictObject({
  fixtureId: z.string().regex(/^[a-f\d]{24}$/i, {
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

const bookingHistoryQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
})

const idempotencyKeySchema = z.string().uuid()
const BOOKING_HISTORY_PAGE_SIZE = 20
type BookingAttempt =
  | { kind: "created"; booking: IBooking }
  | { kind: "replayed"; booking: IBooking }
  | { kind: "occupied" }
  | { kind: "missing" }
  | { kind: "timing"; status: FixtureTimingStatus }
  | { kind: "idempotency-conflict" }

type FixtureHistoryDetails = Pick<
  IFixture,
  "competition" | "home" | "away" | "date" | "time" | "venue"
>

const isDuplicateKeyError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000

const bookingResponse = (booking: IBooking) => ({
  _id: booking._id.toString(),
  fixture: booking.fixture.toString(),
  category: booking.category,
  seats: booking.seats,
  unitPriceCents: booking.unitPriceCents,
  totalCents: booking.totalCents,
  status: booking.status,
})

const sendIdempotencyConflict = (res: Response) =>
  res.status(409).json({
    message:
      "This reservation request key was already used with different details. Please refresh your selection and try again.",
  })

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
  if (typeof fixtureId !== "string" || !/^[a-f\d]{24}$/i.test(fixtureId)) {
    return res
      .status(400)
      .json({ message: "The selected match is invalid." })
  }

  try {
    const fixture = await Fixture.findById(fixtureId).select("soldSeats")
    if (!fixture) {
      return res
        .status(404)
        .json({ message: "We could not find the requested match." })
    }

    return res.status(200).json({ occupiedSeats: fixture.soldSeats })
  } catch (error) {
    console.error("Fixture seat availability retrieval failed:", error)
    return res.status(500).json({
      message:
        "We could not load seat availability for this match. Please try again shortly.",
    })
  }
}

export const getBookingDetails = async (req: Request, res: Response) => {
  const userId = req.auth?.userId
  const bookingId = req.params.bookingId
  if (!userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to view this reservation." })
  }
  if (typeof bookingId !== "string" || !/^[a-f\d]{24}$/i.test(bookingId)) {
    return res.status(400).json({ message: "The reservation is invalid." })
  }

  try {
    const booking = await Booking.findOne({ _id: bookingId, user: userId })
    if (!booking) {
      return res
        .status(404)
        .json({ message: "We could not find this reservation." })
    }

    const fixture =
      booking.fixtureSnapshot ??
      (await Fixture.findById(booking.fixture).select(
        "competition home away date time venue",
      ))
    return res.status(200).json({
      reservation: {
        ...bookingResponse(booking),
        createdAt: booking.createdAt.toISOString(),
        cancelledAt: booking.cancelledAt?.toISOString() ?? null,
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
      },
    })
  } catch (error) {
    console.error("Reservation detail retrieval failed:", error)
    return res.status(500).json({
      message: "We could not load this reservation. Please try again shortly.",
    })
  }
}

export const createBooking = async (req: Request, res: Response) => {
  if (!req.auth?.userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to reserve seats." })
  }
  const userId = req.auth.userId

  const result = bookingSchema.safeParse(req.body)
  if (!result.success) {
    return res
      .status(400)
      .json({ errors: z.flattenError(result.error).fieldErrors })
  }

  const { fixtureId, category, seats } = result.data
  const idempotencyResult = idempotencyKeySchema.safeParse(
    req.get("Idempotency-Key"),
  )
  if (!idempotencyResult.success) {
    return res.status(400).json({
      message: "A valid Idempotency-Key header is required for reservations.",
    })
  }
  const idempotencyKey = idempotencyResult.data
  const requestHash = hashBookingRequest(fixtureId, category, seats)

  try {
    const priorBooking = await Booking.findOne({
      user: userId,
      idempotencyKey,
    })
    if (priorBooking) {
      return priorBooking.requestHash === requestHash
        ? res.status(200).json({ booking: bookingResponse(priorBooking) })
        : sendIdempotencyConflict(res)
    }
  } catch (error) {
    console.error("Reservation idempotency lookup failed:", error)
    return res.status(500).json({
      message:
        "We could not verify this reservation request. Please try again shortly.",
    })
  }

  const claimId = claimSeatLocksForBooking(
    fixtureId,
    seats,
    userId,
  )
  if (!claimId) {
    return res.status(409).json({
      message:
        "One or more selected seats are temporarily held by another guest. Please choose different seats.",
    })
  }

  let session: Awaited<ReturnType<typeof startSession>> | undefined
  try {
    const transactionSession = await startSession()
    session = transactionSession
    const unitPriceCents = CATEGORY_PRICES[category]

    const attempt = await transactionSession.withTransaction<BookingAttempt>(
      async () => {
        const existingBooking = await Booking.findOne({
          user: userId,
          idempotencyKey,
        }).session(transactionSession)
        if (existingBooking) {
          return existingBooking.requestHash === requestHash
            ? ({ kind: "replayed", booking: existingBooking } as const)
            : ({ kind: "idempotency-conflict" } as const)
        }

        const fixture = await Fixture.findById(fixtureId).session(
          transactionSession,
        )
        if (!fixture) {
          return { kind: "missing" } as const
        }

        const timingStatus = getFixtureTimingStatus(fixture.date, fixture.time)
        if (timingStatus !== "available") {
          return { kind: "timing", status: timingStatus } as const
        }

        const updatedFixture = await Fixture.findOneAndUpdate(
          { _id: fixtureId, soldSeats: { $nin: seats } },
          { $addToSet: { soldSeats: { $each: seats } } },
          {
            new: true,
            runValidators: true,
            session: transactionSession,
          },
        )

        if (!updatedFixture) {
          const exists = await Fixture.exists({ _id: fixtureId }).session(
            transactionSession,
          )
          return { kind: exists ? "occupied" : "missing" } as const
        }

        const booking = new Booking({
          user: userId,
          fixture: fixtureId,
          fixtureSnapshot: {
            competition: updatedFixture.competition,
            home: updatedFixture.home,
            away: updatedFixture.away,
            date: updatedFixture.date,
            time: updatedFixture.time,
            venue: updatedFixture.venue,
          },
          category,
          seats,
          unitPriceCents,
          totalCents: unitPriceCents * seats.length,
          status: "confirmed",
          idempotencyKey,
          requestHash,
        })
        await booking.save({ session: transactionSession })
        await BookingSeat.insertMany(
          seats.map((seat) => ({
            fixture: updatedFixture._id,
            booking: booking._id,
            user: userId,
            seat,
          })),
          { session: transactionSession },
        )
        return { kind: "created", booking } as const
      },
    )

    if (!attempt) {
      throw new Error("The booking transaction returned no outcome.")
    }

    if (attempt.kind === "missing") {
      return res
        .status(404)
        .json({ message: "We could not find the requested match." })
    }
    if (attempt.kind === "idempotency-conflict") {
      return sendIdempotencyConflict(res)
    }
    if (attempt.kind === "occupied") {
      return res.status(409).json({
        message:
          "One or more selected seats have just been reserved by another guest. Please choose different seats.",
      })
    }
    if (attempt.kind === "timing") {
      const message =
        attempt.status === "booking-closed"
          ? "Ticket sales close 72 hours before kickoff."
          : attempt.status === "in-progress"
            ? "This match is already in progress."
            : attempt.status === "finished"
              ? "This match has finished."
              : "This match is unavailable for booking."
      return res.status(409).json({ message })
    }

    publishSeatsBooked(fixtureId, seats)
    return res
      .status(attempt.kind === "replayed" ? 200 : 201)
      .json({ booking: bookingResponse(attempt.booking) })
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const priorBooking = await Booking.findOne({
        user: userId,
        idempotencyKey,
      })
      if (priorBooking) {
        return priorBooking.requestHash === requestHash
          ? res.status(200).json({ booking: bookingResponse(priorBooking) })
          : sendIdempotencyConflict(res)
      }
      return res.status(409).json({
        message:
          "One or more selected seats have just been reserved by another guest. Please choose different seats.",
      })
    }
    console.error("Booking creation error:", error)
    return res.status(500).json({
      message:
        "We could not complete your reservation. Please try again shortly.",
    })
  } finally {
    releaseBookingClaims(fixtureId, seats, claimId)
    await session?.endSession()
  }
}

export const cancelBooking = async (req: Request, res: Response) => {
  const userId = req.auth?.userId
  const bookingId = req.params.bookingId
  if (!userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to cancel this reservation." })
  }
  if (typeof bookingId !== "string" || !/^[a-f\d]{24}$/i.test(bookingId)) {
    return res.status(400).json({ message: "The reservation is invalid." })
  }

  let session: Awaited<ReturnType<typeof startSession>> | undefined
  try {
    const transactionSession = await startSession()
    session = transactionSession
    const result = await transactionSession.withTransaction(async () => {
      const booking = await Booking.findOne({
        _id: bookingId,
        user: userId,
      }).session(transactionSession)
      if (!booking) return { kind: "missing" } as const
      if (booking.status === "cancelled") {
        return { kind: "already-cancelled", booking } as const
      }

      const fixture = await Fixture.findById(booking.fixture).session(
        transactionSession,
      )
      if (fixture) {
        const status = getFixtureTimingStatus(fixture.date, fixture.time)
        if (status === "in-progress" || status === "finished") {
          return { kind: "too-late" } as const
        }
        if (status === "unavailable") {
          return { kind: "fixture-unavailable" } as const
        }

        const updatedFixture = await Fixture.findOneAndUpdate(
          {
            _id: fixture._id,
            soldSeats: { $all: booking.seats },
          },
          { $pullAll: { soldSeats: booking.seats } },
          { new: true, session: transactionSession },
        )
        if (!updatedFixture) return { kind: "seat-conflict" } as const
      }

      booking.status = "cancelled"
      booking.cancelledAt = new Date()
      await booking.save({ session: transactionSession })
      await BookingSeat.deleteMany(
        { booking: booking._id },
        { session: transactionSession },
      )
      return { kind: "cancelled", booking } as const
    })

    if (!result) {
      throw new Error("The cancellation transaction returned no outcome.")
    }
    if (result.kind === "missing") {
      return res
        .status(404)
        .json({ message: "We could not find this reservation." })
    }
    if (result.kind === "too-late") {
      return res.status(409).json({
        message: "Reservations can no longer be cancelled after kickoff.",
      })
    }
    if (result.kind === "fixture-unavailable") {
      return res.status(409).json({
        message: "This reservation cannot be cancelled while match timing is unavailable.",
      })
    }
    if (result.kind === "seat-conflict") {
      return res.status(409).json({
        message:
          "We could not release these seats because their availability changed. Please contact guest services.",
      })
    }

    const booking = result.booking
    if (result.kind === "cancelled") {
      publishSeatsReleased(booking.fixture.toString(), booking.seats)
    }
    return res.status(200).json({
      message:
        result.kind === "already-cancelled"
          ? "This reservation has already been cancelled."
          : "Your reservation has been cancelled and the seats are available again.",
      reservation: bookingResponse(booking),
    })
  } catch (error) {
    console.error("Reservation cancellation failed:", error)
    return res.status(500).json({
      message:
        "We could not cancel this reservation. Please try again shortly.",
    })
  } finally {
    await session?.endSession()
  }
}
