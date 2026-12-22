import { useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"
import useCurrentTime from "../hooks/useCurrentTime"
import { apiUrl } from "../utils/api"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
  getFixtureTimingStatus,
} from "../utils/fixtureTiming"
import ConfirmDialog from "./ConfirmDialog"
import { CalendarIcon, MapPinIcon } from "./ui/Icons"

interface ReservationFixture {
  competition: string
  home: string
  away: string
  date: string
  time: string
  venue: string
}

type BookingStatus = "pending" | "confirmed" | "cancelled" | "failed"

interface Reservation {
  _id: string
  category: string
  seats: string[]
  unitPriceCents: number
  totalCents: number
  status: BookingStatus
  paymentStatus?: string
  safepayTracker?: string | null
  createdAt: string
  cancelledAt: string | null
  fixture: ReservationFixture | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0

const parseFixture = (value: unknown): ReservationFixture | null => {
  if (!isRecord(value)) return null
  const { competition, home, away, date, time, venue } = value
  if (
    !isString(competition) ||
    !isString(home) ||
    !isString(away) ||
    !isString(date) ||
    Number.isNaN(Date.parse(date)) ||
    !isString(time) ||
    !isString(venue)
  ) {
    return null
  }
  return { competition, home, away, date, time, venue }
}

const parseReservation = (value: unknown): Reservation | null => {
  if (!isRecord(value)) return null
  const {
    _id,
    category,
    seats,
    unitPriceCents,
    totalCents,
    status,
    paymentStatus,
    safepayTracker,
    createdAt,
    cancelledAt,
    fixture,
  } = value
  const parsedFixture = fixture === null ? null : parseFixture(fixture)
  if (
    !isString(_id) ||
    !isString(category) ||
    !Array.isArray(seats) ||
    !seats.every(isString) ||
    typeof unitPriceCents !== "number" ||
    !Number.isInteger(unitPriceCents) ||
    typeof totalCents !== "number" ||
    !Number.isInteger(totalCents) ||
    (status !== "pending" &&
      status !== "confirmed" &&
      status !== "cancelled" &&
      status !== "failed") ||
    !isString(createdAt) ||
    Number.isNaN(Date.parse(createdAt)) ||
    (cancelledAt !== null &&
      (!isString(cancelledAt) || Number.isNaN(Date.parse(cancelledAt)))) ||
    (fixture !== null && parsedFixture === null)
  ) {
    return null
  }
  return {
    _id,
    category,
    seats,
    unitPriceCents,
    totalCents,
    status,
    ...(typeof paymentStatus === "string" ? { paymentStatus } : {}),
    ...(typeof safepayTracker === "string" || safepayTracker === null
      ? { safepayTracker }
      : {}),
    createdAt,
    cancelledAt,
    fixture: parsedFixture,
  }
}

const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  })

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(value))

