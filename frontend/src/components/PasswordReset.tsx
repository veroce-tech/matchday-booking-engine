import { useState, type SubmitEvent } from "react"
import { Link, useParams } from "react-router-dom"
import { apiUrl } from "../utils/api"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const getMessage = (value: unknown, fallback: string) =>
  isRecord(value) && typeof value.message === "string"
    ? value.message
    : fallback

export default function PasswordReset() {
  const { token } = useParams()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [requestSent, setRequestSent] = useState(false)
  const [passwordUpdated, setPasswordUpdated] = useState(false)

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage("")
    setError("")

    if (token && password !== confirmPassword) {
      setError("The passwords do not match. Please check both entries.")
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch(
        apiUrl(
          token
            ? `/api/auth/password-reset/${encodeURIComponent(token)}`
            : "/api/auth/password-reset/request",
        ),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(
            token ? { password } : { email: email.trim() },
          ),
        },
      )
      const data: unknown = await response.json()

      if (!response.ok) {
        setError(
          getMessage(
            data,
            "We could not complete your request. Please try again shortly.",
          ),
        )
        return
      }

      if (token) {
        setPasswordUpdated(true)
        setMessage("Your password has been updated. You may now sign in.")
      } else {
        setRequestSent(true)
        setMessage(
          "If an account is registered with that email address, a secure reset link will arrive shortly.",
        )
      }
    } catch (requestError) {
      console.error("Password-reset request failed:", requestError)
      setError(
        "We could not reach account services. Please try again shortly.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 lg:py-20">
      <section className="luxury-card mx-auto max-w-xl p-6 sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
          Account security
        </p>
        <h1 className="mt-4 font-display text-3xl font-semibold text-beige sm:text-4xl">
          {token ? "Create a new password." : "Restore account access."}
        </h1>
        <p className="mt-3 text-sm leading-6 text-text-muted">
          {token
            ? "Choose a new password to secure your account and continue."
            : "Enter the email address associated with your account. If an account is registered, we will send a secure reset link."}
        </p>

        {!requestSent && !passwordUpdated && (
          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {token ? (
              <>
                <div>
                  <label
                    htmlFor="reset-password"
                    className="mb-2 block text-sm font-medium text-text-secondary"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="luxury-input pr-20"
                    />
                    <button
                      type="button"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="absolute inset-y-0 right-3 my-auto h-fit rounded px-2 py-1 text-xs font-semibold text-champagne hover:text-beige"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="reset-password-confirm"
                    className="mb-2 block text-sm font-medium text-text-secondary"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="reset-password-confirm"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    className="luxury-input"
                  />
                </div>
              </>
            ) : (
              <div>
                <label
                  htmlFor="reset-email"
                  className="mb-2 block text-sm font-medium text-text-secondary"
                >
                  Email address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="luxury-input"
                />
              </div>
            )}

            {error && (
              <p className="text-sm text-error" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="luxury-button luxury-button-primary w-full"
            >
              {submitting
                ? "Processing your request..."
                : token
                  ? "Update password"
                  : "Send reset link"}
            </button>
          </form>
        )}

        {(requestSent || passwordUpdated) && (
          <div
            className="mt-7 rounded-xl border border-champagne/35 bg-background/60 p-4 text-sm leading-6 text-text-secondary"
            role="status"
          >
            {message}
          </div>
        )}

        <Link
          to="/login"
          className="mt-7 inline-flex text-sm font-semibold text-champagne transition-colors hover:text-beige hover:underline"
        >
          ← Return to sign in
        </Link>
      </section>
    </div>
  )
}
