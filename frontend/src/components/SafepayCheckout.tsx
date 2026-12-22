import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
} from "../utils/fixtureTiming"
import { apiUrl } from "../utils/api"
import { ShieldCheckIcon } from "./ui/Icons"

interface CheckoutReservation {
  _id: string
  category: string
  seats: string[]
  unitPriceCents: number
  totalCents: number
  status: "pending" | "confirmed" | "cancelled" | "failed"
  paymentStatus: string
  paymentCurrency: string
  safepayTracker: string | null
  fixture: {
    competition: string
    home: string
    away: string
    date: string
    time: string
    venue: string
  } | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  })

const formatCategory = (category: string) =>
  category
    .split("-")
    .map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`)
    .join(" ")

export default function SafepayCheckout() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const bookingId = searchParams.get("bookingId") ?? ""
  const tracker = searchParams.get("tracker") ?? ""

  const [reservation, setReservation] = useState<CheckoutReservation | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [processingAction, setProcessingAction] = useState<
    "succeed" | "fail" | "cancel" | null
  >(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!bookingId || !tracker) {
      return
    }

    const controller = new AbortController()
    const loadSession = async () => {
      try {
        const query = new URLSearchParams({ bookingId, tracker })
        const response = await fetch(
          apiUrl(`/api/auth/payment/verify?${query.toString()}`),
          { credentials: "include", signal: controller.signal },
        )
        const data: unknown = await response.json()
        if (!response.ok || !isRecord(data) || !isRecord(data.reservation)) {
          setError(
            isRecord(data) && typeof data.message === "string"
              ? data.message
              : "We could not load your Safepay checkout session.",
          )
          return
        }
        setReservation(data.reservation as unknown as CheckoutReservation)
      } catch (requestError) {
        if (!controller.signal.aborted) {
          console.error("Checkout session retrieval failed:", requestError)
          setError(
            "We could not load your checkout session. Please try again.",
          )
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadSession()
    return () => controller.abort()
  }, [bookingId, tracker])

  const submitSandboxAction = async (action: "succeed" | "fail" | "cancel") => {
    if (!bookingId || !tracker) return
    setProcessingAction(action)
    setError("")

    try {
      const response = await fetch(
        apiUrl("/api/auth/payment/sandbox-complete"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ bookingId, tracker, action }),
        },
      )
      const data: unknown = await response.json()
      if (!response.ok || !isRecord(data)) {
        setError(
          isRecord(data) && typeof data.message === "string"
            ? data.message
            : "Could not complete Safepay sandbox action.",
        )
        return
      }

      const redirectUrl =
        typeof data.redirectUrl === "string" && data.redirectUrl.startsWith("/")
          ? data.redirectUrl
          : `/payment/success?bookingId=${encodeURIComponent(bookingId)}&tracker=${encodeURIComponent(tracker)}`
      navigate(redirectUrl, { replace: true })
    } catch (requestError) {
      console.error("Sandbox checkout submission failed:", requestError)
      setError(
        "We could not reach Safepay sandbox checkout. Please try again.",
      )
    } finally {
      setProcessingAction(null)
    }
  }

  if (!bookingId || !tracker) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16 sm:px-8">
        <section className="luxury-card p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Safepay Sandbox
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold text-beige">
            Checkout session unavailable
          </h1>
          <p className="mt-3 text-sm text-text-muted">
            Missing reservation or tracker token. Start a reservation from the
            fixtures schedule.
          </p>
          <Link
            to="/fixtures"
            className="luxury-button luxury-button-primary mt-7"
          >
            Browse fixtures
          </Link>
        </section>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8 lg:py-16">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-champagne/40 bg-champagne/10 px-3.5 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-champagne">
          <ShieldCheckIcon className="h-3.5 w-3.5" />
          Safepay Sandbox · Test Environment
        </span>
        <span className="font-mono text-xs text-text-muted">
          Tracker: {tracker}
        </span>
      </div>

      {loading ? (
        <div
          className="luxury-card flex items-center gap-3 p-7 text-sm text-text-muted"
          role="status"
        >
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
          Preparing Safepay Sandbox checkout...
        </div>
      ) : error && !reservation ? (
        <div className="luxury-card p-8" role="alert">
          <p className="text-sm text-error">{error}</p>
          <Link
            to="/fixtures"
            className="luxury-button luxury-button-secondary mt-6"
          >
            Return to fixtures
          </Link>
        </div>
      ) : reservation ? (
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="luxury-card overflow-hidden">
            <div className="h-1 bg-linear-to-r from-champagne via-champagne/40 to-transparent" />
            <div className="p-6 sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
                Hosted checkout authorization
              </p>
              <h1 className="mt-3 font-display text-3xl font-semibold text-beige">
                Complete test payment
              </h1>
              <p className="mt-3 text-sm leading-6 text-text-muted">
                Authorize this reservation using the Safepay Sandbox test rail
                in USD. Zero real-money charges occur in sandbox mode.
              </p>

              <div className="mt-6 rounded-2xl border border-border-subtle bg-background/65 p-5">
                <div className="flex items-center justify-between text-xs uppercase tracking-[0.14em] text-text-muted">
                  <span>Sandbox test card</span>
                  <span className="text-champagne">USD · Test mode</span>
                </div>
                <p className="mt-3 font-mono text-base tracking-wider text-beige">
                  4242 •••• •••• 4242
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Signed with Safepay HMAC-SHA512 webhook verification
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-error/40 bg-surface-elevated px-4 py-3 text-sm text-error"
                >
                  {error}
                </div>
              )}

              {reservation.status !== "pending" ? (
                <div className="mt-6 space-y-4">
                  <p className="text-sm text-champagne">
                    This checkout session is already {reservation.status}.
                  </p>
                  <Link
                    to={`/history/${encodeURIComponent(reservation._id)}`}
                    className="luxury-button luxury-button-primary"
                  >
                    View reservation details
                  </Link>
                </div>
              ) : (
                <div className="mt-7 space-y-3">
                  <button
                    type="button"
                    disabled={processingAction !== null}
                    onClick={() => void submitSandboxAction("succeed")}
                    className="luxury-button luxury-button-primary w-full"
                  >
                    {processingAction === "succeed"
                      ? "Authorizing Safepay payment..."
                      : `Authorize & Pay ${formatPrice(reservation.totalCents)} USD`}
                  </button>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={processingAction !== null}
                      onClick={() => void submitSandboxAction("fail")}
                      className="luxury-button luxury-button-secondary w-full text-xs"
                    >
                      {processingAction === "fail"
                        ? "Processing..."
                        : "Simulate decline"}
                    </button>
                    <button
                      type="button"
                      disabled={processingAction !== null}
                      onClick={() => void submitSandboxAction("cancel")}
                      className="luxury-button luxury-button-secondary w-full text-xs"
                    >
                      {processingAction === "cancel"
                        ? "Cancelling..."
                        : "Cancel & release seats"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <aside className="luxury-card h-fit p-6 sm:p-7">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
              Order summary
            </p>
            <h2 className="mt-3 font-display text-2xl font-semibold text-beige">
              {reservation.fixture
                ? `${reservation.fixture.home} vs ${reservation.fixture.away}`
                : "Matchday reservation"}
            </h2>
            {reservation.fixture && (
              <p className="mt-2 text-xs leading-5 text-text-muted">
                {reservation.fixture.competition} ·{" "}
                {formatFixtureKickoffDate(
                  reservation.fixture.date,
                  reservation.fixture.time,
                )}{" "}
                ·{" "}
                {formatFixtureKickoffTime(
                  reservation.fixture.date,
                  reservation.fixture.time,
                )}{" "}
                · {reservation.fixture.venue}
              </p>
            )}

            <dl className="mt-6 space-y-3 border-t border-border-subtle pt-5 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Tier</dt>
                <dd className="font-medium text-beige">
                  {formatCategory(reservation.category)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Seats</dt>
                <dd className="font-medium tabular-nums text-beige">
                  {reservation.seats.join(", ")}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Unit price</dt>
                <dd className="tabular-nums text-beige">
                  {formatPrice(reservation.unitPriceCents)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-border pt-4 text-base font-semibold">
                <dt className="text-beige">Total (USD)</dt>
                <dd className="tabular-nums text-champagne">
                  {formatPrice(reservation.totalCents)}
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      ) : null}
    </div>
  )
}
