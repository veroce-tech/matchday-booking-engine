import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import useCurrentTime from "../hooks/useCurrentTime"
import { apiUrl } from "../utils/api"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
  getFixtureTimingMessage,
  getFixtureTimingStatus,
  parseFixtureKickoffUtc,
} from "../utils/fixtureTiming"
import { CalendarIcon, MapPinIcon } from "./ui/Icons"

interface FixtureHistoryItem {
  _id: string
  competition: string
  home: string
  away: string
  date: string
  time: string
  venue: string
  editedAt: string | null
  isDeleted: boolean
  deletedAt: string | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0

const parseHistoryItem = (value: unknown): FixtureHistoryItem | null => {
  if (!isRecord(value)) return null
  const { _id, competition, home, away, date, time, venue, editedAt, isDeleted, deletedAt } =
    value
  if (
    !isNonEmptyString(_id) ||
    !isNonEmptyString(competition) ||
    !isNonEmptyString(home) ||
    !isNonEmptyString(away) ||
    !isNonEmptyString(date) ||
    Number.isNaN(Date.parse(date)) ||
    !isNonEmptyString(time) ||
    !isNonEmptyString(venue) ||
    typeof isDeleted !== "boolean"
  ) {
    return null
  }

  return {
    _id,
    competition,
    home,
    away,
    date,
    time,
    venue,
    editedAt: isNonEmptyString(editedAt) ? editedAt : null,
    isDeleted,
    deletedAt: isNonEmptyString(deletedAt) ? deletedAt : null,
  }
}

const deduplicateAndSortHistory = (
  items: ReadonlyArray<FixtureHistoryItem>,
): FixtureHistoryItem[] => {
  const byId = new Map<string, FixtureHistoryItem>()
  for (const item of items) {
    byId.set(item._id, item)
  }
  return Array.from(byId.values()).sort((a, b) => {
    const aTime = parseFixtureKickoffUtc(a.date, a.time) ?? Date.parse(a.date)
    const bTime = parseFixtureKickoffUtc(b.date, b.time) ?? Date.parse(b.date)
    return aTime - bTime
  })
}

const formatAuditTimestamp = (iso: string): string | null => {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return null
  const target = new Date(parsed)
  const datePart = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
  }).format(target)
  const timePart = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(target)
  return `${datePart} at ${timePart}`
}

