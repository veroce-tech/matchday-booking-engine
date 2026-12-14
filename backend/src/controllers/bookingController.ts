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
import { hashBookingRequest } from "../utils/bookingRequest.js"
import {
  getFixtureTimingStatus,
  type FixtureTimingStatus,
} from "../utils/fixtureTiming.js"
import {
  buildSafepayCheckoutUrl,
  createSafepayCheckoutSession,
  getSafepayConfig,
} from "../utils/safepay.js"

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

export const bookingResponse = (booking: IBooking) => ({
  _id: booking._id.toString(),
  fixture: booking.fixture.toString(),
  category: booking.category,
  seats: booking.seats,
  unitPriceCents: booking.unitPriceCents,
  totalCents: booking.totalCents,
  status: booking.status,
  paymentStatus: booking.paymentStatus,
  paymentProvider: booking.paymentProvider ?? null,
  paymentCurrency: booking.paymentCurrency,
  safepayTracker: booking.safepayTracker ?? null,
  paymentOrderRef: booking.paymentOrderRef ?? null,
  paymentMethod: booking.paymentMethod ?? null,
  paidAt: booking.paidAt?.toISOString() ?? null,
})

const getClientBaseUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "")

const buildReplayCheckoutUrl = (booking: IBooking): string | null => {
  if (
    booking.status !== "pending" ||
    !booking.safepayTracker ||
    !booking.safepayToken
  ) {
    return null
  }
  const config = getSafepayConfig()
  const bookingId = booking._id.toString()
  if (config.mode === "local_sandbox") {
    const query = new URLSearchParams({
      bookingId,
      tracker: booking.safepayTracker,
      tbt: booking.safepayToken,
    })
    return `/checkout/safepay?${query.toString()}`
  }

  const clientBase = getClientBaseUrl()
  return buildSafepayCheckoutUrl(config.checkoutBaseUrl, {
    tracker: booking.safepayTracker,
    tbt: booking.safepayToken,
    redirectUrl: `${clientBase}/payment/success?bookingId=${encodeURIComponent(bookingId)}&tracker=${encodeURIComponent(booking.safepayTracker)}`,
    cancelUrl: `${clientBase}/payment/cancel?bookingId=${encodeURIComponent(bookingId)}&tracker=${encodeURIComponent(booking.safepayTracker)}`,
  })
}

const sendIdempotencyConflict = (res: Response) =>
  res.status(409).json({
    message:
      "This reservation request key was already used with different details. Please refresh your selection and try again.",
  })

