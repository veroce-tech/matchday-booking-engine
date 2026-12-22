import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { apiUrl } from "../utils/api"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
} from "../utils/fixtureTiming"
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
  fixture: ReservationFixture | null
}

interface ReservationHistoryResponse {
  reservations: Reservation[]
  page: number
  totalPages: number
  totalReservations: number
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
    unitPriceCents < 1 ||
    typeof totalCents !== "number" ||
    !Number.isInteger(totalCents) ||
    totalCents < 1 ||
    (status !== "pending" &&
      status !== "confirmed" &&
      status !== "cancelled" &&
      status !== "failed") ||
    !isString(createdAt) ||
    Number.isNaN(Date.parse(createdAt)) ||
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
    fixture: parsedFixture,
  }
}

const parseHistoryResponse = (
  value: unknown,
): ReservationHistoryResponse | null => {
  if (!isRecord(value) || !Array.isArray(value.reservations)) return null

  const reservations = value.reservations.map(parseReservation)
  const { page, totalPages, totalReservations } = value
  if (
    reservations.some((reservation) => reservation === null) ||
    typeof page !== "number" ||
    !Number.isInteger(page) ||
    typeof totalPages !== "number" ||
    !Number.isInteger(totalPages) ||
    typeof totalReservations !== "number" ||
    !Number.isInteger(totalReservations)
  ) {
    return null
  }

  return {
    reservations: reservations.filter(
      (reservation): reservation is Reservation => reservation !== null,
    ),
    page,
    totalPages,
    totalReservations,
  }
}

const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  })

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value))

const formatCategory = (category: string) =>
  category
    .split("-")
    .map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`)
    .join(" ")

export default function BookingHistory() {
  const [history, setHistory] = useState<ReservationHistoryResponse | null>(
    null,
  )
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()

    const loadHistory = async () => {
      setLoading(true)
      setError("")
      try {
        const response = await fetch(
          apiUrl(`/api/auth/booking/history?page=${page}`),
          {
            credentials: "include",
            signal: controller.signal,
          },
        )
        const data: unknown = await response.json()
        if (!response.ok) {
          setError(
            isRecord(data) && isString(data.message)
              ? data.message
              : "We could not load your reservation history. Please try again.",
          )
          return
        }

        const parsedHistory = parseHistoryResponse(data)
        if (!parsedHistory) {
          throw new Error("The reservation history response is invalid.")
        }
        setHistory(parsedHistory)
        setPage(parsedHistory.page)
      } catch (requestError) {
        if (!controller.signal.aborted) {
          console.error("Reservation history request failed:", requestError)
          setError(
            "We could not load your reservation history. Please try again shortly.",
          )
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadHistory()
    return () => controller.abort()
  }, [page])

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <header className="mb-9 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Your account
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold text-beige sm:text-5xl">
            Reservation history
          </h1>
          <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
            Review confirmed and cancelled reservations, seat allocations, and
            matchday totals.
          </p>
        </div>
        {!loading && history && history.totalReservations > 0 && (
          <div className="luxury-card px-4 py-3 text-left" role="status">
            <p className="text-[0.65rem] uppercase tracking-[0.16em] text-text-muted">
              Total reservations
            </p>
            <p className="mt-0.5 font-display text-xl font-semibold tabular-nums text-champagne">
              {history.totalReservations}
            </p>
          </div>
        )}
      </header>

      {loading ? (
        <div className="luxury-card flex items-center gap-3 p-6 text-sm text-text-muted" role="status">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
          Loading your reservations…
        </div>
      ) : error ? (
        <div className="luxury-card p-7 text-sm text-champagne" role="alert">
          {error}
        </div>
      ) : history?.totalReservations === 0 ? (
        <section className="luxury-card max-w-2xl p-7 sm:p-9">
          <h2 className="font-display text-2xl font-semibold text-beige">
            No reservations yet
          </h2>
          <p className="mt-3 text-sm leading-6 text-text-muted">
            Your confirmed reservations will appear here with their seat and
            match details.
          </p>
          <Link
            to="/fixtures"
            className="luxury-button luxury-button-primary mt-6"
          >
            Browse fixtures <span aria-hidden="true">↗</span>
          </Link>
        </section>
      ) : (
        <>
          <div className="space-y-4">
            {history?.reservations.map((reservation) => (
              <article
                key={reservation._id}
                className="luxury-card luxury-card-interactive grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-display text-xl font-semibold text-beige">
                      {reservation.fixture
                        ? `${reservation.fixture.home} vs ${reservation.fixture.away}`
                        : "Fixture details unavailable"}
                    </h2>
                    <span
                      className={`rounded-full border px-3 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] ${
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

                  {reservation.fixture ? (
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-muted">
                      <span>{reservation.fixture.competition}</span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarIcon className="h-3.5 w-3.5 text-champagne" />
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
                        <MapPinIcon className="h-3.5 w-3.5 text-champagne" />
                        {reservation.fixture.venue}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-text-muted">
                      The fixture associated with this reservation is no longer
                      available.
                    </p>
                  )}

                  <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                        Seating tier
                      </dt>
                      <dd className="mt-1 font-medium text-beige">
                        {formatCategory(reservation.category)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                        Seats
                      </dt>
                      <dd className="mt-1.5 flex flex-wrap gap-1.5">
                        {reservation.seats.map((seat) => (
                          <span
                            key={seat}
                            className="rounded-md border border-champagne/30 bg-champagne/10 px-2 py-0.5 text-xs font-medium tabular-nums text-champagne"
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
                      <dd className="mt-1 font-medium text-beige">
                        {formatDate(reservation.createdAt)}
                      </dd>
                    </div>
                  </dl>

                  <Link
                    to={`/history/${encodeURIComponent(reservation._id)}`}
                    className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-champagne transition-colors hover:text-beige hover:underline"
                  >
                    View reservation details <span aria-hidden="true">→</span>
                  </Link>
                </div>

                <div className="flex flex-col justify-between border-t border-border-subtle pt-4 text-left lg:min-w-40 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 lg:text-right">
                  <div>
                    <p className="text-[0.65rem] uppercase tracking-[0.14em] text-text-muted">
                      Total
                    </p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-champagne">
                      {formatPrice(reservation.totalCents)}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {formatPrice(reservation.unitPriceCents)} per seat
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {(history?.totalPages ?? 0) > 1 && (
            <nav
              aria-label="Reservation history pages"
              className="mt-8 flex items-center justify-between border-t border-border-subtle pt-5"
            >
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="luxury-button luxury-button-secondary"
              >
                Previous
              </button>
              <span className="text-sm text-text-muted" aria-live="polite">
                Page {history?.page} of {history?.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= (history?.totalPages ?? 1) || loading}
                onClick={() => setPage((current) => current + 1)}
                className="luxury-button luxury-button-secondary"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}
