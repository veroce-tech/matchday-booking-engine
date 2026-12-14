import type { Request, Response } from "express"
import { startSession } from "mongoose"
import { z } from "zod"
import { Booking, type IBooking } from "../models/Booking.js"
import { BookingSeat } from "../models/BookingSeat.js"
import { Fixture } from "../models/Fixtures.js"
import { publishSeatsReleased } from "../realtime/seatReservations.js"
import { getFixtureTimingStatus } from "../utils/fixtureTiming.js"
import {
  computeSafepaySignature,
  fetchSafepayTrackerStatus,
  getSafepayConfig,
  verifySafepayWebhookSignature,
} from "../utils/safepay.js"
import { bookingResponse } from "./bookingController.js"

type PaymentOutcomeKind = "paid" | "failed" | "cancelled"

interface ApplyPaymentOutcomeInput {
  tracker: string
  outcome: PaymentOutcomeKind
  reference?: string
  paymentMethod?: string
  amountCents?: number
  currency?: string
  eventId?: string
}

type PaymentOutcomeResult =
  | { kind: "missing" }
  | { kind: "duplicate"; booking: IBooking }
  | { kind: "amount-mismatch"; booking: IBooking }
  | { kind: "invalid-transition"; booking: IBooking }
  | { kind: "updated"; booking: IBooking; releasedSeats: boolean }

const verifyQuerySchema = z.strictObject({
  bookingId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
  tracker: z.string().trim().min(1).max(128).optional(),
})

const cancelPendingSchema = z.strictObject({
  bookingId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
  tracker: z.string().trim().min(1).max(128).optional(),
})

