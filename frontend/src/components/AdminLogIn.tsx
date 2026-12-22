import { useState, type SubmitEvent } from "react"
import { NavLink, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import validateUserCredentials from "../context/validateUserCredentials"
import { apiUrl } from "../utils/api"
import { getRedirectTarget, parseAuthResponse } from "../utils/authResponse"

export default function AdminLogIn() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [serverError, setServerError] = useState("")
  const [serverNotice, setServerNotice] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const { setUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTarget = getRedirectTarget(location.state)

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrors({})
    setServerError("")
    setServerNotice("")
    setSubmitting(true)
    const role = "admin"

    try {
      const res = await fetch(apiUrl("/api/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password, role }),
      })

      const data = parseAuthResponse(await res.json())

      if (!res.ok) {
        if (data.errors) {
          setErrors(data.errors)
        } else {
          setServerError(
            data.message ??
              "We could not verify those sign-in details. Please check your information and try again.",
          )
        }
        return
      }

      if (res.status === 202) {
        setServerNotice(
          data.message ??
            "Your administrator access request is under review.",
        )
        return
      }

      if (data.user === undefined) {
        setServerError(
          data.message ??
            "We could not confirm your sign-in details. Please try again.",
        )
        return
      }

      try {
        setUser(validateUserCredentials(data.user))
      } catch {
        setServerError(
          "We could not confirm your account details. Please try again.",
        )
        return
      }

      navigate(redirectTarget, { replace: true })
    } catch {
      setServerError(
        "We could not complete your sign-in. Please try again shortly.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="lux-auth mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-6xl items-center px-4 py-12 sm:px-6 lg:px-8">
      <section className="grid w-full overflow-hidden rounded-3xl border border-border-strong bg-surface shadow-2xl lg:grid-cols-[0.9fr_1.1fr]">
        <div className="relative isolate overflow-hidden bg-linear-to-br from-surface-elevated via-surface to-background p-8 text-text-primary lg:p-12">
          <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full border border-champagne/20" />
          <div className="absolute -bottom-24 -left-20 h-64 w-64 rounded-full border border-champagne/15" />
          <div className="absolute -right-10 top-1/3 h-40 w-40 rounded-full bg-champagne/10 blur-3xl" />
          <div className="relative">
            <span className="inline-flex rounded-full border border-champagne/30 bg-background/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-champagne backdrop-blur-md">
              Fixture administration
            </span>
            <h1 className="mt-6 max-w-md font-display text-4xl font-semibold leading-tight tracking-normal text-beige sm:text-5xl">
              Access fixture administration.
            </h1>
            <p className="mt-5 max-w-sm text-base leading-relaxed text-muted">
              Sign in to manage fixtures and venue details.
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-center bg-background/55 p-6 sm:p-8 lg:p-12">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
                Administrator access
              </p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-normal text-beige">
                Sign in to your account
              </h2>
            </div>
            <NavLink
              to="/login"
              state={location.state}
              className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-muted transition-colors hover:text-champagne"
            >
              ← Account selection
            </NavLink>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted">
            Sign in with the email address associated with your administrator
            account.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div>
              <label
                className="mb-2 block text-sm font-medium text-text-secondary"
                htmlFor="admin-login-email"
              >
                Email address
              </label>
              <input
                id="admin-login-email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="luxury-input"
              />
            </div>

            <div>
              <label
                className="mb-2 block text-sm font-medium text-text-secondary"
                htmlFor="admin-login-password"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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

            <div className="-mt-2 text-right">
              <NavLink
                to="/forgot-password"
                className="text-sm font-medium text-champagne hover:text-beige hover:underline"
              >
                Forgot your password?
              </NavLink>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="luxury-button luxury-button-primary w-full"
            >
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>

          {Object.values(errors)
            .flat()
            .map((error) => (
              <div
                key={error}
                role="alert"
                className="mt-5 rounded-xl border border-border-strong bg-surface-elevated px-4 py-3 text-sm leading-relaxed text-beige"
              >
                {error}
              </div>
            ))}

          {serverNotice && (
            <div
              role="status"
              className="mt-5 rounded-xl border border-champagne/35 bg-background/60 px-4 py-3 text-sm leading-relaxed text-beige"
            >
              {serverNotice}
            </div>
          )}

          {serverError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-border-strong bg-surface-elevated px-4 py-3 text-sm leading-relaxed text-beige"
            >
              {serverError}
            </div>
          )}

          <div className="mt-6 text-center text-sm text-muted">
            <p className="flex items-center justify-center gap-1.5">
              <span>Need administrator access?</span>
              <NavLink
                to="/signup/admin_signup"
                state={location.state}
                className="font-semibold text-champagne hover:text-beige hover:underline"
              >
                Create an account
              </NavLink>
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