export default function FixtureHistory() {
  const { user } = useAuth()
  const isAdmin = user?.role === "admin"
  const now = useCurrentTime()
  const [entries, setEntries] = useState<FixtureHistoryItem[]>([])
  const [loading, setLoading] = useState(isAdmin)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!isAdmin) return

    let active = true
    const controller = new AbortController()

    const loadHistory = async () => {
      setLoading(true)
      setError("")
      try {
        const res = await fetch(apiUrl("/api/auth/fixture/history"), {
          credentials: "include",
          signal: controller.signal,
        })
        const data: unknown = await res.json().catch(() => null)
        if (!active) return

        if (!res.ok) {
          const message =
            isRecord(data) && typeof data.message === "string"
              ? data.message
              : "Fixture history could not be loaded right now."
          setError(message)
          setEntries([])
          return
        }

        const rawItems =
          isRecord(data) && Array.isArray(data.fixtures) ? data.fixtures : []
        const parsed = rawItems
          .map(parseHistoryItem)
          .filter((item): item is FixtureHistoryItem => item !== null)
        setEntries(deduplicateAndSortHistory(parsed))
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return
        if (!active) return
        setError("Network connection interrupted while loading fixture history.")
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadHistory()
    return () => {
      active = false
      controller.abort()
    }
  }, [isAdmin])

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
        <div className="luxury-card p-8 text-center text-sm text-champagne" role="alert">
          Administrator privileges are required to view fixture history.
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <div className="space-y-8">
        <header className="flex flex-col justify-between gap-6 border-b border-border-subtle pb-8 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
              Complete archive
            </p>
            <h1 className="mt-3 font-display text-4xl font-semibold text-beige sm:text-5xl">
              Fixture history
            </h1>
            <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
              A complete chronological ledger of every scheduled, completed,
              revised, and withdrawn matchday fixture.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="luxury-card px-4 py-3 text-left">
              <p className="text-[0.65rem] uppercase tracking-[0.16em] text-text-muted">
                Recorded fixtures
              </p>
              <p className="mt-0.5 font-display text-xl font-semibold tabular-nums text-beige">
                {entries.length}
              </p>
            </div>
            <Link
              to="/fixtures"
              className="luxury-button luxury-button-secondary px-4 text-xs"
            >
              Active schedule
            </Link>
          </div>
        </header>

        {loading ? (
          <div
            className="luxury-card flex items-center gap-3 p-6 text-sm text-text-muted"
            role="status"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
            Loading fixture archive...
          </div>
        ) : error ? (
          <div className="luxury-card p-8 text-sm text-champagne" role="alert">
            {error}
          </div>
        ) : entries.length === 0 ? (
          <section className="luxury-card p-8 text-center">
            <h2 className="font-display text-2xl font-semibold text-beige">
              No archived fixtures yet
            </h2>
            <p className="mt-2 text-sm text-text-muted">
              Fixtures added to the matchday calendar appear here automatically.
            </p>
          </section>
        ) : (
          <div className="grid gap-4">
            {entries.map((entry) => {
              const timingStatus = getFixtureTimingStatus(entry, now)
              const isAvailable =
                !entry.isDeleted && timingStatus === "available"
              const editedLabel = entry.editedAt
                ? formatAuditTimestamp(entry.editedAt)
                : null
              const deletedLabel = entry.deletedAt
                ? formatAuditTimestamp(entry.deletedAt)
                : null

              return (
                <article
                  key={entry._id}
                  className={`luxury-card grid gap-5 p-5 sm:p-6 lg:grid-cols-[15rem_minmax(0,1fr)_auto] lg:items-center ${
                    entry.isDeleted ? "opacity-80" : ""
                  }`}
                >
                  <div className="border-b border-border-subtle pb-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
                    <span className="inline-flex rounded-full border border-champagne/30 bg-champagne/10 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-champagne">
                      {entry.competition}
                    </span>
                    <p className="mt-3 flex items-center gap-1.5 text-sm font-medium tabular-nums text-beige">
                      <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-champagne" />
                      <span>
                        {formatFixtureKickoffDate(entry.date, entry.time)}
                      </span>
                    </p>
                    <p className="mt-1 pl-5 text-xs tabular-nums text-text-muted">
                      Kickoff {formatFixtureKickoffTime(entry.date, entry.time)}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-semibold tracking-normal text-beige sm:text-2xl">
                      {entry.home}{" "}
                      <span className="px-1.5 font-sans text-sm font-normal text-champagne">
                        vs
                      </span>{" "}
                      {entry.away}
                    </h2>
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-text-secondary">
                      <MapPinIcon className="h-4 w-4 shrink-0 text-champagne" />
                      <span>{entry.venue}</span>
                    </p>
                    {editedLabel && (
                      <p className="mt-2 text-xs text-champagne">
                        Edited on {editedLabel}
                      </p>
                    )}
                    {entry.isDeleted && deletedLabel && (
                      <p className="mt-1 text-xs text-danger">
                        Removed from active schedule on {deletedLabel}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-start gap-3 border-t border-border-subtle pt-4 lg:items-end lg:border-t-0 lg:pt-0">
                    {entry.isDeleted ? (
                      <span className="rounded-full border border-danger/40 bg-danger/10 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-danger">
                        Deleted fixture
                      </span>
                    ) : (
                      <span
                        className={`rounded-full border px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] ${
                          isAvailable
                            ? "border-success/40 bg-success/10 text-success"
                            : "border-border text-text-muted"
                        }`}
                      >
                        {getFixtureTimingMessage(timingStatus)}
                      </span>
                    )}

                    {isAvailable && (
                      <Link
                        to={`/booking/form?fixture=${encodeURIComponent(entry._id)}`}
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
    </div>
  )
}