const sandboxCompleteSchema = z.strictObject({
  bookingId: z.string().regex(/^[a-f\d]{24}$/i),
  tracker: z.string().trim().min(1).max(128),
  action: z.enum(["succeed", "fail", "cancel"]),
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

interface ParsedWebhookEvent {
  tracker: string
  outcome: PaymentOutcomeKind
  reference?: string
  paymentMethod?: string
  amountCents?: number
  currency?: string
  eventId?: string
}

export const parseSafepayWebhookPayload = (
  payload: unknown,
  headerEventId?: string,
): ParsedWebhookEvent | null => {
  if (!isRecord(payload)) return null

  const data = isRecord(payload.data)
    ? payload.data
    : isRecord(payload.notification)
      ? payload.notification
      : null
  const trackerValue =
    (data && typeof data.tracker === "string" && data.tracker) ||
    (data && isRecord(data.tracker) && typeof data.tracker.token === "string"
      ? data.tracker.token
      : undefined) ||
    (typeof payload.tracker === "string" ? payload.tracker : undefined)

  if (!trackerValue || !trackerValue.trim()) return null

  const rawEventType =
    (typeof payload.type === "string" && payload.type) ||
    (typeof payload.event_type === "string" && payload.event_type) ||
    (data && typeof data.state === "string" ? data.state : "")
  const normalized = rawEventType.toLowerCase()

  let outcome: PaymentOutcomeKind | null = null
  if (
    normalized.includes("succeeded") ||
    normalized.includes("paid") ||
    normalized.includes("tracker_ended")
  ) {
    outcome = "paid"
  } else if (normalized.includes("cancel")) {
    outcome = "cancelled"
  } else if (normalized.includes("fail")) {
    outcome = "failed"
  }
  if (!outcome) return null

  const reference =
    data && typeof data.reference === "string" ? data.reference : undefined
  const paymentMethod =
    (data && typeof data.payment_method === "string" && data.payment_method) ||
    (data && typeof data.method === "string" && data.method) ||
    undefined
  const amountCents =
    data && typeof data.amount === "number" && Number.isInteger(data.amount)
      ? data.amount
      : undefined
  const currency =
    data && typeof data.currency === "string" ? data.currency : undefined
  const eventId =
    headerEventId?.trim() ||
    (typeof payload.id === "string" && payload.id.trim()) ||
    undefined

  return {
    tracker: trackerValue.trim(),
    outcome,
    reference,
    ...(paymentMethod ? { paymentMethod } : {}),
    amountCents,
    currency,
    eventId,
  }
}

export const applySafepayPaymentOutcome = async ({
  tracker,
  outcome,
  reference,
  paymentMethod,
  amountCents,
  currency,
  eventId,
}: ApplyPaymentOutcomeInput): Promise<PaymentOutcomeResult> => {
  const session = await startSession()
  try {
    const result = await session.withTransaction<PaymentOutcomeResult>(
      async () => {
        const booking = await Booking.findOne({
          safepayTracker: tracker,
        }).session(session)
        if (!booking) return { kind: "missing" } as const

        if (eventId && booking.processedWebhookEvents.includes(eventId)) {
          return { kind: "duplicate", booking } as const
        }

        if (outcome === "paid") {
          if (
            (currency && currency.toUpperCase() !== booking.paymentCurrency) ||
            (amountCents !== undefined && amountCents < booking.totalCents)
          ) {
            return { kind: "amount-mismatch", booking } as const
          }

          if (booking.status === "confirmed" && booking.paymentStatus === "paid") {
            if (eventId) {
              booking.processedWebhookEvents.push(eventId)
              await booking.save({ session })
            }
            return { kind: "duplicate", booking } as const
          }

          if (booking.status !== "pending") {
            return { kind: "invalid-transition", booking } as const
          }

          booking.status = "confirmed"
          booking.paymentStatus = "paid"
          booking.paidAt = new Date()
          if (reference) booking.safepayReference = reference
          if (paymentMethod) booking.paymentMethod = paymentMethod
          if (eventId) booking.processedWebhookEvents.push(eventId)
          await booking.save({ session })
          return {
            kind: "updated",
            booking,
            releasedSeats: false,
          } as const
        }

        if (
          booking.status !== "pending" ||
          booking.paymentStatus === "paid" ||
          booking.paymentStatus === "refunded"
        ) {
          return { kind: "invalid-transition", booking } as const
        }

        await Fixture.updateOne(
          { _id: booking.fixture },
          { $pullAll: { soldSeats: booking.seats } },
          { session },
        )
        await BookingSeat.deleteMany({ booking: booking._id }, { session })

        booking.status = outcome
        booking.paymentStatus = outcome
        booking.cancelledAt = new Date()
        if (reference) booking.safepayReference = reference
        if (paymentMethod) booking.paymentMethod = paymentMethod
        if (eventId) booking.processedWebhookEvents.push(eventId)
        await booking.save({ session })

        return {
          kind: "updated",
          booking,
          releasedSeats: true,
        } as const
      },
    )

    if (!result) {
      throw new Error("Payment state update returned no outcome.")
    }

    if (result.kind === "updated" && result.releasedSeats) {
      publishSeatsReleased(
        result.booking.fixture.toString(),
        result.booking.seats,
      )
    }

    return result
  } finally {
    await session.endSession()
  }
}

const serializeReservationWithFixture = async (booking: IBooking) => {
  const fixture =
    booking.fixtureSnapshot ??
    (await Fixture.findById(booking.fixture).select(
      "competition home away date time venue",
    ))

  return {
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
  }
}

export const handleSafepayWebhook = async (req: Request, res: Response) => {
  const rawBody = Buffer.isBuffer(req.body)
    ? req.body
    : typeof req.body === "string"
      ? req.body
      : null
  if (!rawBody) {
    return res
      .status(400)
      .json({ message: "Webhook payload must be a raw JSON body." })
  }

  let signatureValid = false
  try {
    signatureValid = verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: req.get("X-SFPY-SIGNATURE"),
      timestampHeader: req.get("X-SFPY-TIMESTAMP"),
    })
  } catch (error) {
    console.error("Safepay webhook configuration error:", error)
    return res
      .status(500)
      .json({ message: "Payment verification is temporarily unavailable." })
  }

  if (!signatureValid) {
    return res.status(401).json({ message: "Invalid webhook signature." })
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawBody.toString("utf8"))
  } catch {
    return res.status(400).json({ message: "Malformed webhook JSON payload." })
  }

  const event = parseSafepayWebhookPayload(
    parsedJson,
    req.get("X-SFPY-EVENT-ID"),
  )
  if (!event) {
    return res
      .status(200)
      .json({ received: true, ignored: "Unsupported or incomplete event." })
  }

  try {
    const outcome = await applySafepayPaymentOutcome(event)
    if (outcome.kind === "missing") {
      return res
        .status(404)
        .json({ message: "Matching reservation tracker was not found." })
    }
    if (outcome.kind === "amount-mismatch") {
      return res
        .status(409)
        .json({ message: "Payment amount or currency did not match booking." })
    }

    return res.status(200).json({
      received: true,
      status: outcome.booking.status,
      paymentStatus: outcome.booking.paymentStatus,
    })
  } catch (error) {
    console.error("Safepay webhook processing failed:", error)
    return res
      .status(500)
      .json({ message: "Could not process Safepay webhook event." })
  }
}

