import { useState, type SubmitEvent } from "react"
import { NavLink, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import validateUserCredentials from "../context/validateUserCredentials"
import { apiUrl } from "../utils/api"
import { getRedirectTarget, parseAuthResponse } from "../utils/authResponse"
import { getNameValidationError } from "../utils/nameValidation"

export default function AdminSignUp() {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [serverErrors, setServerErrors] = useState("")
  const [serverNotice, setServerNotice] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const nameError =
    getNameValidationError(name, false) || errors.username?.[0] || ""

  const { setUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTarget = getRedirectTarget(location.state)

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrors({})
    setServerErrors("")
    setServerNotice("")
    const validationError = getNameValidationError(name, true)
    if (validationError) {
      setErrors({ username: [validationError] })
      return
    }
    setSubmitting(true)
    const role = "admin"

    try {
      const res = await fetch(apiUrl("/api/auth/signup"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username: name, email, password, role }),
      })

      const data = parseAuthResponse(await res.json())

      if (!res.ok) {
        if (data.errors) {
          setErrors(data.errors)
        } else {
          setServerErrors(
            data.message ??
              "We could not create your administrator account. Please check your information and try again.",
          )
        }
        return
      }

      if (res.status === 202) {
        setServerNotice(
          data.message ??
            "Your administrator access request has been received and is under review.",
        )
        return
      }

      if (data.user === undefined) {
        setServerErrors(
          data.message ??
            "We could not complete your administrator account setup. Please try again.",
        )
        return
      }

      try {
        setUser(validateUserCredentials(data.user))
      } catch {
        setServerErrors(
          "We could not confirm your account details. Please try again.",
        )
        return
      }

      navigate(redirectTarget, { replace: true })
    } catch {
      setServerErrors(
        "We could not complete your request. Please try again shortly.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="lux-auth mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-6xl items-center px-4 py-12 sm:px-6 lg:px-8">
      <section className="w-full overflow-hidden rounded-3xl border border-border-strong bg-surface shadow-2xl">
        <div className="grid gap-0 lg:grid-cols-[1fr_0.95fr]">
          <div className="relative isolate overflow-hidden bg-linear-to-br from-surface-elevated via-surface to-background p-8 text-text-primary lg:p-12">
            <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full border border-champagne/20" />
            <div className="absolute -bottom-24 -left-20 h-64 w-64 rounded-full border border-champagne/15" />
            <div className="absolute -right-10 top-1/3 h-40 w-40 rounded-full bg-champagne/10 blur-3xl" />
            <div className="relative">
              <span className="inline-flex rounded-full border border-champagne/30 bg-background/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-champagne backdrop-blur-md">
                Fixture administration
              </span>
              <h1 className="mt-6 max-w-md font-display text-4xl font-semibold leading-tight tracking-normal text-beige sm:text-5xl">
                Request fixture administration access.
              </h1>
              <p className="mt-5 max-w-sm text-base leading-relaxed text-muted">
                Manage the fixture schedule and venue details.
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-center border-t border-border bg-background/55 p-6 sm:p-8 lg:border-l lg:border-t-0 lg:p-12">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
                  Administrator account
                </p>
                <h2 className="mt-2 font-display text-2xl font-semibold tracking-normal text-beige">
                  Create your administrator account
                </h2>
              </div>
              <NavLink
                to="/signup"
                state={location.state}
                className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-muted transition-colors hover:text-champagne"
              >
                ← Account selection
              </NavLink>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted">
              Share a few details to request administrator access.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="signup-name"
                  className="mb-1.5 block text-xs font-medium text-text-secondary"
                >
                  Name <span className="text-champagne">*</span>
                </label>
                <input
                  id="signup-name"
                  type="text"
                  placeholder="e.g. Alex.Johnson"
                  required
                  maxLength={64}
                  pattern="[A-Za-z0-9.]+"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    setErrors((current) => {
                      const next = { ...current }
                      delete next.username
                      return next
                    })
                  }}
                  autoComplete="name"
                  aria-invalid={nameError.length > 0}
                  aria-describedby={nameError ? "signup-name-error" : undefined}
                  className="luxury-input"
                />
                {nameError && (
                  <p
                    id="signup-name-error"
                    className="mt-1.5 text-sm text-error"
                    role="alert"
                  >
                    {nameError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="mb-1.5 block text-xs font-medium text-text-secondary"
                >
                  Email address <span className="text-champagne">*</span>
                </label>
                <input
                  id="signup-email"
                  type="email"
                  placeholder="name@example.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className="luxury-input"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="mb-1.5 block text-xs font-medium text-text-secondary"
                >
                  Password <span className="text-champagne">*</span>
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    className="luxury-input pr-20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute inset-y-0 right-3 my-auto h-fit rounded px-2 py-1 text-xs font-semibold text-champagne hover:text-beige"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="luxury-button luxury-button-primary w-full"
              >
                {submitting ? "Creating your account..." : "Create account"}
              </button>
            </form>

            {Object.entries(errors)
              .filter(([field]) => field !== "username")
              .flatMap(([, fieldErrors]) => fieldErrors)
              .map((error) => (
                <div
                  key={error}
                  role="alert"
                  className="mt-4 rounded-xl border border-border-strong bg-surface-elevated px-4 py-3 text-sm leading-relaxed text-beige"
                >
                  {error}
                </div>
              ))}

            {serverNotice && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-champagne/35 bg-background/60 px-4 py-3 text-sm leading-relaxed text-beige"
              >
                {serverNotice}
              </div>
            )}

            {serverErrors && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-border-strong bg-surface-elevated px-4 py-3 text-sm leading-relaxed text-beige"
              >
                {serverErrors}
              </div>
            )}

            <div className="mt-6 text-center text-sm text-muted">
              Already have an account?{" "}
              <NavLink
                to="/login/admin_login"
                state={location.state}
                className="font-semibold text-champagne hover:text-beige hover:underline"
              >
                Sign in
              </NavLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
