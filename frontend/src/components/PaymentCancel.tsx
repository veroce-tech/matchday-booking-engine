import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { apiUrl } from "../utils/api"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export default function PaymentCancel() {
  const [searchParams] = useSearchParams()
  const bookingId = searchParams.get("bookingId") ?? ""
  const tracker = searchParams.get("tracker") ?? ""
  const [alreadyConfirmed, setAlreadyConfirmed] = useState(false)
  const [statusMessage, setStatusMessage] = useState(
    "Return to the match schedule to select your seats again.",
  )

  useEffect(() => {
    if (!bookingId && !tracker) return

    const controller = new AbortController()
    const releasePending = async () => {
      try {
        const response = await fetch(apiUrl("/api/auth/payment/cancel"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
          body: JSON.stringify({
            ...(bookingId ? { bookingId } : {}),
            ...(tracker ? { tracker } : {}),
          }),
        })
        const data: unknown = await response.json().catch(() => null)
        if (!isRecord(data)) return
        const reservationStatus =
          isRecord(data.reservation) &&
          typeof data.reservation.status === "string"
            ? data.reservation.status
            : ""
        if (reservationStatus === "confirmed") {
          setAlreadyConfirmed(true)
        }
        if (typeof data.message === "string") {
          setStatusMessage(data.message)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Pending checkout release failed:", error)
        }
      }
    }

    void releasePending()
    return () => controller.abort()
  }, [bookingId, tracker])

  return (
    <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
      <section className="luxury-card p-8 text-center sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
          {alreadyConfirmed
            ? "Safepay Sandbox · Reservation confirmed"
            : "Safepay Sandbox · Checkout cancelled"}
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-beige">
          {alreadyConfirmed
            ? "Your reservation is already confirmed"
            : "Your reservation was not completed"}
        </h1>
        <p className="mt-3 text-sm text-text-muted">{statusMessage}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {alreadyConfirmed && bookingId ? (
            <Link
              to={`/history/${encodeURIComponent(bookingId)}`}
              className="luxury-button luxury-button-primary"
            >
              View reservation
            </Link>
          ) : (
            <Link to="/fixtures" className="luxury-button luxury-button-primary">
              Explore matches
            </Link>
          )}
          <Link
            to="/booking/form"
            className="luxury-button luxury-button-secondary"
          >
            Return to booking
          </Link>
        </div>
      </section>
    </div>
  )
}