export const verifySafepayPayment = async (req: Request, res: Response) => {
  const userId = req.auth?.userId
  if (!userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to verify this reservation." })
  }

  const parsed = verifyQuerySchema.safeParse(req.query)
  if (
    !parsed.success ||
    (!parsed.data.bookingId && !parsed.data.tracker)
  ) {
    return res.status(400).json({
      message: "Provide a valid reservation or Safepay tracker identifier.",
    })
  }

  const query = {
    user: userId,
    ...(parsed.data.bookingId ? { _id: parsed.data.bookingId } : {}),
    ...(parsed.data.tracker ? { safepayTracker: parsed.data.tracker } : {}),
  }

  try {
    const initialBooking = await Booking.findOne(query)
    if (!initialBooking) {
      return res
        .status(404)
        .json({ message: "We could not find this reservation." })
    }
    let booking: IBooking = initialBooking

    if (booking.status === "pending" && booking.safepayTracker) {
      const config = getSafepayConfig()
      if (config.mode === "api") {
        const verification = await fetchSafepayTrackerStatus(
          booking.safepayTracker,
          config,
        )
        if (verification.state !== "pending") {
          const outcome = await applySafepayPaymentOutcome({
            tracker: booking.safepayTracker,
            outcome: verification.state,
            reference: verification.reference,
            amountCents: verification.amountCents,
            currency: verification.currency,
          })
          if (outcome.kind !== "missing") {
            booking = outcome.booking
          }
        }
      }
    }

    const reservation = await serializeReservationWithFixture(booking)
    return res.status(200).json({
      reservation,
      verified:
        booking.status === "confirmed" && booking.paymentStatus === "paid",
    })
  } catch (error) {
    console.error("Payment verification failed:", error)
    return res.status(500).json({
      message: "We could not verify this payment right now. Please try again.",
    })
  }
}

const cancelUntrackedPendingBooking = async (
  bookingId: IBooking["_id"],
): Promise<PaymentOutcomeResult> => {
  const session = await startSession()
  try {
    const result = await session.withTransaction<PaymentOutcomeResult>(
      async () => {
        const booking = await Booking.findById(bookingId).session(session)
        if (!booking) return { kind: "missing" } as const
        if (
          booking.status !== "pending" ||
          (booking.paymentStatus !== "pending" &&
            booking.paymentStatus !== "unpaid")
        ) {
          return { kind: "invalid-transition", booking } as const
        }

        await Fixture.updateOne(
          { _id: booking.fixture },
          { $pullAll: { soldSeats: booking.seats } },
          { session },
        )
        await BookingSeat.deleteMany({ booking: booking._id }, { session })

        booking.status = "cancelled"
        booking.paymentStatus = "cancelled"
        booking.cancelledAt = new Date()
        await booking.save({ session })
        return { kind: "updated", booking, releasedSeats: true } as const
      },
    )
    if (!result) {
      throw new Error("Pending booking cancellation returned no outcome.")
    }
    if (result.kind === "updated" && result.releasedSeats) {
      publishSeatsReleased(
        result.booking.fixture.toString(),
        result.booking.seats,
      )
    }
    return result
  } finally {
    await session.endSession()
  }
}

const getBookingTimingStatus = async (booking: IBooking) => {
  const fixture =
    booking.fixtureSnapshot ??
    (await Fixture.findById(booking.fixture).select("date time"))
  if (!fixture) return "unavailable" as const
  return getFixtureTimingStatus(fixture.date, fixture.time)
}

