import { useState, type SubmitEvent } from "react"
import { Link } from "react-router-dom"
import { useAuth, type Fixture } from "../context/AuthContext"
import useCurrentTime from "../hooks/useCurrentTime"
import { apiUrl } from "../utils/api"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
  fromUtcFixtureDateTime,
  getFixtureTimingMessage,
  getFixtureTimingStatus,
  toUtcFixtureDateTime,
} from "../utils/fixtureTiming"
import ConfirmDialog from "./ConfirmDialog"
import { CalendarIcon, MapPinIcon } from "./ui/Icons"

interface FixtureDraft {
  competition: string
  home: string
  away: string
  date: string
  time: string
  venue: string
}

const emptyDraft: FixtureDraft = {
  competition: "",
  home: "",
  away: "",
  date: "",
  time: "",
  venue: "",
}

const VENUE_OPTIONS = [
  "Camp Nou Stadium",
  "Education City Stadium",
  "San Siro Stadium",
  "Santiago Bernabéu Stadium",
  "Wembley Stadium",
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const getApiMessage = (value: unknown, fallback: string) => {
  if (isRecord(value) && typeof value.message === "string") {
    return value.message
  }
  if (isRecord(value) && isRecord(value.errors)) {
    const messages = Object.values(value.errors)
      .filter(
        (errors): errors is string[] =>
          Array.isArray(errors) &&
          errors.every((message) => typeof message === "string"),
      )
      .flat()
    if (messages.length) return messages.join(" ")
  }
  return fallback
}

export default function ManageFixtures() {
  const { fixtures, loadingFixtures, refreshFixtures } = useAuth()
  const now = useCurrentTime()
  const [draft, setDraft] = useState<FixtureDraft>(emptyDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [serverError, setServerError] = useState("")
  const [success, setSuccess] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [showSaveConfirm, setShowSaveConfirm] = useState(false)
  const [fixtureToDelete, setFixtureToDelete] = useState<Fixture | null>(null)

  const resetForm = () => {
    setDraft(emptyDraft)
    setEditingId(null)
  }

  const requestSave = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setServerError("")
    setSuccess("")
    setShowSaveConfirm(true)
  }

  const confirmSave = async () => {
    setServerError("")
    setSuccess("")
    const utcSchedule = toUtcFixtureDateTime(draft.date, draft.time)
    if (!utcSchedule) {
      setServerError("Enter a valid kickoff date and time.")
      setShowSaveConfirm(false)
      return
    }
    setSubmitting(true)

    let response: Response
    try {
      response = await fetch(
        apiUrl(
          editingId
            ? `/api/auth/fixture/${encodeURIComponent(editingId)}`
            : "/api/auth/fixture",
        ),
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            ...draft,
            date: utcSchedule.date,
            time: utcSchedule.time,
          }),
        },
      )
    } catch (error) {
      console.error("Match save request failed:", error)
      setServerError("We could not save the match. Please try again shortly.")
      setSubmitting(false)
      setShowSaveConfirm(false)
      return
    }

    let data: unknown
    try {
      data = await response.json()
    } catch (error) {
      console.error("Match save response was invalid:", error)
      setServerError(
        "The server returned an invalid response. Please try again shortly.",
      )
      setSubmitting(false)
      setShowSaveConfirm(false)
      return
    }

    if (!response.ok) {
      setServerError(
        getApiMessage(data, "We could not save the match. Please try again."),
      )
      setSubmitting(false)
      setShowSaveConfirm(false)
      return
    }

    try {
      await refreshFixtures()
    } catch (error) {
      console.error("Match schedule refresh failed after saving:", error)
      setServerError(
        "The match was saved, but the schedule could not be refreshed.",
      )
      setSubmitting(false)
      setShowSaveConfirm(false)
      return
    }

    setSuccess(editingId ? "Match details updated." : "Match added.")
    resetForm()
    setSubmitting(false)
    setShowSaveConfirm(false)
  }

  const requestDelete = (fixture: Fixture) => {
    if (!fixture._id) {
      setServerError(
        "This match cannot be removed because its ID is unavailable.",
      )
      return
    }
    setServerError("")
    setSuccess("")
    setFixtureToDelete(fixture)
  }

  const confirmDelete = async () => {
    const fixtureId = fixtureToDelete?._id
    if (!fixtureId) {
      setServerError(
        "This match cannot be removed because its ID is unavailable.",
      )
      setFixtureToDelete(null)
      return
    }

    const fixture = fixtureToDelete
    setServerError("")
    setSuccess("")
    setDeletingId(fixtureId)
    let response: Response
    try {
      response = await fetch(
        apiUrl(`/api/auth/fixture/${encodeURIComponent(fixtureId)}`),
        { method: "DELETE", credentials: "include" },
      )
    } catch (error) {
      console.error("Match removal request failed:", error)
      setServerError(
        "We could not remove the match. Please try again shortly.",
      )
      setDeletingId(null)
      setFixtureToDelete(null)
      return
    }

    let data: unknown
    try {
      data = await response.json()
    } catch (error) {
      console.error("Match removal response was invalid:", error)
      setServerError(
        "The server returned an invalid response. Please try again shortly.",
      )
      setDeletingId(null)
      setFixtureToDelete(null)
      return
    }

    if (!response.ok) {
      setServerError(
        getApiMessage(
          data,
          "We could not remove the match. Please try again.",
        ),
      )
      setDeletingId(null)
      setFixtureToDelete(null)
      return
    }

    try {
      await refreshFixtures()
    } catch (error) {
      console.error("Match schedule refresh failed after removal:", error)
      setServerError(
        "The match was removed, but the schedule could not be refreshed.",
      )
      setDeletingId(null)
      setFixtureToDelete(null)
      return
    }

    setSuccess("Match removed.")
    if (editingId === fixture._id) resetForm()
    setDeletingId(null)
    setFixtureToDelete(null)
  }

  const beginEditing = (fixture: Fixture) => {
    if (!fixture._id) return
    setServerError("")
    setSuccess("")
    setEditingId(fixture._id)
    const localSchedule = fromUtcFixtureDateTime(fixture.date, fixture.time)
    setDraft({
      competition: fixture.competition,
      home: fixture.home,
      away: fixture.away,
      date: localSchedule?.date ?? fixture.date.slice(0, 10),
      time: localSchedule?.time ?? fixture.time,
      venue: fixture.venue,
    })
  }

  const updateDraft = (field: keyof FixtureDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }))
  }

  const saveConfirmLabel = editingId ? "Update match" : "Add match"
  const saveConfirmPrompt = editingId
    ? "Would you like to save these changes to this match?"
    : "Would you like to add this match to the schedule?"

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <header className="flex flex-col justify-between gap-6 border-b border-border-subtle pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Administration
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold text-beige sm:text-5xl">
            Manage matches
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-text-muted sm:text-base">
            Add upcoming matches, refine kickoff or venue details, or remove
            unbooked matches from the schedule.
          </p>
        </div>
        <Link
          to="/fixture-history"
          className="luxury-button luxury-button-secondary w-fit px-5 text-xs"
        >
          Fixture history archive
        </Link>
      </header>

      <section className="mt-9 grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <form
          onSubmit={requestSave}
          className="luxury-card h-fit space-y-5 p-6 sm:p-8 lg:sticky lg:top-28"
        >
          <div>
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-champagne">
              {editingId ? "Editing schedule entry" : "New schedule entry"}
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold text-beige">
              {editingId ? "Edit match" : "Add a match"}
            </h2>
            <p className="mt-1.5 text-sm text-text-muted">
              Enter the match details below.
            </p>
          </div>

          {(
            [
              ["competition", "Competition"],
              ["home", "Home team"],
              ["away", "Away team"],
              ["date", "Date (local)"],
              ["time", "Time (local)"],
              ["venue", "Venue"],
            ] as const
          ).map(([field, label]) => (
            <div key={field}>
              <label
                htmlFor={`fixture-${field}`}
                className="mb-2 block text-sm font-medium text-text-secondary"
              >
                {label}
              </label>
              {field === "venue" ? (
                <select
                  id={`fixture-${field}`}
                  required
                  disabled={submitting}
                  value={draft[field]}
                  onChange={(event) => updateDraft(field, event.target.value)}
                  className="luxury-input"
                >
                  <option value="" disabled>
                    Choose a venue
                  </option>
                  {draft.venue &&
                    !VENUE_OPTIONS.includes(
                      draft.venue as (typeof VENUE_OPTIONS)[number],
                    ) && <option value={draft.venue}>{draft.venue}</option>}
                  {VENUE_OPTIONS.map((venue) => (
                    <option key={venue} value={venue}>
                      {venue}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`fixture-${field}`}
                  type={
                    field === "date"
                      ? "date"
                      : field === "time"
                        ? "time"
                        : "text"
                  }
                  required
                  disabled={submitting}
                  value={draft[field]}
                  onChange={(event) => updateDraft(field, event.target.value)}
                  className="luxury-input"
                />
              )}
            </div>
          ))}

          {serverError && (
            <p role="alert" className="text-sm text-error">
              {serverError}
            </p>
          )}
          {success && (
            <p role="status" className="text-sm text-champagne">
              {success}
            </p>
          )}

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="luxury-button luxury-button-primary px-6"
            >
              {submitting
                ? "Saving match..."
                : editingId
                  ? "Save changes"
                  : "Add match"}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                disabled={submitting}
                className="luxury-button luxury-button-secondary px-5"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div>
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-2xl font-semibold text-beige">
              Current matches
            </h2>
            {fixtures && (
              <span className="rounded-full border border-border px-3 py-1 text-xs tabular-nums text-text-muted">
                {fixtures.length} total
              </span>
            )}
          </div>

          {loadingFixtures ? (
            <p className="mt-4 text-sm text-text-muted" role="status">
              Loading the match schedule...
            </p>
          ) : fixtures === null ? (
            <p className="mt-4 text-sm text-text-muted" role="alert">
              We could not load the match schedule. You can still add a match.
            </p>
          ) : fixtures.length === 0 ? (
            <p className="mt-4 text-sm text-text-muted">
              No matches are on the schedule at this time.
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {fixtures.map((fixture, index) => {
                const status = getFixtureTimingStatus(fixture, now)
                return (
                  <li
                    key={
                      fixture._id ??
                      `${fixture.home}-${fixture.away}-${fixture.date}-${index}`
                    }
                    className="luxury-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-champagne/30 bg-champagne/10 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-champagne">
                          {fixture.competition}
                        </span>
                        <span className="text-[0.68rem] text-text-muted">
                          {getFixtureTimingMessage(status)}
                        </span>
                      </div>
                      <h3 className="mt-2.5 font-display text-lg font-semibold text-beige">
                        {fixture.home}{" "}
                        <span className="px-1 font-sans text-xs font-normal text-champagne">
                          vs
                        </span>{" "}
                        {fixture.away}
                      </h3>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarIcon className="h-3.5 w-3.5 text-champagne" />
                          {formatFixtureKickoffDate(
                            fixture.date,
                            fixture.time,
                          )}{" "}
                          ·{" "}
                          {formatFixtureKickoffTime(
                            fixture.date,
                            fixture.time,
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPinIcon className="h-3.5 w-3.5 text-champagne" />
                          {fixture.venue}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => beginEditing(fixture)}
                        disabled={
                          !fixture._id ||
                          submitting ||
                          deletingId === fixture._id
                        }
                        className="luxury-button luxury-button-secondary luxury-button-compact px-4"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDelete(fixture)}
                        disabled={
                          !fixture._id ||
                          submitting ||
                          deletingId === fixture._id
                        }
                        className="luxury-button luxury-button-secondary luxury-button-compact px-4"
                      >
                        {deletingId === fixture._id ? "Removing..." : "Remove"}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      <ConfirmDialog
        isOpen={showSaveConfirm}
        prompt={saveConfirmPrompt}
        confirmLabel={saveConfirmLabel}
        onCancel={() => {
          if (!submitting) setShowSaveConfirm(false)
        }}
        onConfirm={confirmSave}
        confirming={submitting}
      />
      <ConfirmDialog
        isOpen={fixtureToDelete !== null}
        prompt={
          fixtureToDelete
            ? `Would you like to remove ${fixtureToDelete.home} vs ${fixtureToDelete.away} from the schedule? This action cannot be undone.`
            : "Would you like to remove this match from the schedule?"
        }
        confirmLabel="Remove match"
        onCancel={() => {
          if (!deletingId) setFixtureToDelete(null)
        }}
        onConfirm={confirmDelete}
        confirming={deletingId !== null}
      />
    </div>
  )
}