const formatCategory = (category: string) =>
  category
    .split("-")
    .map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`)
    .join(" ")

export default function BookingDetails() {
  const { bookingId } = useParams()
  const now = useCurrentTime()
  const [reservation, setReservation] = useState<Reservation | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const loadReservation = async () => {
      if (!bookingId) return
      try {
        const response = await fetch(
          apiUrl(`/api/auth/booking/${encodeURIComponent(bookingId)}`),
          { credentials: "include", signal: controller.signal },
        )
        const data: unknown = await response.json()
        if (!response.ok) {
          setError(
            isRecord(data) && isString(data.message)
              ? data.message
              : "We could not load this reservation.",
          )
          return
        }

        const parsed = isRecord(data)
          ? parseReservation(data.reservation)
          : null
        if (!parsed) {
          throw new Error("The reservation detail response is invalid.")
        }
        setReservation(parsed)
      } catch (requestError) {
        if (!controller.signal.aborted) {
          console.error("Reservation detail request failed:", requestError)
          setError(
            "We could not load this reservation. Please try again shortly.",
          )
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadReservation()
    return () => controller.abort()
  }, [bookingId])

  const cancelReservation = async () => {
    if (!bookingId) return
    setSubmitting(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch(
        apiUrl(`/api/auth/booking/${encodeURIComponent(bookingId)}`),
        { method: "DELETE", credentials: "include" },
      )
      const data: unknown = await response.json()
      if (!response.ok) {
        setError(
          isRecord(data) && isString(data.message)
            ? data.message
            : "We could not cancel this reservation.",
        )
        return
      }

      setReservation((current) =>
        current
          ? {
              ...current,
              status: "cancelled",
              cancelledAt: new Date().toISOString(),
            }
          : current,
      )
      setNotice(
        isRecord(data) && isString(data.message)
          ? data.message
          : "Your reservation has been cancelled.",
      )
      setShowCancelConfirm(false)
    } catch (requestError) {
      console.error("Reservation cancellation request failed:", requestError)
      setError("We could not cancel this reservation. Please try again shortly.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <Link
        to="/history"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-champagne hover:text-beige hover:underline"
      >
        ← Back to reservation history
      </Link>

      {!bookingId ? (
        <p className="py-12 text-sm text-champagne" role="alert">
          The reservation could not be found.
        </p>
      ) : loading ? (
        <div className="luxury-card mt-6 flex items-center gap-3 p-6 text-sm text-text-muted" role="status">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
          Loading reservation details…
        </div>
      ) : error && !reservation ? (
        <div className="luxury-card mt-6 p-7 text-sm text-champagne" role="alert">
          {error}
        </div>
      ) : reservation ? (
        <section className="luxury-card mt-6 overflow-hidden">
          <div className="h-1 bg-linear-to-r from-champagne/70 via-champagne/25 to-transparent" />
          <div className="p-6 sm:p-9">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
                  Reservation pass
                </p>
                <h1 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
                  {reservation.fixture
                    ? `${reservation.fixture.home} vs ${reservation.fixture.away}`
                    : "Fixture details unavailable"}
                </h1>
                {reservation.fixture ? (
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-text-muted">
                    <span>{reservation.fixture.competition}</span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarIcon className="h-4 w-4 text-champagne" />
                      {formatFixtureKickoffDate(
                        reservation.fixture.date,
                        reservation.fixture.time,
                      )}{" "}
                      ·{" "}
                      {formatFixtureKickoffTime(
                        reservation.fixture.date,
                        reservation.fixture.time,
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPinIcon className="h-4 w-4 text-champagne" />
                      {reservation.fixture.venue}
                    </span>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-text-muted">
                    The fixture details are no longer available.
                  </p>
                )}
              </div>
              <span
                className={`rounded-full border px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${
                  reservation.status === "confirmed"
                    ? "border-success/40 bg-success/10 text-success"
                    : reservation.status === "pending"
                      ? "border-champagne/40 bg-champagne/10 text-champagne"
                      : "border-border text-text-muted"
                }`}
              >
                {reservation.status}
              </span>
            </div>

            <dl className="mt-8 grid gap-6 border-t border-border-subtle pt-6 sm:grid-cols-2">
              <div>
                <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                  Reservation reference
                </dt>
                <dd className="mt-1 break-all font-mono text-sm text-beige">
                  {reservation._id}
                </dd>
              </div>
              <div>
                <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                  Seating tier
                </dt>
                <dd className="mt-1 text-sm font-medium text-beige">
                  {formatCategory(reservation.category)}
                </dd>
              </div>
              <div>
                <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                  Seats
                </dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {reservation.seats.map((seat) => (
                    <span
                      key={seat}
                      className="rounded-lg border border-champagne/35 bg-champagne/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-champagne"
                    >
                      {seat}
                    </span>
                  ))}
                </dd>
              </div>
              <div>
                <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                  Reserved on
                </dt>
                <dd className="mt-1 text-sm font-medium text-beige">
                  {formatDate(reservation.createdAt)}
                </dd>
              </div>
              {reservation.cancelledAt && (
                <div>
                  <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                    Cancelled on
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-beige">
                    {formatDate(reservation.cancelledAt)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                  Total
                </dt>
                <dd className="mt-1 font-display text-2xl font-semibold tabular-nums text-champagne">
                  {formatPrice(reservation.totalCents)}
                </dd>
                <p className="mt-1 text-xs text-text-muted">
                  {formatPrice(reservation.unitPriceCents)} per seat ·{" "}
                  {reservation.paymentStatus
                    ? `Payment: ${reservation.paymentStatus} (USD)`
                    : "Safepay Sandbox (USD)"}
                </p>
              </div>
              {reservation.safepayTracker && (
                <div className="sm:col-span-2">
                  <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                    Safepay tracker
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs text-champagne">
                    {reservation.safepayTracker}
                  </dd>
                </div>
              )}
            </dl>

            {error && (
              <p className="mt-6 text-sm text-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="mt-6 text-sm text-champagne" role="status">
                {notice}
              </p>
            )}

            {(() => {
              const timingStatus = reservation.fixture
                ? getFixtureTimingStatus(reservation.fixture, now)
                : "unavailable"
              const isPreKickoff =
                timingStatus === "available" || timingStatus === "booking-closed"
              const canCompletePending =
                reservation.status === "pending" &&
                (reservation.paymentStatus === "pending" ||
                  reservation.paymentStatus === "unpaid" ||
                  !reservation.paymentStatus) &&
                isPreKickoff
              const canCancel =
                isPreKickoff &&
                ((reservation.status === "confirmed" &&
                  reservation.paymentStatus === "paid") ||
                  (reservation.status === "pending" &&
                    (reservation.paymentStatus === "pending" ||
                      reservation.paymentStatus === "unpaid" ||
                      !reservation.paymentStatus)))

              if (
                reservation.status !== "confirmed" &&
                reservation.status !== "pending"
              ) {
                return null
              }

              return (
                <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-border-subtle pt-6">
                  {canCompletePending && reservation.safepayTracker && (
                    <Link
                      to={`/checkout/safepay?bookingId=${encodeURIComponent(reservation._id)}&tracker=${encodeURIComponent(reservation.safepayTracker)}`}
                      className="luxury-button luxury-button-primary"
                    >
                      Complete Safepay checkout
                    </Link>
                  )}
                  {canCancel ? (
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(true)}
                      disabled={submitting}
                      className="luxury-button luxury-button-secondary"
                    >
                      Cancel reservation
                    </button>
                  ) : (
                    <p className="text-xs text-text-muted">
                      {!isPreKickoff
                        ? "Cancellation is closed once kickoff begins."
                        : "This reservation cannot be cancelled in its current payment state."}
                    </p>
                  )}
                </div>
              )
            })()}
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        isOpen={showCancelConfirm}
        prompt="Cancel this reservation? The seats will be returned to availability. Reservations cannot be cancelled after kickoff."
        confirmLabel="Cancel reservation"
        onCancel={() => {
          if (!submitting) setShowCancelConfirm(false)
        }}
        onConfirm={cancelReservation}
        confirming={submitting}
      />
    </div>
  )
}
