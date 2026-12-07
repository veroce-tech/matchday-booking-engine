import { Link } from "react-router-dom"
import type { Fixture } from "../../context/AuthContext"
import useCurrentTime from "../../hooks/useCurrentTime"
import {
  getFixtureTimingMessage,
  getFixtureTimingStatus,
} from "../../utils/fixtureTiming"

interface FixturesVariableProps {
  fixtures: Fixture[]
}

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

export default function FixturesVariable({
  fixtures,
}: FixturesVariableProps) {
  const now = useCurrentTime()

  return (
    <div
      className="overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label="Fixture schedule table"
    >
      <table className="w-full min-w-176 table-fixed border-collapse text-left">
        <caption className="caption-top pb-5 text-left font-display text-3xl font-semibold text-beige sm:text-4xl">
          All fixtures
        </caption>
        <colgroup>
          <col className="w-[15%]" />
          <col className="w-[28%]" />
          <col className="w-[19%]" />
          <col className="w-[18%]" />
          <col className="w-[20%]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border-strong">
            <th
              scope="col"
              className="px-4 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted"
            >
              Date &amp; time
            </th>
            <th
              scope="col"
              className="px-4 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted"
            >
              Fixture
            </th>
            <th
              scope="col"
              className="px-4 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted"
            >
              Competition
            </th>
            <th
              scope="col"
              className="px-4 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted"
            >
              Venue
            </th>
            <th
              scope="col"
              className="px-4 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted"
            >
              Ticketing
            </th>
          </tr>
        </thead>
        <tbody>
          {fixtures.length === 0 ? (
            <tr className="border-b border-border-subtle">
              <td colSpan={5} className="px-4 py-8 text-sm text-text-muted">
                No fixtures are currently available. Please check back soon.
              </td>
            </tr>
          ) : (
            fixtures.map((fixture, index) => {
              const timingStatus = getFixtureTimingStatus(fixture, now)

              return (
                <tr
                  key={
                    fixture._id ??
                    `${fixture.home}-${fixture.away}-${fixture.date}-${index}`
                  }
                  className="border-b border-border-subtle transition-colors hover:bg-surface/40"
                >
                  <td className="whitespace-nowrap px-4 py-5 align-top">
                    <p className="text-sm font-medium text-beige">
                      {formatFixtureDate(fixture.date)}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {fixture.time}
                    </p>
                  </td>
                  <th
                    scope="row"
                    className="px-4 py-5 text-left align-top text-sm font-medium text-beige"
                  >
                    {fixture.home}{" "}
                    <span className="px-2 text-text-muted">vs</span>{" "}
                    {fixture.away}
                  </th>
                  <td className="px-4 py-5 align-top text-sm text-text-secondary">
                    {fixture.competition}
                  </td>
                  <td className="px-4 py-5 align-top text-sm text-text-secondary">
                    {fixture.venue}
                  </td>
                  <td className="px-4 py-5 align-top">
                    <p className="text-xs leading-5 text-text-muted">
                      {getFixtureTimingMessage(timingStatus)}
                    </p>
                    {timingStatus === "available" && (
                      <Link
                        to={
                          fixture._id
                            ? `/booking/form?fixture=${encodeURIComponent(fixture._id)}`
                            : "/booking/form"
                        }
                        className="mt-2 inline-flex text-sm font-semibold text-champagne transition-colors hover:text-beige"
                      >
                        Reserve seats <span aria-hidden="true">↗</span>
                      </Link>
                    )}
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