export const cancelPendingCheckout = async (req: Request, res: Response) => {
  const userId = req.auth?.userId
  if (!userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to manage this checkout." })
  }

  const parsed = cancelPendingSchema.safeParse(req.body)
  if (
    !parsed.success ||
    (!parsed.data.bookingId && !parsed.data.tracker)
  ) {
    return res
      .status(400)
      .json({ message: "Provide a valid reservation or tracker identifier." })
  }

  try {
    const booking = await Booking.findOne({
      user: userId,
      ...(parsed.data.bookingId ? { _id: parsed.data.bookingId } : {}),
      ...(parsed.data.tracker ? { safepayTracker: parsed.data.tracker } : {}),
    })
    if (!booking) {
      return res
        .status(404)
        .json({ message: "We could not find this reservation." })
    }

    if (booking.status === "confirmed" || booking.paymentStatus === "paid") {
      return res.status(409).json({
        message:
          "This reservation has already been paid and confirmed. Cancel it from Reservation history before kickoff instead.",
        reservation: await serializeReservationWithFixture(booking),
      })
    }

    if (
      booking.status !== "pending" ||
      (booking.paymentStatus !== "pending" &&
        booking.paymentStatus !== "unpaid")
    ) {
      return res.status(409).json({
        message:
          "This checkout session has already been closed and its seats were released.",
        reservation: await serializeReservationWithFixture(booking),
      })
    }

    const timingStatus = await getBookingTimingStatus(booking)
    if (
      timingStatus === "in-progress" ||
      timingStatus === "finished" ||
      timingStatus === "unavailable"
    ) {
      return res.status(409).json({
        message:
          timingStatus === "unavailable"
            ? "This checkout session cannot be cancelled while match timing is unavailable."
            : "Checkout sessions can no longer be cancelled after kickoff.",
        reservation: await serializeReservationWithFixture(booking),
      })
    }

    const outcome = booking.safepayTracker
      ? await applySafepayPaymentOutcome({
          tracker: booking.safepayTracker,
          outcome: "cancelled",
        })
      : await cancelUntrackedPendingBooking(booking._id)

    if (outcome.kind === "missing") {
      return res
        .status(404)
        .json({ message: "We could not find this reservation." })
    }
    if (outcome.kind === "invalid-transition") {
      return res.status(409).json({
        message: "This checkout session is no longer eligible for cancellation.",
        reservation: await serializeReservationWithFixture(outcome.booking),
      })
    }

    return res.status(200).json({
      message: "Checkout cancelled and held seats were released.",
      reservation: await serializeReservationWithFixture(outcome.booking),
    })
  } catch (error) {
    console.error("Pending checkout cancellation failed:", error)
    return res.status(500).json({
      message: "We could not cancel this checkout. Please try again shortly.",
    })
  }
}

