import { Link, useLocation } from "react-router-dom"

interface BookingLocationState {
  booking?: {
    booking?: {
      _id?: string
      seats?: string[]
      totalCents?: number
    }
  }
  fixture?: {
    home?: string
    away?: string
    date?: string
    time?: string
    venue?: string
  }
}

export default function PaymentSuccess() {
  const location = useLocation()
  const state = location.state as BookingLocationState | null
  const booking = state?.booking?.booking
  const fixture = state?.fixture
  const total = booking?.totalCents

  if (!booking) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
        <section className="luxury-card p-7 text-center sm:p-10">
          <h1 className="font-display text-3xl font-semibold text-beige">
            Reservation details are unavailable
          </h1>
          <p className="mt-3 text-sm text-text-muted">
            We could not locate the reservation details for this page. Start
            with the match schedule to create a reservation.
          </p>
          <Link
            to="/fixtures"
            className="luxury-button luxury-button-primary mt-7"
          >
            Explore matches
          </Link>
        </section>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
      <section className="luxury-card p-7 text-center sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
          Reservation confirmed
        </p>
        <h1 className="mt-4 font-display text-4xl font-semibold text-beige">
          Your seats have been reserved.
        </h1>
        {fixture && (
          <p className="mt-4 text-base text-text-secondary">
            {fixture.home} vs {fixture.away} · {fixture.venue}
          </p>
        )}
        {booking?.seats && (
          <p className="mt-3 text-sm text-text-muted">
            Selected seats: {booking.seats.join(", ")}
          </p>
        )}
        {typeof total === "number" && (
          <p className="mt-3 text-lg font-semibold text-champagne">
            ${(total / 100).toFixed(2)} estimated total
          </p>
        )}
        <p className="mt-4 text-sm text-text-muted">
          Your reservation holds the selected seats. No payment has been
          collected.
        </p>
        <Link
          to={
            booking._id
              ? `/history/${encodeURIComponent(booking._id)}`
              : "/history"
          }
          className="luxury-button luxury-button-primary mt-8"
        >
          View reservation details
        </Link>
        <Link
          to="/fixtures"
          className="mt-4 inline-flex rounded-lg text-sm font-semibold text-champagne hover:text-beige hover:underline"
        >
          Explore matches
        </Link>
      </section>
    </div>
  )
}
