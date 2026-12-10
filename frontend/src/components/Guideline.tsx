import { Link } from "react-router-dom"
import matchdayImage from "../assets/matchday-pitch.jpg"

const steps = [
  {
    number: "01",
    title: "Choose a fixture",
    description:
      "Review match dates, kickoff times, venues, and ticket availability in the fixtures schedule.",
  },
  {
    number: "02",
    title: "Select your seats",
    description:
      "Choose a seating category, then select from the seats currently available on the live stadium map.",
  },
  {
    number: "03",
    title: "Confirm your reservation",
    description:
      "Review your selection and confirm when you are ready. Your reservation holds the selected seats.",
  },
]

export default function Guideline() {
  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <header className="grid gap-7 border-b border-border-subtle pb-9 md:grid-cols-[1.1fr_0.9fr] md:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Guest services · How it works
          </p>
          <h1 className="mt-4 max-w-3xl font-display text-4xl font-semibold text-beige sm:text-5xl">
            From fixture to seat, without guesswork.
          </h1>
        </div>
        <p className="max-w-xl text-sm leading-7 text-text-muted sm:text-base">
          Find the match that suits you, review your seating options, and
          confirm your reservation with every detail in view.
        </p>
      </header>

      <section className="py-10 sm:py-12" aria-labelledby="reservation-steps">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
              A straightforward process
            </p>
            <h2
              id="reservation-steps"
              className="mt-2 font-display text-2xl font-semibold text-beige sm:text-3xl"
            >
              Three steps to matchday
            </h2>
          </div>
          <p className="text-xs uppercase tracking-[0.14em] text-text-muted">
            01 — 03
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {steps.map(({ number, title, description }) => (
            <article key={number} className="luxury-card min-h-52 p-6">
              <p className="text-xs font-semibold tracking-[0.16em] text-champagne">
                {number}
              </p>
              <h3 className="mt-7 font-display text-xl font-semibold text-beige">
                {title}
              </h3>
              <p className="mt-3 text-sm leading-6 text-text-muted">
                {description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section
        className="grid gap-6 border-t border-border-subtle pt-9 lg:grid-cols-[0.9fr_1.1fr] lg:items-stretch"
        aria-label="Reservation details"
      >
        <aside className="luxury-card p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
            Before you reserve
          </p>
          <h2 className="mt-3 font-display text-2xl font-semibold text-beige">
            The details, up front.
          </h2>
          <dl className="mt-5 divide-y divide-border-subtle">
            <div className="py-4 first:pt-0">
              <dt className="text-sm font-semibold text-beige">
                Booking window
              </dt>
              <dd className="mt-1 text-sm leading-6 text-text-muted">
                Reservations close 72 hours before kickoff. Confirmed
                reservations may be cancelled any time prior to kickoff.
              </dd>
            </div>
            <div className="py-4">
              <dt className="text-sm font-semibold text-beige">Seat prices</dt>
              <dd className="mt-1 text-sm leading-6 text-text-muted">
                Prices range from $0.05 to $0.10 per seat depending on tier, with
                up to six seats per reservation.
              </dd>
            </div>
            <div className="py-4 last:pb-0">
              <dt className="text-sm font-semibold text-beige">Payment</dt>
              <dd className="mt-1 text-sm leading-6 text-text-muted">
                No online payment is collected. Confirming a reservation holds
                your selected seats directly under your account.
              </dd>
            </div>
          </dl>
        </aside>

        <figure className="relative min-h-72 overflow-hidden rounded-2xl border border-border bg-surface">
          <img
            src={matchdayImage}
            alt="A private pitch-side hospitality lounge overlooking a manicured soccer pitch"
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            className="absolute inset-0 bg-linear-to-t from-background/90 via-background/15 to-transparent"
            aria-hidden="true"
          />
          <figcaption className="absolute inset-x-0 bottom-0 px-6 pb-6 pt-14 text-sm font-medium text-beige sm:px-8 sm:pb-7">
            Make room for a matchday worth remembering.
          </figcaption>
        </figure>
      </section>

      <div className="mt-9 flex flex-wrap gap-3 border-t border-border-subtle pt-8">
        <Link to="/fixtures" className="luxury-button luxury-button-primary">
          Browse fixtures <span aria-hidden="true">↗</span>
        </Link>
        <Link to="/faq" className="luxury-button luxury-button-secondary">
          Read guest questions
        </Link>
      </div>
    </div>
  )
}
