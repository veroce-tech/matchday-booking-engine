import { useState } from "react"
import { Link } from "react-router-dom"
import { useAuth, type Fixture } from "../../context/AuthContext"
import useCurrentTime from "../../hooks/useCurrentTime"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
  getFixtureTimingMessage,
  getFixtureTimingStatus,
  isFixtureVisibleInActiveSchedule,
} from "../../utils/fixtureTiming"
import { CalendarIcon, MapPinIcon } from "./Icons"

interface FixturesVariableProps {
  fixtures: Fixture[]
}

type StatusFilter = "all" | "available" | "closed"

export default function FixturesVariable({
  fixtures,
}: FixturesVariableProps) {
  const { user } = useAuth()
  const now = useCurrentTime()
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const activeFixtures = fixtures.filter((fixture) =>
    isFixtureVisibleInActiveSchedule(fixture, now),
  )
  const fixturesWithStatus = activeFixtures.map((fixture) => ({
    fixture,
    timingStatus: getFixtureTimingStatus(fixture, now),
  }))

  const openCount = fixturesWithStatus.filter(
    ({ timingStatus }) => timingStatus === "available",
  ).length

  const filteredFixtures = fixturesWithStatus.filter(
    ({ fixture, timingStatus }) => {
      if (statusFilter === "available" && timingStatus !== "available") {
        return false
      }
      if (statusFilter === "closed" && timingStatus === "available") {
        return false
      }
      if (!normalizedQuery) return true

      const searchable = [
        fixture.home,
        fixture.away,
        fixture.competition,
        fixture.venue,
      ]
        .join(" ")
        .toLowerCase()
      return searchable.includes(normalizedQuery)
    },
  )

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-6 border-b border-border-subtle pb-8 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Matchday calendar
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold text-beige sm:text-5xl">
            Upcoming fixtures
          </h1>
          <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
            Explore scheduled matches, kickoff windows, and venues. Seats open
            up to 72 hours prior to kickoff from $0.05 to $0.10 per seat.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="luxury-card px-4 py-3 text-left">
            <p className="text-[0.65rem] uppercase tracking-[0.16em] text-text-muted">
              Scheduled
            </p>
            <p className="mt-0.5 font-display text-xl font-semibold tabular-nums text-beige">
              {activeFixtures.length}
            </p>
          </div>
          <div className="luxury-card px-4 py-3 text-left">
            <p className="text-[0.65rem] uppercase tracking-[0.16em] text-text-muted">
              Open for booking
            </p>
            <p className="mt-0.5 font-display text-xl font-semibold tabular-nums text-champagne">
              {openCount}
            </p>
          </div>
          {user?.role === "admin" && (
            <Link
              to="/fixture-history"
              className="luxury-button luxury-button-secondary self-stretch px-4 text-xs"
            >
              Fixture history
            </Link>
          )}
        </div>
      </header>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter fixtures by status">
          {(
            [
              ["all", "All matches"],
              ["available", "Open for booking"],
              ["closed", "Closed or completed"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`rounded-full border px-4 py-2 text-xs font-semibold transition-all ${
                statusFilter === id
                  ? "border-champagne bg-champagne text-background"
                  : "border-border bg-surface/65 text-text-secondary hover:border-border-strong hover:text-beige"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="w-full sm:max-w-xs">
          <label htmlFor="fixture-search" className="sr-only">
            Search fixtures by club, competition, or venue
          </label>
          <input
            id="fixture-search"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search club, league, or venue..."
            className="luxury-input min-h-10 py-2"
          />
        </div>
      </div>

      {filteredFixtures.length === 0 ? (
        <section className="luxury-card p-8 text-center">
          <h2 className="font-display text-2xl font-semibold text-beige">
            No matching fixtures
          </h2>
          <p className="mt-2 text-sm text-text-muted">
            {activeFixtures.length === 0
              ? "No matches are currently on the active schedule. Please check back shortly."
              : "Adjust your search or status filter to view other scheduled matches."}
          </p>
        </section>
      ) : (
        <div className="grid gap-4">
          {filteredFixtures.map(({ fixture, timingStatus }, index) => {
            const isAvailable = timingStatus === "available"
            return (
              <article
                key={
                  fixture._id ??
                  `${fixture.home}-${fixture.away}-${fixture.date}-${index}`
                }
                className="luxury-card luxury-card-interactive grid gap-5 p-5 sm:p-6 lg:grid-cols-[13rem_minmax(0,1fr)_auto] lg:items-center"
              >
                <div className="border-b border-border-subtle pb-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
                  <span className="inline-flex rounded-full border border-champagne/30 bg-champagne/10 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-champagne">
                    {fixture.competition}
                  </span>
                  <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-beige">
                    <CalendarIcon className="h-3.5 w-3.5 text-champagne" />
                    {formatFixtureKickoffDate(fixture.date, fixture.time)}
                  </p>
                  <p className="mt-1 pl-5 text-xs tabular-nums text-text-muted">
                    Kickoff{" "}
                    {formatFixtureKickoffTime(fixture.date, fixture.time)}
                  </p>
                </div>

                <div className="min-w-0">
                  <h2 className="font-display text-xl font-semibold tracking-normal text-beige sm:text-2xl">
                    {fixture.home}{" "}
                    <span className="px-1.5 font-sans text-sm font-normal text-champagne">
                      vs
                    </span>{" "}
                    {fixture.away}
                  </h2>
                  <p className="mt-2 flex items-center gap-1.5 text-sm text-text-secondary">
                    <MapPinIcon className="h-4 w-4 shrink-0 text-champagne" />
                    <span>{fixture.venue}</span>
                  </p>
                </div>

                <div className="flex flex-col items-start gap-3 border-t border-border-subtle pt-4 lg:items-end lg:border-t-0 lg:pt-0">
                  <span
                    className={`rounded-full border px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] ${
                      isAvailable
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-border text-text-muted"
                    }`}
                  >
                    {getFixtureTimingMessage(timingStatus)}
                  </span>

                  {isAvailable && (
                    <Link
                      to={
                        fixture._id
                          ? `/booking/form?fixture=${encodeURIComponent(fixture._id)}`
                          : "/booking/form"
                      }
                      className="luxury-button luxury-button-primary luxury-button-compact px-5"
                    >
                      Reserve seats <span aria-hidden="true">↗</span>
                    </Link>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
