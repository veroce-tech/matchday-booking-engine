import { useState, type SubmitEvent } from "react"
import { useAuth, type Fixture } from "../context/AuthContext"
import ConfirmDialog from "./ConfirmDialog"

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

const getFixtureDate = (date: string) => {
  const parsedDate = new Date(date)
  return Number.isNaN(parsedDate.getTime())
    ? date
    : new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(parsedDate)
}

export default function ManageFixtures() {
  const { fixtures, loadingFixtures, refreshFixtures } = useAuth()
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
    setSubmitting(true)

    let response: Response
    try {
      response = await fetch(
        editingId
          ? `/api/auth/fixture/${encodeURIComponent(editingId)}`
          : "/api/auth/fixture",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(draft),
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
      setServerError("This match cannot be removed because its ID is unavailable.")
      return
    }
    setServerError("")
    setSuccess("")
    setFixtureToDelete(fixture)
  }

  const confirmDelete = async () => {
    const fixtureId = fixtureToDelete?._id
    if (!fixtureId) {
      setServerError("This match cannot be removed because its ID is unavailable.")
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
        `/api/auth/fixture/${encodeURIComponent(fixtureId)}`,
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
    setDraft({
      competition: fixture.competition,
      home: fixture.home,
      away: fixture.away,
      date: fixture.date.slice(0, 10),
      time: fixture.time,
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
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
          Administration
        </p>
        <h1 className="mt-3 font-display text-4xl font-semibold text-beige">
          Manage matches
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-text-muted">
          Add matches, refine their details, or remove them from the schedule.
        </p>
      </section>

      <section className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <form
          onSubmit={requestSave}
          className="luxury-card h-fit space-y-5 p-6 sm:p-8"
        >
          <div>
            <h2 className="font-display text-xl font-semibold text-beige">
              {editingId ? "Edit match" : "Add a match"}
            </h2>
            <p className="mt-2 text-sm text-text-muted">
              Enter the match details below.
            </p>
          </div>

          {(
            [
              ["competition", "Competition"],
              ["home", "Home team"],
              ["away", "Away team"],
              ["date", "Date"],
              ["time", "Time"],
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
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-beige outline-none transition focus:border-champagne focus:ring-4 focus:ring-champagne/15"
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
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-beige outline-none transition placeholder:text-muted focus:border-champagne focus:ring-4 focus:ring-champagne/15"
                />
              )}
            </div>
          ))}

          {serverError && (
            <p role="alert" className="text-sm text-champagne">
              {serverError}
            </p>
          )}
          {success && (
            <p role="status" className="text-sm text-champagne">
              {success}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="luxury-button luxury-button-primary px-5 disabled:cursor-not-allowed disabled:opacity-50"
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
          <h2 className="font-display text-xl font-semibold text-beige">
            Current matches
          </h2>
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
            <ul className="mt-4 space-y-3">
              {fixtures.map((fixture, index) => (
                <li
                  key={
                    fixture._id ??
                    `${fixture.home}-${fixture.away}-${fixture.date}-${index}`
                  }
                  className="luxury-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <h3 className="font-semibold text-beige">
                      {fixture.home} <span className="text-text-muted">vs</span>{" "}
                      {fixture.away}
                    </h3>
                    <p className="mt-1 text-sm text-text-muted">
                      {fixture.competition} · {getFixtureDate(fixture.date)} ·{" "}
                      {fixture.time}
                    </p>
                    <p className="mt-1 text-sm text-text-muted">
                      {fixture.venue}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => beginEditing(fixture)}
                      disabled={
                        !fixture._id || submitting || deletingId === fixture._id
                      }
                      className="rounded-lg border border-border px-3 py-2 text-sm text-beige transition-colors hover:border-champagne disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDelete(fixture)}
                      disabled={
                        !fixture._id || submitting || deletingId === fixture._id
                      }
                      className="rounded-lg border border-border px-3 py-2 text-sm text-beige transition-colors hover:border-champagne disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {deletingId === fixture._id ? "Removing..." : "Remove"}
                    </button>
                  </div>
                </li>
              ))}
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