export const completeLocalSandboxPayment = async (
  req: Request,
  res: Response,
) => {
  const userId = req.auth?.userId
  if (!userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to complete sandbox checkout." })
  }

  const config = getSafepayConfig()
  if (config.mode !== "local_sandbox" || config.environment !== "sandbox") {
    return res.status(403).json({
      message:
        "Local sandbox checkout completion is disabled when Safepay API mode is active.",
    })
  }

  const parsed = sandboxCompleteSchema.safeParse(req.body)
  if (!parsed.success) {
    return res
      .status(400)
      .json({ message: "The sandbox checkout payload is invalid." })
  }

  const { bookingId, tracker, action } = parsed.data
  try {
    const booking = await Booking.findOne({
      _id: bookingId,
      user: userId,
      safepayTracker: tracker,
    })
    if (!booking) {
      return res
        .status(404)
        .json({ message: "We could not find this pending checkout session." })
    }

    if (booking.status !== "pending") {
      if (action === "cancel") {
        return res.status(409).json({
          message:
            booking.status === "confirmed"
              ? "This reservation is already paid and confirmed. Cancel it from Reservation history before kickoff instead."
              : "This checkout session has already been closed.",
        })
      }
      const targetPath =
        booking.status === "confirmed" ? "/payment/success" : "/payment/cancel"
      return res.status(200).json({
        status: booking.status,
        paymentStatus: booking.paymentStatus,
        redirectUrl: `${targetPath}?bookingId=${encodeURIComponent(bookingId)}&tracker=${encodeURIComponent(tracker)}`,
      })
    }

    const timingStatus = await getBookingTimingStatus(booking)
    if (
      action === "succeed" &&
      (timingStatus === "in-progress" ||
        timingStatus === "finished" ||
        timingStatus === "unavailable")
    ) {
      return res.status(409).json({
        message:
          "Payment cannot be completed once the match has started or timing is unavailable.",
      })
    }

    const eventType =
      action === "succeed"
        ? "payment.succeeded"
        : action === "fail"
          ? "payment.failed"
          : "payment.cancelled"

    const eventId = `evt_sandbox_${Date.now()}`
    const reference = `ch_sandbox_${bookingId.slice(-8)}`
    const webhookPayload = JSON.stringify({
      id: eventId,
      type: eventType,
      data: {
        tracker,
        reference,
        payment_method: "sandbox_card",
        amount: booking.totalCents,
        currency: "USD",
        state:
          action === "succeed"
            ? "TRACKER_ENDED"
            : action === "fail"
              ? "TRACKER_FAILED"
              : "TRACKER_CANCELLED",
      },
    })
    const signature = computeSafepaySignature(
      webhookPayload,
      config.webhookSecret,
      "sha512",
    )
    const verified = verifySafepayWebhookSignature({
      rawBody: webhookPayload,
      signatureHeader: signature,
      secret: config.webhookSecret,
    })
    if (!verified) {
      return res
        .status(500)
        .json({ message: "Sandbox webhook signature verification failed." })
    }

    const parsedEvent = parseSafepayWebhookPayload(
      JSON.parse(webhookPayload),
      eventId,
    )
    if (!parsedEvent) {
      return res
        .status(500)
        .json({ message: "Could not parse sandbox webhook event." })
    }

    const outcome = await applySafepayPaymentOutcome(parsedEvent)
    if (outcome.kind === "missing" || outcome.kind === "amount-mismatch") {
      return res.status(409).json({
        message: "We could not confirm this sandbox payment.",
      })
    }

    const targetPath =
      action === "succeed" ? "/payment/success" : "/payment/cancel"
    return res.status(200).json({
      status: outcome.booking.status,
      paymentStatus: outcome.booking.paymentStatus,
      redirectUrl: `${targetPath}?bookingId=${encodeURIComponent(bookingId)}&tracker=${encodeURIComponent(tracker)}`,
    })
  } catch (error) {
    console.error("Sandbox checkout completion failed:", error)
    return res.status(500).json({
      message: "We could not process the sandbox checkout action.",
    })
  }
}

export const PENDING_CHECKOUT_TTL_MS = 30 * 60 * 1000

const settleExpiredPendingBooking = async (
  booking: IBooking,
  mode: "api" | "local_sandbox",
  config: ReturnType<typeof getSafepayConfig>,
): Promise<boolean> => {
  if (booking.safepayTracker && mode === "api") {
    const verification = await fetchSafepayTrackerStatus(
      booking.safepayTracker,
      config,
    )
    if (verification.state === "paid") {
      await applySafepayPaymentOutcome({
        tracker: booking.safepayTracker,
        outcome: "paid",
        reference: verification.reference,
        amountCents: verification.amountCents,
        currency: verification.currency,
      })
      return false
    }
  }

  const outcome = booking.safepayTracker
    ? await applySafepayPaymentOutcome({
        tracker: booking.safepayTracker,
        outcome: "cancelled",
      })
    : await cancelUntrackedPendingBooking(booking._id)

  return outcome.kind === "updated" && outcome.releasedSeats
}

export const releaseExpiredPendingCheckouts = async (
  now = Date.now(),
  ttlMs = PENDING_CHECKOUT_TTL_MS,
): Promise<number> => {
  const cutoff = new Date(now - ttlMs)
  const staleBookings = await Booking.find({
    status: "pending",
    paymentStatus: { $in: ["pending", "unpaid"] },
    createdAt: { $lte: cutoff },
  }).limit(50)

  if (staleBookings.length === 0) return 0

  const config = getSafepayConfig()
  let releasedCount = 0
  for (const booking of staleBookings) {
    try {
      const released = await settleExpiredPendingBooking(
        booking,
        config.mode,
        config,
      )
      if (released) releasedCount += 1
    } catch (error) {
      console.error(
        `Pending checkout expiry failed for booking ${booking._id.toString()}:`,
        error,
      )
    }
  }
  return releasedCount
}
