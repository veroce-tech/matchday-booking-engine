import { useState, type SubmitEvent } from "react"
import { useAuth } from "../context/AuthContext"
import validateUserCredentials from "../context/validateUserCredentials"
import { apiUrl } from "../utils/api"
import { getNameValidationError } from "../utils/nameValidation"
import ConfirmDialog from "./ConfirmDialog"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const getFieldErrors = (value: unknown): Record<string, string[]> => {
  if (!isRecord(value) || !isRecord(value.errors)) return {}

  return Object.fromEntries(
    Object.entries(value.errors).filter(
      (entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) &&
        entry[1].every((message) => typeof message === "string"),
    ),
  )
}

const getMessage = (value: unknown, fallback: string) =>
  isRecord(value) && typeof value.message === "string"
    ? value.message
    : fallback

export default function Profile() {
  const { user, setUser } = useAuth()
  const [username, setUsername] = useState(user?.username ?? "")
  const [email, setEmail] = useState(user?.email ?? "")
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [serverError, setServerError] = useState("")
  const [success, setSuccess] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [passwordErrors, setPasswordErrors] = useState<
    Record<string, string[]>
  >({})
  const [passwordError, setPasswordError] = useState("")
  const [passwordSuccess, setPasswordSuccess] = useState("")
  const [changingPassword, setChangingPassword] = useState(false)

  const usernameError =
    getNameValidationError(username, false) || errors.username?.[0] || ""

  const requestProfileUpdate = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrors({})
    setServerError("")
    setSuccess("")
    setShowConfirm(true)
  }

  const submitProfileUpdate = async () => {
    setErrors({})
    setServerError("")
    setSuccess("")
    setSubmitting(true)

    try {
      const response = await fetch(apiUrl("/api/auth/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, email }),
      })
      const data: unknown = await response.json()

      if (!response.ok) {
        setErrors(getFieldErrors(data))
        setServerError(
          getMessage(
            data,
            "We could not update your account details. Please try again.",
          ),
        )
        setShowConfirm(false)
        return
      }

      if (!isRecord(data) || !("user" in data)) {
        throw new Error("The profile response has an invalid shape.")
      }

      const updatedUser = validateUserCredentials(data.user)
      setUser(updatedUser)
      setUsername(updatedUser.username)
      setEmail(updatedUser.email)
      setSuccess("Your account details have been updated.")
      setShowConfirm(false)
    } catch (error) {
      console.error("Profile update failed:", error)
      setServerError(
        "We could not update your account details. Please try again shortly.",
      )
      setShowConfirm(false)
    } finally {
      setSubmitting(false)
    }
  }

  const submitPasswordChange = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPasswordErrors({})
    setPasswordError("")
    setPasswordSuccess("")

    if (newPassword !== confirmPassword) {
      setPasswordError("The new password and confirmation do not match.")
      return
    }

    setChangingPassword(true)
    try {
      const response = await fetch(apiUrl("/api/auth/password"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const data: unknown = await response.json()

      if (!response.ok) {
        setPasswordErrors(getFieldErrors(data))
        setPasswordError(
          getMessage(
            data,
            "We could not update your password. Please try again.",
          ),
        )
        return
      }

      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setPasswordSuccess("Your password has been updated.")
    } catch (error) {
      console.error("Password update failed:", error)
      setPasswordError(
        "We could not update your password. Please try again shortly.",
      )
    } finally {
      setChangingPassword(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <header className="mb-9 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Account settings
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold text-beige sm:text-5xl">
            Your profile
          </h1>
          <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
            Update your personal details and manage your account security.
          </p>
        </div>

        {user && (
          <span className="rounded-full border border-champagne/35 bg-champagne/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-champagne">
            {user.role === "admin" ? "Administrator account" : "Guest account"}
          </span>
        )}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="luxury-card p-6 sm:p-8">
          <div className="mb-6 border-b border-border-subtle pb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne">
              Personal details
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold text-beige">
              Account information
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Keep your name and email address current.
            </p>
          </div>

          <form onSubmit={requestProfileUpdate} className="space-y-5">
            <div>
              <label
                htmlFor="profile-username"
                className="mb-2 block text-sm font-medium text-text-secondary"
              >
                Name
              </label>
              <input
                id="profile-username"
                type="text"
                autoComplete="name"
                required
                maxLength={64}
                pattern="[A-Za-z0-9.]+"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value)
                  setErrors((current) => {
                    const next = { ...current }
                    delete next.username
                    return next
                  })
                }}
                aria-invalid={usernameError.length > 0}
                aria-describedby={
                  usernameError ? "profile-username-error" : undefined
                }
                className="luxury-input"
              />
              {usernameError && (
                <p
                  id="profile-username-error"
                  className="mt-1.5 text-sm text-error"
                  role="alert"
                >
                  {usernameError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="mb-2 block text-sm font-medium text-text-secondary"
              >
                Email address
              </label>
              <input
                id="profile-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="luxury-input"
              />
              {errors.email?.map((error) => (
                <p key={error} className="mt-2 text-sm text-error">
                  {error}
                </p>
              ))}
            </div>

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

            <button
              type="submit"
              disabled={submitting}
              className="luxury-button luxury-button-primary px-6"
            >
              {submitting ? "Saving details..." : "Save account details"}
            </button>
          </form>
        </section>

        <section className="luxury-card p-6 sm:p-8">
          <div className="mb-6 border-b border-border-subtle pb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne">
              Account security
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold text-beige">
              Change password
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Verify your current password before choosing a new one.
            </p>
          </div>

          <form onSubmit={submitPasswordChange} className="space-y-5">
            <div>
              <label
                htmlFor="current-password"
                className="mb-2 block text-sm font-medium text-text-secondary"
              >
                Current password
              </label>
              <div className="relative">
                <input
                  id="current-password"
                  type={showCurrentPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  className="luxury-input pr-20"
                />
                <button
                  type="button"
                  aria-label={
                    showCurrentPassword
                      ? "Hide current password"
                      : "Show current password"
                  }
                  aria-pressed={showCurrentPassword}
                  onClick={() =>
                    setShowCurrentPassword((visible) => !visible)
                  }
                  className="absolute inset-y-0 right-3 my-auto h-fit rounded px-2 py-1 text-xs font-semibold text-champagne hover:text-beige"
                >
                  {showCurrentPassword ? "Hide" : "Show"}
                </button>
              </div>
              {passwordErrors.currentPassword?.map((error) => (
                <p key={error} className="mt-2 text-sm text-error">
                  {error}
                </p>
              ))}
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="mb-2 block text-sm font-medium text-text-secondary"
              >
                New password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="luxury-input pr-20"
                />
                <button
                  type="button"
                  aria-label={
                    showNewPassword ? "Hide new password" : "Show new password"
                  }
                  aria-pressed={showNewPassword}
                  onClick={() => setShowNewPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-3 my-auto h-fit rounded px-2 py-1 text-xs font-semibold text-champagne hover:text-beige"
                >
                  {showNewPassword ? "Hide" : "Show"}
                </button>
              </div>
              {passwordErrors.newPassword?.map((error) => (
                <p key={error} className="mt-2 text-sm text-error">
                  {error}
                </p>
              ))}
            </div>

            <div>
              <label
                htmlFor="confirm-new-password"
                className="mb-2 block text-sm font-medium text-text-secondary"
              >
                Confirm new password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="luxury-input"
              />
            </div>

            {passwordError && (
              <p role="alert" className="text-sm text-error">
                {passwordError}
              </p>
            )}
            {passwordSuccess && (
              <p role="status" className="text-sm text-champagne">
                {passwordSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={changingPassword}
              className="luxury-button luxury-button-primary px-6"
            >
              {changingPassword ? "Updating password..." : "Update password"}
            </button>
          </form>
        </section>
      </div>

      <ConfirmDialog
        isOpen={showConfirm}
        prompt="Would you like to update your account with these details?"
        confirmLabel="Save account details"
        onCancel={() => {
          if (!submitting) setShowConfirm(false)
        }}
        onConfirm={submitProfileUpdate}
        confirming={submitting}
      />
    </div>
  )
}
