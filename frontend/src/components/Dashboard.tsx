import { Link } from "react-router-dom"
import stadiumImage from "../assets/venue.jpeg"

const highlights = [
  {
    number: "01",
    title: "Choose your fixture",
    description:
      "Review kickoff times, venues, and ticket availability in one schedule.",
  },
  {
    number: "02",
    title: "See every seat price",
    description:
      "Compare three seating tiers. No seat costs more than ten cents.",
  },
  {
    number: "03",
    title: "Reserve with confidence",
    description:
      "Reserve up to six seats without online payment.",
  },
]

const seatingTiers = [
  {
    name: "Pitch-side",
    description: "The closest view of the action.",
    value: "Highest value",
    price: "$0.10",
  },
  {
    name: "Lower tier",
    description: "A balanced view of the pitch.",
    value: "Premium",
    price: "$0.08",
  },
  {
    name: "Upper tier",
    description: "An elevated view of the full field.",
    value: "Essential",
    price: "$0.05",
  },
]

export default function Dashboard() {
  return (
    <div className="pb-20 text-text-primary">
      <section className="relative isolate flex min-h-[min(72vh,720px)] items-end overflow-hidden border-b border-border sm:min-h-160">
        <img
          src={stadiumImage}
          alt="A soccer stadium illuminated for an evening match"
          fetchPriority="high"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-background/95 via-background/65 to-background/10" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-background/70 via-transparent to-background/10" />

        <div className="mx-auto w-full max-w-7xl px-5 pb-14 pt-24 sm:px-8 sm:pb-20 lg:px-12">
          <p className="mb-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.22em] text-champagne">
            <span className="h-px w-8 bg-champagne" />
            A more considered matchday
          </p>
          <h1 className="max-w-3xl font-display text-5xl font-semibold leading-[1.02] tracking-normal text-beige sm:text-6xl lg:text-7xl">
            Be there for the moments that matter.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-beige/80 sm:text-lg">
            Browse upcoming fixtures, compare seat availability and tier
            pricing, then reserve your place with every detail in view.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link
              to="/fixtures"
              className="luxury-button luxury-button-primary"
            >
              Browse fixtures <span aria-hidden="true">↗</span>
            </Link>
            <Link
              to="/guideline"
              className="luxury-button luxury-button-secondary"
            >
              How it works
            </Link>
          </div>

          <div className="mt-12 flex flex-wrap gap-x-10 gap-y-4 border-t border-beige/20 pt-5 text-xs uppercase tracking-[0.16em] text-beige/70">
            <span>Up to six seats per reservation</span>
            <span>Seat prices from $0.05 to $0.10</span>
            <span>No online payment</span>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
        <div className="mb-8 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            The details, made clear
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
            A considered route to your seat.
          </h2>
          <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
            From the first fixture you browse to the reservation you confirm,
            the essential information stays in view.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {highlights.map(({ number, title, description }) => (
            <article key={number} className="luxury-card min-h-56 p-5 sm:p-6">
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

      <section className="border-y border-border-subtle bg-surface/35">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
              Seat pricing
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
              Value, reflected in every tier.
            </h2>
            <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
              The highest-value seat is pitch-side at $0.10. Lower tiers are
              priced accordingly, with no seat above ten cents.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {seatingTiers.map((tier) => (
              <article
                key={tier.name}
                className="luxury-card flex min-h-52 flex-col p-5 sm:p-6"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne">
                  {tier.value}
                </p>
                <div className="mt-5 flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-beige">
                      {tier.name}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-text-muted">
                      {tier.description}
                    </p>
                  </div>
                  <p className="shrink-0 font-display text-2xl font-semibold text-champagne">
                    {tier.price}
                  </p>
                </div>
                <p className="mt-auto pt-5 text-xs text-text-muted">Per seat</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-center lg:px-12 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Before kickoff
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
            Every detail, in its place.
          </h2>
          <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
            Browse the schedule without signing in. When you are ready, choose
            a seating tier, select up to six available seats, and review the
            total before confirming. No online payment is collected.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 lg:justify-end">
          <Link to="/fixtures" className="luxury-button luxury-button-primary">
            View fixtures
          </Link>
          <Link
            to="/guideline"
            className="luxury-button luxury-button-secondary"
          >
            Reservation guidelines
          </Link>
        </div>
      </section>
    </div>
  )
}
