import { Link } from "react-router-dom"
import stadiumImage from "../assets/stadium-hero.jpg"
import { useAuth, type Fixture } from "../context/AuthContext"
import useCurrentTime from "../hooks/useCurrentTime"
import { getFixtureTimingStatus } from "../utils/fixtureTiming"
import { CalendarIcon, MapPinIcon } from "./ui/Icons"

const highlights = [
  {
    number: "01",
    title: "Select your fixture",
    description:
      "Compare upcoming matchups, kickoff times, and venues across one curated schedule.",
  },
  {
    number: "02",
    title: "Claim live seats",
    description:
      "Inspect real-time seat availability across three tiers, with no seat priced above ten cents.",
  },
  {
    number: "03",
    title: "Confirm instantaneously",
    description:
      "Reserve up to six seats for your account with no online payment required.",
  },
]

const seatingTiers = [
  {
    name: "Pitch-side",
    description: "Front-row immediacy along the touchline.",
    badge: "Signature tier",
    price: "$0.10",
  },
  {
    name: "Lower tier",
    description: "A balanced tactical sightline across the pitch.",
    badge: "Premier",
    price: "$0.08",
  },
  {
    name: "Upper tier",
    description: "An elevated panoramic view of the full arena.",
    badge: "Essential",
    price: "$0.05",
  },
]

const formatFixtureDate = (date: Fixture["date"]) => {
  const parsedDate = new Date(date)
  if (Number.isNaN(parsedDate.getTime())) return date

  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsedDate)
}

export default function Dashboard() {
  const { fixtures } = useAuth()
  const now = useCurrentTime()

  const upcomingAvailable = (fixtures ?? [])
    .filter((fixture) => getFixtureTimingStatus(fixture, now) === "available")
    .slice(0, 3)

  return (
    <div className="pb-20 text-text-primary">
      <section className="relative isolate flex min-h-[min(78vh,740px)] items-end overflow-hidden border-b border-border sm:min-h-160">
        <img
          src={stadiumImage}
          alt="A modern European soccer stadium illuminated for an evening match"
          fetchPriority="high"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-background via-background/78 to-background/25" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-background via-background/25 to-background/20" />

        <div className="mx-auto w-full max-w-7xl px-5 pb-14 pt-28 sm:px-8 sm:pb-20 lg:px-12">
          <p className="mb-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.22em] text-champagne">
            <span className="h-px w-8 bg-champagne" />
            Veloce Pitch · Curated matchday access
          </p>
          <h1 className="max-w-3xl font-display text-5xl font-semibold leading-[1.03] tracking-normal text-beige sm:text-6xl lg:text-7xl">
            Be there for the moments that matter.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-beige/85 sm:text-lg">
            Browse upcoming fixtures, inspect live stadium seating, and reserve
            your place with transparent pricing in every tier.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link
              to="/fixtures"
              className="luxury-button luxury-button-primary px-7"
            >
              Browse fixtures <span aria-hidden="true">↗</span>
            </Link>
            <Link
              to="/booking/form"
              className="luxury-button luxury-button-secondary px-6"
            >
              Reserve seats
            </Link>
            <Link
              to="/guideline"
              className="px-2 py-1 text-sm font-medium text-beige/80 underline-offset-4 transition-colors hover:text-champagne hover:underline"
            >
              How it works
            </Link>
          </div>

          <div className="mt-12 grid gap-4 border-t border-beige/15 pt-6 sm:grid-cols-3">
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-champagne">
                Reservation limit
              </p>
              <p className="mt-1 text-sm font-medium text-beige">
                Up to six seats per match
              </p>
            </div>
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-champagne">
                Tier pricing
              </p>
              <p className="mt-1 text-sm font-medium text-beige">
                $0.05 to $0.10 per seat
              </p>
            </div>
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-champagne">
                Payment
              </p>
              <p className="mt-1 text-sm font-medium text-beige">
                No online payment collected
              </p>
            </div>
          </div>
        </div>
      </section>

      {upcomingAvailable.length > 0 && (
        <section className="mx-auto max-w-7xl px-5 pt-16 sm:px-8 lg:px-12 lg:pt-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
                Open for reservation
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold text-beige sm:text-4xl">
                Featured upcoming fixtures.
              </h2>
            </div>
            <Link
              to="/fixtures"
              className="text-sm font-semibold text-champagne transition-colors hover:text-beige"
            >
              View full schedule <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {upcomingAvailable.map((fixture, index) => (
              <article
                key={
                  fixture._id ??
                  `${fixture.home}-${fixture.away}-${fixture.date}-${index}`
                }
                className="luxury-card luxury-card-interactive flex flex-col justify-between p-5 sm:p-6"
              >
                <div>
                  <span className="inline-flex rounded-full border border-champagne/30 bg-champagne/10 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-champagne">
                    {fixture.competition}
                  </span>
                  <h3 className="mt-4 font-display text-xl font-semibold text-beige">
                    {fixture.home}{" "}
                    <span className="px-1 font-sans text-sm font-normal text-champagne">
                      vs
                    </span>{" "}
                    {fixture.away}
                  </h3>
                  <div className="mt-4 space-y-1.5 text-xs text-text-muted">
                    <p className="flex items-center gap-1.5">
                      <CalendarIcon className="h-3.5 w-3.5 text-champagne" />
                      {formatFixtureDate(fixture.date)} · {fixture.time} UTC
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPinIcon className="h-3.5 w-3.5 text-champagne" />
                      {fixture.venue}
                    </p>
                  </div>
                </div>

                <Link
                  to={
                    fixture._id
                      ? `/booking/form?fixture=${encodeURIComponent(fixture._id)}`
                      : "/booking/form"
                  }
                  className="luxury-button luxury-button-secondary luxury-button-compact mt-6 w-full justify-between px-4"
                >
                  <span>Reserve seats</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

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
            every detail stays in view.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {highlights.map(({ number, title, description }) => (
            <article key={number} className="luxury-card min-h-56 p-6">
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
                className="luxury-card flex min-h-52 flex-col p-6"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne">
                  {tier.badge}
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
                  <p className="shrink-0 font-display text-2xl font-semibold tabular-nums text-champagne">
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
            total before confirming.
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