const releaseFailedBookingSeats = async (booking: IBooking) => {
  let session: Awaited<ReturnType<typeof startSession>> | undefined
  try {
    const tx = await startSession()
    session = tx
    await tx.withTransaction(async () => {
      await Fixture.updateOne(
        { _id: booking.fixture },
        { $pullAll: { soldSeats: booking.seats } },
        { session: tx },
      )
      await BookingSeat.deleteMany({ booking: booking._id }, { session: tx })
      await Booking.updateOne(
        { _id: booking._id, status: "pending" },
        {
          $set: {
            status: "failed",
            paymentStatus: "failed",
            cancelledAt: new Date(),
          },
        },
        { session: tx },
      )
    })
    publishSeatsReleased(booking.fixture.toString(), booking.seats)
  } catch (cleanupError) {
    console.error("Failed booking seat cleanup error:", cleanupError)
  } finally {
    await session?.endSession()
  }
}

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
          paymentStatus: booking.paymentStatus,
          paymentCurrency: booking.paymentCurrency,
          safepayTracker: booking.safepayTracker ?? null,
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
  const customerEmail = req.auth.email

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
      if (priorBooking.requestHash !== requestHash) {
        return sendIdempotencyConflict(res)
      }
      const replayCheckoutUrl = buildReplayCheckoutUrl(priorBooking)
      return res.status(200).json({
        booking: bookingResponse(priorBooking),
        ...(replayCheckoutUrl
          ? {
              checkoutUrl: replayCheckoutUrl,
              tracker: priorBooking.safepayTracker,
            }
          : {}),
      })
    }
  } catch (error) {
    console.error("Reservation idempotency lookup failed:", error)
    return res.status(500).json({
      message:
        "We could not verify this reservation request. Please try again shortly.",
    })
  }

  const claimId = claimSeatLocksForBooking(fixtureId, seats, userId)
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

        const fixture =
          await Fixture.findById(fixtureId).session(transactionSession)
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
          status: "pending",
          paymentStatus: "pending",
          paymentProvider: "safepay",
          paymentCurrency: "USD",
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

    const booking = attempt.booking
    if (attempt.kind === "replayed") {
      const replayCheckoutUrl = buildReplayCheckoutUrl(booking)
      return res.status(200).json({
        booking: bookingResponse(booking),
        ...(replayCheckoutUrl
          ? { checkoutUrl: replayCheckoutUrl, tracker: booking.safepayTracker }
          : {}),
      })
    }

    const clientBase = getClientBaseUrl()
    const bookingId = booking._id.toString()

    try {
      const sessionResult = await createSafepayCheckoutSession({
        bookingId,
        amountCents: booking.totalCents,
        currency: "USD",
        customerEmail,
        redirectUrl: `${clientBase}/payment/success?bookingId=${encodeURIComponent(bookingId)}`,
        cancelUrl: `${clientBase}/payment/cancel?bookingId=${encodeURIComponent(bookingId)}`,
      })

      booking.safepayTracker = sessionResult.tracker
      booking.safepayToken = sessionResult.tbt
      booking.paymentOrderRef = bookingId
      await booking.save()

      publishSeatsBooked(fixtureId, seats)
      return res.status(201).json({
        booking: bookingResponse(booking),
        checkoutUrl: sessionResult.checkoutUrl,
        tracker: sessionResult.tracker,
      })
    } catch (checkoutError) {
      console.error("Safepay checkout session creation failed:", checkoutError)
      await releaseFailedBookingSeats(booking)
      return res.status(502).json({
        message:
          "We could not initialize Safepay checkout right now. Your seats were released; please try again.",
      })
    }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const priorBooking = await Booking.findOne({
        user: userId,
        idempotencyKey,
      })
      if (priorBooking) {
        if (priorBooking.requestHash !== requestHash) {
          return sendIdempotencyConflict(res)
        }
        const replayCheckoutUrl = buildReplayCheckoutUrl(priorBooking)
        return res.status(200).json({
          booking: bookingResponse(priorBooking),
          ...(replayCheckoutUrl
            ? {
                checkoutUrl: replayCheckoutUrl,
                tracker: priorBooking.safepayTracker,
              }
            : {}),
        })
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
      if (
        booking.status === "cancelled" ||
        booking.paymentStatus === "cancelled" ||
        booking.paymentStatus === "refunded"
      ) {
        return { kind: "already-cancelled" } as const
      }
      if (booking.status === "failed" || booking.paymentStatus === "failed") {
        return { kind: "failed-booking" } as const
      }
      if (booking.status === "confirmed" && booking.paymentStatus !== "paid") {
        return { kind: "invalid-payment-state" } as const
      }
      if (
        booking.status === "pending" &&
        booking.paymentStatus !== "pending" &&
        booking.paymentStatus !== "unpaid"
      ) {
        return { kind: "invalid-payment-state" } as const
      }

      const fixture = await Fixture.findById(booking.fixture).session(
        transactionSession,
      )
      const timingSource = fixture ?? booking.fixtureSnapshot
      if (!timingSource) {
        return { kind: "fixture-unavailable" } as const
      }

      const timingStatus = getFixtureTimingStatus(
        timingSource.date,
        timingSource.time,
      )
      if (timingStatus === "in-progress" || timingStatus === "finished") {
        return { kind: "too-late" } as const
      }
      if (timingStatus === "unavailable") {
        return { kind: "fixture-unavailable" } as const
      }

      if (fixture) {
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
      booking.paymentStatus =
        booking.paymentStatus === "paid" ? "refunded" : "cancelled"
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
    if (result.kind === "already-cancelled") {
      return res.status(409).json({
        message: "This reservation has already been cancelled.",
      })
    }
    if (result.kind === "failed-booking") {
      return res.status(409).json({
        message:
          "Failed reservations cannot be cancelled because no seats are held.",
      })
    }
    if (result.kind === "invalid-payment-state") {
      return res.status(409).json({
        message:
          "This reservation cannot be cancelled in its current payment state.",
      })
    }
    if (result.kind === "too-late") {
      return res.status(409).json({
        message: "Reservations can no longer be cancelled after kickoff.",
      })
    }
    if (result.kind === "fixture-unavailable") {
      return res.status(409).json({
        message:
          "This reservation cannot be cancelled while match timing is unavailable.",
      })
    }
    if (result.kind === "seat-conflict") {
      return res.status(409).json({
        message:
          "We could not release these seats because their availability changed. Please contact guest services.",
      })
    }

    const booking = result.booking
    publishSeatsReleased(booking.fixture.toString(), booking.seats)
    return res.status(200).json({
      message:
        "Your reservation has been cancelled and the seats are available again.",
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
