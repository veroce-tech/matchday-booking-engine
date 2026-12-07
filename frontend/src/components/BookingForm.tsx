import { useEffect, useState, type SubmitEvent } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useAuth, type Fixture } from "../context/AuthContext"
import useCurrentTime from "../hooks/useCurrentTime"
import {
  getFixtureTimingMessage,
  getFixtureTimingStatus,
} from "../utils/fixtureTiming"
import SeatingPlan from "./ui/SeatingPlan"

const categories = [
  { id: "pitch-side", label: "Pitch-side", priceCents: 10 },
  { id: "lower-tier", label: "Lower tier", priceCents: 8 },
  { id: "upper-tier", label: "Upper tier", priceCents: 5 },
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const parseOccupiedSeats = (value: unknown): string[] | null => {
  if (!isRecord(value) || !Array.isArray(value.occupiedSeats)) return null

  return value.occupiedSeats.every(
    (seat) => typeof seat === "string" && /^[A-E][1-8]$/.test(seat),
  )
    ? value.occupiedSeats
    : null
}

const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  })

const formatFixtureDate = (date: string) => {
  const parsedDate = new Date(date)
  if (Number.isNaN(parsedDate.getTime())) return date

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(parsedDate)
}

const getFixtureKey = (fixture: Fixture, index: number) =>
  fixture._id ?? `${fixture.home}-${fixture.away}-${fixture.date}-${index}`

const getFixtureLabel = (fixture: Fixture) =>
  `${fixture.home} vs ${fixture.away} · ${fixture.competition}`

