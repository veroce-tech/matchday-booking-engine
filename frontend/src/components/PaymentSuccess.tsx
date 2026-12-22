import { useEffect, useState } from "react"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
} from "../utils/fixtureTiming"
import { apiUrl } from "../utils/api"
import { ShieldCheckIcon } from "./ui/Icons"

interface VerifiedReservation {
  _id: string
  category?: string
  seats?: string[]
  totalCents?: number
  status?: string
  paymentStatus?: string
  safepayTracker?: string | null
  fixture?: {
    home?: string
    away?: string
    date?: string
    time?: string
    venue?: string
  } | null
}

interface BookingLocationState {
  booking?: {
    booking?: VerifiedReservation
  }
  fixture?: VerifiedReservation["fixture"]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const formatCategory = (category: string) =>
  category
    .split("-")
    .map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`)
    .join(" ")

export default function PaymentSuccess() {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const bookingId = searchParams.get("bookingId") ?? ""
  const tracker = searchParams.get("tracker") ?? ""

  const state = location.state as BookingLocationState | null
  const initialBooking = state?.booking?.booking ?? null
  const initialFixture = state?.fixture ?? initialBooking?.fixture ?? null

  const [reservation, setReservation] = useState<VerifiedReservation | null>(
    initialBooking,
  )
  const [fixture, setFixture] =
    useState<VerifiedReservation["fixture"]>(initialFixture)
  const [loading, setLoading] = useState(Boolean(bookingId || tracker))
  const [error, setError] = useState("")
  const [refreshCount, setRefreshCount] = useState(0)

  useEffect(() => {
    if (!bookingId && !tracker) return

    const controller = new AbortController()
    const verify = async () => {
      try {
        const params = new URLSearchParams()
        if (bookingId) params.set("bookingId", bookingId)
        if (tracker) params.set("tracker", tracker)
        const response = await fetch(
          apiUrl(`/api/auth/payment/verify?${params.toString()}`),
          { credentials: "include", signal: controller.signal },
        )
        const data: unknown = await response.json()
        if (!response.ok || !isRecord(data) || !isRecord(data.reservation)) {
          setError(
            isRecord(data) && typeof data.message === "string"
              ? data.message
              : "We could not verify your reservation payment status.",
          )
          return
        }
        const verified = data.reservation as unknown as VerifiedReservation
        setReservation(verified)
        if (verified.fixture) setFixture(verified.fixture)
      } catch (requestError) {
        if (!controller.signal.aborted) {
          console.error("Payment verification failed:", requestError)
          setError("We could not confirm your payment status right now.")
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void verify()
    return () => controller.abort()
  }, [bookingId, tracker, refreshCount])

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
        <div
          className="luxury-card flex items-center justify-center gap-3 p-10 text-sm text-text-muted"
          role="status"
        >
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
          Verifying Safepay payment confirmation...
        </div>
      </div>
    )
  }

  if (!reservation) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
        <section className="luxury-card p-8 text-center sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Matchday pass
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold text-beige">
            Reservation details are unavailable
          </h1>
          <p className="mt-3 text-sm text-text-muted">
            {error ||
              "We could not locate the reservation details for this page. Visit the match schedule or your reservation history to review active passes."}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to="/fixtures" className="luxury-button luxury-button-primary">
              Explore matches
            </Link>
            <Link to="/history" className="luxury-button luxury-button-secondary">
              Reservation history
            </Link>
          </div>
        </section>
      </div>
    )
  }

  const isConfirmed =
    reservation.status === "confirmed" && reservation.paymentStatus === "paid"
  const total = reservation.totalCents

  return (
    <div className="mx-auto max-w-3xl px-5 py-14 sm:px-8 lg:py-20">
      <section className="luxury-card overflow-hidden">
        <div className="h-1 bg-linear-to-r from-transparent via-champagne to-transparent" />
        <div className="p-7 text-center sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-champagne/40 bg-champagne/10 text-champagne">
            <ShieldCheckIcon className="h-6 w-6" />
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            {isConfirmed
              ? "Safepay payment confirmed"
              : "Payment verification pending"}
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
            {isConfirmed
              ? "Your seats have been reserved."
              : "Awaiting Safepay confirmation."}
          </h1>
          {fixture && (
            <p className="mt-3 text-base font-medium text-text-secondary">
              {fixture.home} vs {fixture.away}
              {fixture.venue ? ` · ${fixture.venue}` : ""}
            </p>
          )}
          {fixture?.date && fixture?.time && (
            <p className="mt-1 text-xs text-text-muted">
              {formatFixtureKickoffDate(fixture.date, fixture.time)} ·{" "}
              {formatFixtureKickoffTime(fixture.date, fixture.time)}
            </p>
          )}

          <div className="mx-auto mt-7 max-w-lg rounded-2xl border border-border-subtle bg-background/60 p-5 text-left">
            <dl className="grid gap-4 sm:grid-cols-2">
              {reservation._id && (
                <div className="sm:col-span-2">
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Reservation reference
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs text-beige">
                    {reservation._id}
                  </dd>
                </div>
              )}
              {reservation.safepayTracker && (
                <div className="sm:col-span-2">
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Safepay tracker
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs text-champagne">
                    {reservation.safepayTracker}
                  </dd>
                </div>
              )}
              {reservation.category && (
                <div>
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Seating tier
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-beige">
                    {formatCategory(reservation.category)}
                  </dd>
                </div>
              )}
              {typeof total === "number" && (
                <div>
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Total paid (USD)
                  </dt>
                  <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-champagne">
                    ${(total / 100).toFixed(2)}
                  </dd>
                </div>
              )}
              {reservation.seats && reservation.seats.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Reserved seats
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {reservation.seats.map((seat) => (
                      <span
                        key={seat}
                        className="rounded-lg border border-champagne/40 bg-champagne/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-champagne"
                      >
                        {seat}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <p className="mt-6 text-xs text-text-muted">
            {isConfirmed
              ? "Processed via Safepay Sandbox (test environment, USD). Your seats are confirmed under your account."
              : "If your Safepay Sandbox confirmation is still settling, refresh status below."}
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            {!isConfirmed && (
              <button
                type="button"
                onClick={() => setRefreshCount((count) => count + 1)}
                className="luxury-button luxury-button-primary"
              >
                Refresh status
              </button>
            )}
            <Link
              to={
                reservation._id
                  ? `/history/${encodeURIComponent(reservation._id)}`
                  : "/history"
              }
              className="luxury-button luxury-button-primary"
            >
              View reservation details
            </Link>
            <Link to="/fixtures" className="luxury-button luxury-button-secondary">
              Explore matches
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
