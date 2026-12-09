import { Link, useLocation } from "react-router-dom"
import { ShieldCheckIcon } from "./ui/Icons"

interface BookingLocationState {
  booking?: {
    booking?: {
      _id?: string
      category?: string
      seats?: string[]
      totalCents?: number
    }
  }
  fixture?: {
    competition?: string
    home?: string
    away?: string
    date?: string
    time?: string
    venue?: string
  }
}

const formatCategory = (category: string) =>
  category
    .split("-")
    .map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`)
    .join(" ")

export default function PaymentSuccess() {
  const location = useLocation()
  const state = location.state as BookingLocationState | null
  const booking = state?.booking?.booking
  const fixture = state?.fixture
  const total = booking?.totalCents

  if (!booking) {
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
            We could not locate the reservation details for this page. Visit the
            match schedule or your reservation history to review active passes.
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

  return (
    <div className="mx-auto max-w-3xl px-5 py-14 sm:px-8 lg:py-20">
      <section className="luxury-card overflow-hidden">
        <div className="h-1 bg-linear-to-r from-transparent via-champagne to-transparent" />
        <div className="p-7 text-center sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-champagne/40 bg-champagne/10 text-champagne">
            <ShieldCheckIcon className="h-6 w-6" />
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Reservation confirmed
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
            Your seats have been reserved.
          </h1>
          {fixture && (
            <p className="mt-3 text-base font-medium text-text-secondary">
              {fixture.home} vs {fixture.away} · {fixture.venue}
            </p>
          )}

          <div className="mx-auto mt-7 max-w-lg rounded-2xl border border-border-subtle bg-background/60 p-5 text-left">
            <dl className="grid gap-4 sm:grid-cols-2">
              {booking._id && (
                <div className="sm:col-span-2">
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Reservation reference
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs text-beige">
                    {booking._id}
                  </dd>
                </div>
              )}
              {booking.category && (
                <div>
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Seating tier
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-beige">
                    {formatCategory(booking.category)}
                  </dd>
                </div>
              )}
              {typeof total === "number" && (
                <div>
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Estimated total
                  </dt>
                  <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-champagne">
                    ${(total / 100).toFixed(2)}
                  </dd>
                </div>
              )}
              {booking.seats && booking.seats.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Reserved seats
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {booking.seats.map((seat) => (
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
            Your reservation holds the selected seats under your account. No
            online payment has been collected.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              to={
                booking._id
                  ? `/history/${encodeURIComponent(booking._id)}`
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