export default function BookingForm() {
  const { fixtures, loadingFixtures } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const now = useCurrentTime()
  const selectedFixtureKey = searchParams.get("fixture") ?? ""
  const [category, setCategory] = useState<(typeof categories)[number]["id"]>(
    categories[0].id,
  )
  const [seatSelection, setSeatSelection] = useState<{
    fixtureKey: string
    seats: string[]
  }>({ fixtureKey: selectedFixtureKey, seats: [] })
  const selectedSeats =
    seatSelection.fixtureKey === selectedFixtureKey
      ? seatSelection.seats
      : []
  const [reviewState, setReviewState] = useState<{
    fixtureKey: string
    message: string
  } | null>(null)
  const reviewMessage =
    reviewState?.fixtureKey === selectedFixtureKey ? reviewState.message : ""
  const setReviewMessage = (message: string) =>
    setReviewState(
      message ? { fixtureKey: selectedFixtureKey, message } : null,
    )
  const [seatAvailability, setSeatAvailability] = useState<{
    fixtureId: string
    fixtureKey: string
    occupiedSeats: string[]
  } | null>(null)
  const [seatErrorState, setSeatErrorState] = useState<{
    fixtureKey: string
    message: string
  } | null>(null)
  const seatError =
    seatErrorState?.fixtureKey === selectedFixtureKey
      ? seatErrorState.message
      : ""
  const setSeatError = (message: string) =>
    setSeatErrorState(
      message ? { fixtureKey: selectedFixtureKey, message } : null,
    )
  const [submitting, setSubmitting] = useState(false)
  const fixtureOptions = (fixtures ?? []).map((fixture, index) => ({
    key: getFixtureKey(fixture, index),
    label: getFixtureLabel(fixture),
    fixture,
  }))
  const selectedFixtureKeyValue = fixtureOptions.some(
    (option) => option.key === selectedFixtureKey,
  )
    ? selectedFixtureKey
    : (fixtureOptions[0]?.key ?? "")

  const selectedFixtureOption = fixtureOptions.find(
    (option) => option.key === selectedFixtureKeyValue,
  )
  const selectedFixtureId = selectedFixtureOption?.fixture._id
  const fixtureTimingStatus = selectedFixtureOption
    ? getFixtureTimingStatus(selectedFixtureOption.fixture, now)
    : "unavailable"
  const canBookSelectedFixture = fixtureTimingStatus === "available"
  const quantity = canBookSelectedFixture ? selectedSeats.length : 0
  const selectedCategory =
    categories.find((item) => item.id === category) ?? categories[0]
  const ticketPriceCents = selectedCategory.priceCents
  const totalCents = ticketPriceCents * quantity
  const availabilityIsCurrent =
    !!selectedFixtureId &&
    seatAvailability?.fixtureId === selectedFixtureId &&
    seatAvailability.fixtureKey === selectedFixtureKey
  const occupiedSeats = availabilityIsCurrent
    ? seatAvailability.occupiedSeats
    : []

  useEffect(() => {
    const fixtureId = selectedFixtureId
    if (!fixtureId || !canBookSelectedFixture) {
      return
    }

    const controller = new AbortController()
    fetch(`/api/auth/fixture/${encodeURIComponent(fixtureId)}/seats`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data: unknown = await response.json()
        const occupiedSeats = parseOccupiedSeats(data)
        if (!response.ok || occupiedSeats === null) {
          setSeatErrorState({
            fixtureKey: selectedFixtureKey,
            message: "We could not load seat availability.",
          })
          return
        }

        setSeatErrorState(null)
        setSeatAvailability({
          fixtureId,
          fixtureKey: selectedFixtureKey,
          occupiedSeats,
        })
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error("Seat availability request failed:", error)
          setSeatErrorState({
            fixtureKey: selectedFixtureKey,
            message: "We could not refresh seat availability.",
          })
        }
      })

    return () => controller.abort()
  }, [canBookSelectedFixture, selectedFixtureId, selectedFixtureKey])

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setReviewMessage("")
    setSeatError("")

    if (!selectedFixtureOption) {
      setReviewMessage("Please select a match to continue.")
      return
    }

    if (!canBookSelectedFixture) {
      setReviewMessage(getFixtureTimingMessage(fixtureTimingStatus))
      return
    }

    if (quantity === 0) {
      setReviewMessage(
        "Select at least one available seat to continue with your reservation.",
      )
      return
    }
    if (!availabilityIsCurrent) {
      setSeatError("Please wait while we confirm seat availability.")
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch("/api/auth/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fixtureId: selectedFixtureOption.fixture._id,
          category,
          seats: selectedSeats,
        }),
      })
      const data: unknown = await response.json()
      if (!response.ok) {
        const record = isRecord(data) ? data : null
        setReviewMessage(
          typeof record?.message === "string" && record.message.trim()
            ? record.message
            : "We could not complete your reservation. Please try again shortly.",
        )
        return
      }
      navigate("/payment/success", {
        state: { booking: data, fixture: selectedFixtureOption.fixture },
      })
    } catch (error) {
      console.error("Booking request failed:", error)
      setReviewMessage(
        "We could not complete your reservation. Please check your connection and try again.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const toggleSeat = (seat: string) => {
    setSeatSelection((current) => {
      const currentSeats =
        current.fixtureKey === selectedFixtureKey ? current.seats : []

      return {
        fixtureKey: selectedFixtureKey,
        seats: currentSeats.includes(seat)
          ? currentSeats.filter((selectedSeat) => selectedSeat !== seat)
          : currentSeats.length < 6
            ? [...currentSeats, seat]
            : currentSeats,
      }
    })
    setReviewMessage("")
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(18rem,0.85fr)] lg:gap-16">
        <section>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Your matchday
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold tracking-normal text-beige sm:text-5xl">
            Choose your view of the game.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-text-muted">
            Select a fixture, seating tier, and seats to review the full price
            before confirming your reservation.
          </p>

          <form
            onSubmit={handleSubmit}
            className="luxury-card mt-9 space-y-6 p-5 sm:p-7"
          >
            <div>
              <label
                htmlFor="fixture"
                className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary"
              >
                Match
              </label>
              <select
                id="fixture"
                value={selectedFixtureKeyValue}
                onChange={(event) => {
                  setSearchParams(
                    { fixture: event.target.value },
                    { replace: true },
                  )
                  setSeatSelection({
                    fixtureKey: event.target.value,
                    seats: [],
                  })
                  setSeatError("")
                  setReviewMessage("")
                }}
                disabled={loadingFixtures || fixtureOptions.length === 0}
                className="min-h-12 w-full rounded-xl border border-border bg-background px-4 text-sm text-beige outline-none transition-colors focus:border-champagne focus:ring-4 focus:ring-champagne/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingFixtures ? (
                  <option value="">Loading matches...</option>
                ) : fixtures === null ? (
                  <option value="">Matches unavailable</option>
                ) : fixtureOptions.length === 0 ? (
                  <option value="">No matches available</option>
                ) : (
                  fixtureOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))
                )}
              </select>
              {!loadingFixtures && fixtures === null && (
                <p className="mt-2 text-sm text-text-muted" role="status">
                  Match details are temporarily unavailable. Please check back
                  shortly.
                </p>
              )}
              {!loadingFixtures && fixtures?.length === 0 && (
                <p className="mt-2 text-sm text-text-muted">
                  No matches are on the schedule at this time.
                </p>
              )}
            </div>

            {canBookSelectedFixture && (
              <>
                <fieldset>
                  <legend className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">
                    Seating tier
                  </legend>
                  <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border">
                    {categories.map((item) => (
                      <label
                        key={item.label}
                        className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3 text-sm transition-colors hover:bg-surface-hover hover:text-beige"
                      >
                        <span className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="category"
                            value={item.id}
                              checked={category === item.id}
                            onChange={() => {
                              setCategory(item.id)
                              setReviewMessage("")
                            }}
                            className="accent-champagne"
                          />
                          <span className="text-beige">{item.label}</span>
                        </span>
                        <span className="tabular-nums text-text-secondary">
                          {formatPrice(item.priceCents)}{" "}
                          <span className="text-text-muted">/ seat</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <SeatingPlan
                  selectedSeats={selectedSeats}
                  occupiedSeats={occupiedSeats}
                  disabled={!availabilityIsCurrent}
                  maxSeats={6}
                  onSeatToggle={toggleSeat}
                />
                {selectedFixtureId && !availabilityIsCurrent && !seatError && (
                  <p className="text-sm text-text-muted" role="status">
                    Checking seat availability...
                  </p>
                )}
                {seatError && (
                  <p role="alert" className="text-sm text-champagne">
                    {seatError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={!selectedFixtureOption || submitting}
                  className="luxury-button luxury-button-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting
                    ? "Confirming reservation..."
                    : "Confirm reservation"}{" "}
                  <span aria-hidden="true">↗</span>
                </button>
              </>
            )}
            {selectedFixtureOption && !canBookSelectedFixture && (
              <p className="text-sm leading-6 text-champagne" role="status">
                {getFixtureTimingMessage(fixtureTimingStatus)}
              </p>
            )}
            {reviewMessage && (
              <p role="status" className="text-sm leading-6 text-champagne">
                {reviewMessage}
              </p>
            )}
          </form>
        </section>

        <aside className="luxury-card h-fit p-6 sm:p-8 lg:sticky lg:top-28">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
            Reservation summary
          </p>
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-normal text-beige">
            {selectedFixtureOption
              ? `${selectedFixtureOption.fixture.home} vs ${selectedFixtureOption.fixture.away}`
              : "Select a match"}
          </h2>
          <p className="mt-2 text-sm text-text-muted">
            {selectedCategory.label} · {quantity}{" "}
            {quantity === 1 ? "seat" : "seats"}
          </p>
          <p className="mt-3 text-xs leading-5 text-text-muted">
            {selectedFixtureOption
              ? `${selectedFixtureOption.fixture.competition} · ${formatFixtureDate(selectedFixtureOption.fixture.date)} · ${selectedFixtureOption.fixture.time} · ${selectedFixtureOption.fixture.venue}`
              : loadingFixtures
                ? "Loading match details..."
                : "Match details will appear here once you select a match."}
          </p>
          {selectedFixtureOption && (
            <p className="mt-2 text-xs leading-5 text-champagne" role="status">
              {getFixtureTimingMessage(fixtureTimingStatus)}
            </p>
          )}
          <p className="mt-3 text-xs leading-5 text-text-muted">
            {quantity > 0
              ? `Selected seats: ${selectedSeats.join(", ")}`
              : "No seats selected"}
          </p>

          <dl className="mt-8 space-y-4 border-t border-border-subtle pt-5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-text-muted">Seat estimate</dt>
              <dd className="tabular-nums text-beige">
                {formatPrice(totalCents)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-border pt-4 text-base font-semibold">
              <dt className="text-beige">Estimated total</dt>
              <dd className="tabular-nums text-champagne">
                {formatPrice(totalCents)}
              </dd>
            </div>
          </dl>
          <p className="mt-5 text-xs leading-5 text-text-muted">
            No payment is collected at this time. Confirming this reservation
            holds the selected seats for your account.
          </p>
        </aside>
      </div>
    </div>
  )
}
