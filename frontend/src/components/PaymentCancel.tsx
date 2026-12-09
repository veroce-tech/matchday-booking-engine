import { Link } from "react-router-dom"

export default function PaymentCancel() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
      <section className="luxury-card p-8 text-center sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
          Reservation paused
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-beige">
          Your reservation was not completed
        </h1>
        <p className="mt-3 text-sm text-text-muted">
          Return to the match schedule to select your seats again.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/fixtures" className="luxury-button luxury-button-primary">
            Explore matches
          </Link>
          <Link to="/booking/form" className="luxury-button luxury-button-secondary">
            Return to booking
          </Link>
        </div>
      </section>
    </div>
  )
}
