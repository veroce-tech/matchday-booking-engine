import { useEffect, useRef, useState, type SubmitEvent } from "react"
import { io, type Socket } from "socket.io-client"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useAuth, type Fixture } from "../context/AuthContext"
import useCurrentTime from "../hooks/useCurrentTime"
import {
  apiUrl,
  getSocketUrl,
  isLiveSocketsEnabled,
} from "../utils/api"
import {
  formatFixtureKickoffDate,
  formatFixtureKickoffTime,
  getDefaultBookableFixtureKey,
  getFixtureTimingMessage,
  getFixtureTimingStatus,
} from "../utils/fixtureTiming"
import { CalendarIcon, MapPinIcon } from "./ui/Icons"
import SeatingPlan from "./ui/SeatingPlan"

interface SeatSocketServerEvents {
  "seat:locked": (payload: { seatId: string; lockedBy: string }) => void
  "seat:unlocked": (payload: { seatId: string }) => void
  "seat:booked": (payload: { seatIds: string[] }) => void
  "seat:released": (payload: { seatIds: string[] }) => void
}

interface SeatSocketClientEvents {
  "join:match": (
    payload: { matchId: string },
    acknowledge: (result: {
      ok: boolean
      lockedSeats?: Array<{ seatId: string; lockedBy: string }>
      message?: string
    }) => void,
  ) => void
  "seat:lock": (
    payload: { matchId: string; seatId: string },
    acknowledge: (result: { ok: boolean; message?: string }) => void,
  ) => void
  "seat:unlock": (payload: { matchId: string; seatId: string }) => void
}

type SeatSocket = Socket<SeatSocketServerEvents, SeatSocketClientEvents>

const categories = [
  {
    id: "pitch-side",
    label: "Pitch-side",
    detail: "Front-row proximity along the touchline.",
    priceCents: 10,
  },
  {
    id: "lower-tier",
    label: "Lower tier",
    detail: "Balanced tactical view across the pitch.",
    priceCents: 8,
  },
  {
    id: "upper-tier",
    label: "Upper tier",
    detail: "Elevated panoramic perspective of the match.",
    priceCents: 5,
  },
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const parseOccupiedSeats = (value: unknown): string[] | null => {
  if (!isRecord(value) || !Array.isArray(value.occupiedSeats)) return null

  return value.occupiedSeats.every(
    (seat) => typeof seat === "string" && /^[A-E][1-8]$/.test(seat),
  )
    ? value.occupiedSeats
    : null
}

const getApiErrorMessage = (value: unknown, fallback: string): string => {
  if (!isRecord(value)) return fallback
  if (typeof value.message === "string" && value.message.trim()) {
    return value.message
  }
  if (isRecord(value.errors)) {
    const fieldMessages = Object.values(value.errors)
      .filter(
        (messages): messages is string[] =>
          Array.isArray(messages) &&
          messages.every((entry) => typeof entry === "string"),
      )
      .flat()
    if (fieldMessages.length > 0) return fieldMessages.join(" ")
  }
  return fallback
}

const createIdempotencyKey = (): string => {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const formatPrice = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  })

const getFixtureKey = (fixture: Fixture, index: number) =>
  fixture._id ?? `${fixture.home}-${fixture.away}-${fixture.date}-${index}`

const getFixtureLabel = (fixture: Fixture) =>
  `${fixture.home} vs ${fixture.away} · ${fixture.competition}`

export default function BookingForm() {
  const { fixtures, loadingFixtures, user } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const now = useCurrentTime()

  const fixtureOptions = (fixtures ?? []).map((fixture, index) => ({
    key: getFixtureKey(fixture, index),
    label: getFixtureLabel(fixture),
    fixture,
  }))

  const rawFixtureParam = searchParams.get("fixture") ?? ""
  const activeFixtureKey = fixtureOptions.some(
    (option) => option.key === rawFixtureParam,
  )
    ? rawFixtureParam
    : getDefaultBookableFixtureKey(fixtureOptions, now)

  const selectedFixtureOption = fixtureOptions.find(
    (option) => option.key === activeFixtureKey,
  )
  const selectedFixtureId = selectedFixtureOption?.fixture._id
  const fixtureTimingStatus = selectedFixtureOption
    ? getFixtureTimingStatus(selectedFixtureOption.fixture, now)
    : "unavailable"
  const canBookSelectedFixture = fixtureTimingStatus === "available"

  const [category, setCategory] = useState<(typeof categories)[number]["id"]>(
    categories[0].id,
  )
  const [seatSelection, setSeatSelection] = useState<{
    fixtureKey: string
    seats: string[]
  }>({ fixtureKey: activeFixtureKey, seats: [] })
  const selectedSeats =
    seatSelection.fixtureKey === activeFixtureKey ? seatSelection.seats : []

  const [reviewState, setReviewState] = useState<{
    fixtureKey: string
    message: string
  } | null>(null)
  const reviewMessage =
    reviewState?.fixtureKey === activeFixtureKey ? reviewState.message : ""
  const setReviewMessage = (message: string) =>
    setReviewState(message ? { fixtureKey: activeFixtureKey, message } : null)

  const [seatAvailability, setSeatAvailability] = useState<{
    fixtureId: string
    fixtureKey: string
    occupiedSeats: string[]
  } | null>(null)
  const [seatLockState, setSeatLockState] = useState<{
    fixtureId: string
    owners: Record<string, string>
  }>({ fixtureId: "", owners: {} })
  const [pendingSeatState, setPendingSeatState] = useState<{
    fixtureId: string
    seats: string[]
  }>({ fixtureId: "", seats: [] })
  const [socketState, setSocketState] = useState<{
    fixtureId: string
    canBook: boolean
    mode: "syncing" | "connected" | "fallback"
  }>({ fixtureId: "", canBook: false, mode: "syncing" })
  const [seatErrorState, setSeatErrorState] = useState<{
    fixtureKey: string
    message: string
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const socketRef = useRef<SeatSocket | null>(null)
  const selectedSeatsRef = useRef(selectedSeats)
  const bookedDuringSnapshotRef = useRef<Set<string>>(new Set())
  const idempotencyRequest = useRef<{
    fingerprint: string
    key: string
  } | null>(null)

  const seatError =
    seatErrorState?.fixtureKey === activeFixtureKey
      ? seatErrorState.message
      : ""
  const setSeatError = (message: string) =>
    setSeatErrorState(
      message ? { fixtureKey: activeFixtureKey, message } : null,
    )

  const socketConnected =
    socketState.fixtureId === selectedFixtureId &&
    socketState.canBook === canBookSelectedFixture &&
    socketState.mode === "connected"
  const socketFallback =
    !isLiveSocketsEnabled() ||
    (socketState.fixtureId === selectedFixtureId &&
      socketState.canBook === canBookSelectedFixture &&
      socketState.mode === "fallback")

  const availabilityIsCurrent =
    !!selectedFixtureId &&
    seatAvailability?.fixtureId === selectedFixtureId &&
    seatAvailability.fixtureKey === activeFixtureKey

  const occupiedSeats = availabilityIsCurrent
    ? seatAvailability.occupiedSeats
    : []
  const seatLockOwners =
    seatLockState.fixtureId === selectedFixtureId ? seatLockState.owners : {}
  const pendingSeats =
    pendingSeatState.fixtureId === selectedFixtureId
      ? pendingSeatState.seats
      : []
  const lockedSeats = Object.entries(seatLockOwners)
    .filter(([, lockedBy]) => lockedBy !== user?._id)
    .map(([seatId]) => seatId)

  const quantity = canBookSelectedFixture ? selectedSeats.length : 0
  const selectedCategory =
    categories.find((item) => item.id === category) ?? categories[0]
  const ticketPriceCents = selectedCategory.priceCents
  const totalCents = ticketPriceCents * quantity

  useEffect(() => {
    selectedSeatsRef.current =
      seatSelection.fixtureKey === activeFixtureKey ? seatSelection.seats : []
  }, [seatSelection, activeFixtureKey])

  const refreshOccupiedSeats = async (
    fixtureId: string,
    fixtureKey: string,
  ) => {
    try {
      const response = await fetch(
        apiUrl(`/api/auth/fixture/${encodeURIComponent(fixtureId)}/seats`),
        { credentials: "include" },
      )
      const data: unknown = await response.json()
      const occupied = parseOccupiedSeats(data)
      if (!response.ok || occupied === null) {
        setSeatErrorState({
          fixtureKey,
          message: "We could not load seat availability.",
        })
        return
      }

      setSeatErrorState((current) =>
        current?.fixtureKey === fixtureKey ? null : current,
      )
      setSeatAvailability({
        fixtureId,
        fixtureKey,
        occupiedSeats: Array.from(
          new Set([...occupied, ...bookedDuringSnapshotRef.current]),
        ),
      })
    } catch (error) {
      console.error("Seat availability request failed:", error)
      setSeatErrorState({
        fixtureKey,
        message: "We could not refresh seat availability.",
      })
    }
  }

  useEffect(() => {
    const fixtureId = selectedFixtureId
    const fixtureKey = activeFixtureKey
    if (!fixtureId || !canBookSelectedFixture) return

    const controller = new AbortController()
    bookedDuringSnapshotRef.current = new Set()

    const loadOccupiedSeats = async () => {
      try {
        const response = await fetch(
          apiUrl(`/api/auth/fixture/${encodeURIComponent(fixtureId)}/seats`),
          { credentials: "include", signal: controller.signal },
        )
        const data: unknown = await response.json()
        const occupied = parseOccupiedSeats(data)
        if (!response.ok || occupied === null) {
          setSeatErrorState({
            fixtureKey,
            message: "We could not load seat availability.",
          })
          return
        }

        setSeatErrorState((current) =>
          current?.fixtureKey === fixtureKey ? null : current,
        )
        setSeatAvailability({
          fixtureId,
          fixtureKey,
          occupiedSeats: Array.from(
            new Set([...occupied, ...bookedDuringSnapshotRef.current]),
          ),
        })
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Seat availability request failed:", error)
          setSeatErrorState({
            fixtureKey,
            message: "We could not refresh seat availability.",
          })
        }
      }
    }

    // Fetch occupied seats immediately so selection never stalls on socket handshake.
    void loadOccupiedSeats()

    if (!isLiveSocketsEnabled()) {
      return () => {
        controller.abort()
      }
    }

    const socketUrl = getSocketUrl()
    const socketOptions = {
      withCredentials: true,
      reconnectionAttempts: 2,
    }
    const socket: SeatSocket = socketUrl
      ? io(socketUrl, socketOptions)
      : io(socketOptions)
    socketRef.current = socket

    const lockSelectedSeat = (seatId: string) => {
      socket.emit("seat:lock", { matchId: fixtureId, seatId }, (result) => {
        if (result.ok) return
        setSeatSelection((current) => ({
          ...current,
          seats:
            current.fixtureKey === fixtureKey
              ? current.seats.filter((selectedSeat) => selectedSeat !== seatId)
              : current.seats,
        }))
        setReviewState({
          fixtureKey,
          message:
            result.message ??
            "A selected seat is no longer available. Please choose another.",
        })
      })
    }

    socket.on("connect", () => {
      socket.emit("join:match", { matchId: fixtureId }, (result) => {
        if (!result.ok) {
          setSocketState({ fixtureId, canBook: true, mode: "fallback" })
          return
        }

        setSocketState({ fixtureId, canBook: true, mode: "connected" })
        const owners = Object.fromEntries(
          (result.lockedSeats ?? [])
            .filter(
              ({ seatId, lockedBy }) =>
                /^[A-E][1-8]$/.test(seatId) &&
                typeof lockedBy === "string" &&
                lockedBy.length > 0,
            )
            .map(({ seatId, lockedBy }) => [seatId, lockedBy]),
        )
        setSeatLockState({ fixtureId, owners })
        void loadOccupiedSeats()
        for (const seatId of selectedSeatsRef.current) {
          lockSelectedSeat(seatId)
        }
      })
    })

    socket.on("disconnect", () => {
      setSocketState({ fixtureId, canBook: true, mode: "syncing" })
    })

    socket.on("connect_error", () => {
      setSocketState({ fixtureId, canBook: true, mode: "fallback" })
    })

    socket.io.on("reconnect_failed", () => {
      setSocketState({ fixtureId, canBook: true, mode: "fallback" })
    })

    socket.on("seat:locked", ({ seatId, lockedBy }) => {
      setSeatLockState((current) => ({
        fixtureId,
        owners: {
          ...(current.fixtureId === fixtureId ? current.owners : {}),
          [seatId]: lockedBy,
        },
      }))
    })

    socket.on("seat:unlocked", ({ seatId }) => {
      setSeatLockState((current) => {
        if (current.fixtureId !== fixtureId) return current
        const next = { ...current.owners }
        delete next[seatId]
        return { fixtureId, owners: next }
      })
    })

    socket.on("seat:booked", ({ seatIds }) => {
      for (const seatId of seatIds) {
        bookedDuringSnapshotRef.current.add(seatId)
      }
      setSeatAvailability((current) =>
        current?.fixtureId === fixtureId
          ? {
              ...current,
              occupiedSeats: Array.from(
                new Set([...current.occupiedSeats, ...seatIds]),
              ),
            }
          : current,
      )
      setSeatLockState((current) => {
        const next =
          current.fixtureId === fixtureId ? { ...current.owners } : {}
        for (const seatId of seatIds) delete next[seatId]
        return { fixtureId, owners: next }
      })
      setSeatSelection((current) => ({
        ...current,
        seats:
          current.fixtureKey === fixtureKey
            ? current.seats.filter((seatId) => !seatIds.includes(seatId))
            : current.seats,
      }))
    })

    socket.on("seat:released", ({ seatIds }) => {
      for (const seatId of seatIds) {
        bookedDuringSnapshotRef.current.delete(seatId)
      }
      setSeatAvailability((current) =>
        current?.fixtureId === fixtureId
          ? {
              ...current,
              occupiedSeats: current.occupiedSeats.filter(
                (seatId) => !seatIds.includes(seatId),
              ),
            }
          : current,
      )
    })

    const renewalTimer = window.setInterval(() => {
      if (!socket.connected) return
      for (const seatId of selectedSeatsRef.current) {
        lockSelectedSeat(seatId)
      }
    }, 60_000)

    return () => {
      controller.abort()
      window.clearInterval(renewalTimer)
      socket.disconnect()
      if (socketRef.current === socket) socketRef.current = null
    }
  }, [canBookSelectedFixture, selectedFixtureId, activeFixtureKey])

  const clearSelection = () => {
    const socket = socketRef.current
    if (socket?.connected && selectedFixtureId) {
      for (const seatId of selectedSeats) {
        socket.emit("seat:unlock", { matchId: selectedFixtureId, seatId })
      }
    }
    setSeatSelection({ fixtureKey: activeFixtureKey, seats: [] })
    setReviewMessage("")
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setReviewMessage("")
    setSeatError("")

    if (!selectedFixtureOption || !selectedFixtureId) {
      setReviewMessage("Please select a match to continue.")
      return
    }
    if (!canBookSelectedFixture) {
      setReviewMessage(getFixtureTimingMessage(fixtureTimingStatus))
      return
    }
    if (quantity === 0) {
      setReviewMessage(
        "Select at least one available seat to continue with your reservation.",
      )
      return
    }
    if (!availabilityIsCurrent) {
      setSeatError("Please wait while we confirm seat availability.")
      return
    }
    if (
      selectedSeats.some(
        (seatId) =>
          seatLockOwners[seatId] !== undefined &&
          seatLockOwners[seatId] !== user?._id,
      )
    ) {
      setReviewMessage(
        "One or more selected seats are held by another guest. Please choose different seats.",
      )
      return
    }

    setSubmitting(true)
    try {
      const requestBody = {
        fixtureId: selectedFixtureId,
        category,
        seats: selectedSeats,
      }
      const fingerprint = JSON.stringify([
        requestBody.fixtureId,
        requestBody.category,
        [...requestBody.seats].sort(),
      ])
      if (idempotencyRequest.current?.fingerprint !== fingerprint) {
        idempotencyRequest.current = {
          fingerprint,
          key: createIdempotencyKey(),
        }
      }

      const response = await fetch(apiUrl("/api/auth/booking"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyRequest.current.key,
        },
        credentials: "include",
        body: JSON.stringify(requestBody),
      })
      const data: unknown = await response.json()
      if (!response.ok) {
        if (response.status === 409) {
          void refreshOccupiedSeats(selectedFixtureId, activeFixtureKey)
        }
        setReviewMessage(
          getApiErrorMessage(
            data,
            "We could not complete your reservation. Please try again shortly.",
          ),
        )
        return
      }

      const checkoutUrl =
        isRecord(data) && typeof data.checkoutUrl === "string"
          ? data.checkoutUrl
          : null

      if (checkoutUrl) {
        if (
          checkoutUrl.startsWith("https://") ||
          checkoutUrl.startsWith("http://")
        ) {
          window.location.assign(checkoutUrl)
          return
        }
        if (checkoutUrl.startsWith("/")) {
          navigate(checkoutUrl, {
            state: { booking: data, fixture: selectedFixtureOption.fixture },
          })
          return
        }
      }

      navigate("/payment/success", {
        state: { booking: data, fixture: selectedFixtureOption.fixture },
      })
    } catch (error) {
      console.error("Booking request failed:", error)
      setReviewMessage(
        "We could not complete your reservation. Please check your connection and try again.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const toggleSeat = (seat: string) => {
    if (!selectedFixtureId || !availabilityIsCurrent) {
      setSeatError("Please wait while we confirm seat availability.")
      return
    }

    if (selectedSeats.includes(seat)) {
      setSeatSelection((current) => ({
        fixtureKey: activeFixtureKey,
        seats: current.seats.filter((selectedSeat) => selectedSeat !== seat),
      }))
      const socket = socketRef.current
      if (socket?.connected) {
        socket.emit("seat:unlock", {
          matchId: selectedFixtureId,
          seatId: seat,
        })
      }
      setReviewMessage("")
      return
    }

    const socket = socketRef.current
    if (!socket?.connected) {
      setSeatSelection((current) => {
        const currentSeats =
          current.fixtureKey === activeFixtureKey ? current.seats : []
        if (currentSeats.includes(seat) || currentSeats.length >= 6) {
          return { fixtureKey: activeFixtureKey, seats: currentSeats }
        }
        return {
          fixtureKey: activeFixtureKey,
          seats: [...currentSeats, seat],
        }
      })
      setReviewMessage("")
      return
    }

    setPendingSeatState((current) => ({
      fixtureId: selectedFixtureId,
      seats: [
        ...(current.fixtureId === selectedFixtureId ? current.seats : []),
        seat,
      ],
    }))
    socket.emit(
      "seat:lock",
      { matchId: selectedFixtureId, seatId: seat },
      (result) => {
        setPendingSeatState((current) => ({
          fixtureId: selectedFixtureId,
          seats:
            current.fixtureId === selectedFixtureId
              ? current.seats.filter((id) => id !== seat)
              : [],
        }))
        if (!result.ok) {
          setReviewMessage(
            result.message ??
              "We could not hold this seat. Please choose another.",
          )
          return
        }

        setSeatSelection((current) => {
          const currentSeats =
            current.fixtureKey === activeFixtureKey ? current.seats : []
          if (currentSeats.includes(seat) || currentSeats.length >= 6) {
            return { fixtureKey: activeFixtureKey, seats: currentSeats }
          }
          return {
            fixtureKey: activeFixtureKey,
            seats: [...currentSeats, seat],
          }
        })
      },
    )
    setReviewMessage("")
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border-subtle pb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
            Matchday concierge · Seat reservation
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold text-beige sm:text-5xl">
            Choose your view of the game.
          </h1>
          <p className="mt-4 text-sm leading-7 text-text-muted sm:text-base">
            Select a fixture, seating tier, and up to six seats to review your
            full reservation summary before confirming.
          </p>
        </div>

        {canBookSelectedFixture && selectedFixtureId && (
          <div className="inline-flex items-center gap-2.5 rounded-full border border-border bg-surface/80 px-4 py-2 text-xs text-text-secondary">
            <span
              className={`h-2 w-2 rounded-full ${
                socketConnected
                  ? "bg-success shadow-[0_0_10px_var(--color-success)]"
                  : socketFallback
                    ? "bg-champagne"
                    : "animate-pulse bg-champagne"
              }`}
            />
            {socketConnected
              ? "Live seat holds active"
              : socketFallback
                ? "Seat inventory verified on checkout"
                : "Syncing live seat holds"}
          </div>
        )}
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(19rem,0.8fr)] lg:gap-12">
        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="luxury-card p-5 sm:p-7">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="fixture"
                className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne"
              >
                01 · Select fixture
              </label>
              {selectedFixtureOption && (
                <span className="text-xs text-text-muted">
                  {formatFixtureKickoffDate(
                    selectedFixtureOption.fixture.date,
                    selectedFixtureOption.fixture.time,
                  )}{" "}
                  ·{" "}
                  {formatFixtureKickoffTime(
                    selectedFixtureOption.fixture.date,
                    selectedFixtureOption.fixture.time,
                  )}
                </span>
              )}
            </div>

            <select
              id="fixture"
              value={activeFixtureKey}
              onChange={(event) => {
                setSearchParams(
                  { fixture: event.target.value },
                  { replace: true },
                )
                setSeatSelection({
                  fixtureKey: event.target.value,
                  seats: [],
                })
                setSeatError("")
                setReviewMessage("")
              }}
              disabled={loadingFixtures || fixtureOptions.length === 0}
              className="luxury-input mt-3 min-h-12"
            >
              {loadingFixtures ? (
                <option value="">Loading matches...</option>
              ) : fixtures === null ? (
                <option value="">Matches unavailable</option>
              ) : fixtureOptions.length === 0 ? (
                <option value="">No matches available</option>
              ) : (
                fixtureOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))
              )}
            </select>

            {selectedFixtureOption && (
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-border-subtle pt-4 text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarIcon className="h-3.5 w-3.5 text-champagne" />
                  {formatFixtureKickoffDate(
                    selectedFixtureOption.fixture.date,
                    selectedFixtureOption.fixture.time,
                  )}{" "}
                  at{" "}
                  {formatFixtureKickoffTime(
                    selectedFixtureOption.fixture.date,
                    selectedFixtureOption.fixture.time,
                  )}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPinIcon className="h-3.5 w-3.5 text-champagne" />
                  {selectedFixtureOption.fixture.venue}
                </span>
              </div>
            )}

            {!loadingFixtures && fixtures === null && (
              <p className="mt-3 text-sm text-text-muted" role="status">
                Match details are temporarily unavailable. Please check back
                shortly.
              </p>
            )}
            {!loadingFixtures && fixtures?.length === 0 && (
              <p className="mt-3 text-sm text-text-muted">
                No matches are on the schedule at this time.
              </p>
            )}
          </section>

          {canBookSelectedFixture && (
            <>
              <fieldset className="luxury-card p-5 sm:p-7">
                <legend className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne">
                  02 · Seating tier
                </legend>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {categories.map((item) => {
                    const selected = category === item.id
                    return (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-4 transition-all ${
                          selected
                            ? "border-champagne bg-champagne/10 shadow-[0_0_0_1px_var(--color-champagne)]"
                            : "border-border bg-background/55 hover:border-border-strong hover:bg-surface-hover/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-beige">
                            {item.label}
                          </span>
                          <input
                            type="radio"
                            name="category"
                            value={item.id}
                            checked={selected}
                            onChange={() => {
                              setCategory(item.id)
                              setReviewMessage("")
                            }}
                            className="mt-0.5 accent-champagne"
                          />
                        </div>
                        <p className="mt-2 text-xs leading-5 text-text-muted">
                          {item.detail}
                        </p>
                        <p className="mt-4 font-display text-lg font-semibold tabular-nums text-champagne">
                          {formatPrice(item.priceCents)}{" "}
                          <span className="font-sans text-xs font-normal text-text-muted">
                            / seat
                          </span>
                        </p>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              <SeatingPlan
                selectedSeats={selectedSeats}
                occupiedSeats={occupiedSeats}
                lockedSeats={lockedSeats}
                pendingSeats={pendingSeats}
                disabled={!availabilityIsCurrent}
                maxSeats={6}
                onSeatToggle={toggleSeat}
                onClearSelection={clearSelection}
              />

              {selectedFixtureId && !availabilityIsCurrent && !seatError && (
                <p className="text-sm text-text-muted" role="status">
                  Checking seat availability...
                </p>
              )}
              {seatError && (
                <div
                  role="alert"
                  className="rounded-xl border border-error/40 bg-surface-elevated px-4 py-3 text-sm text-beige"
                >
                  {seatError}
                </div>
              )}
              {reviewMessage && (
                <div
                  role="status"
                  className="rounded-xl border border-champagne/40 bg-surface-elevated px-4 py-3 text-sm text-champagne"
                >
                  {reviewMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <p className="text-xs text-text-muted">
                  Secured via Safepay Sandbox checkout in USD (test environment,
                  zero real-money charges).
                </p>
                <button
                  type="submit"
                  disabled={!selectedFixtureOption || submitting}
                  className="luxury-button luxury-button-primary px-7"
                >
                  {submitting
                    ? "Initializing Safepay checkout..."
                    : "Proceed to Safepay Checkout"}{" "}
                  <span aria-hidden="true">↗</span>
                </button>
              </div>
            </>
          )}

          {selectedFixtureOption && !canBookSelectedFixture && (
            <div
              className="luxury-card border-champagne/30 p-6 text-sm leading-6 text-champagne"
              role="status"
            >
              {getFixtureTimingMessage(fixtureTimingStatus)}
            </div>
          )}
        </form>

        <aside className="luxury-card h-fit p-6 sm:p-8 lg:sticky lg:top-28">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-champagne">
            Reservation summary
          </p>
          <h2 className="mt-3 font-display text-2xl font-semibold tracking-normal text-beige">
            {selectedFixtureOption
              ? `${selectedFixtureOption.fixture.home} vs ${selectedFixtureOption.fixture.away}`
              : "Select a match"}
          </h2>
          <p className="mt-2 text-xs leading-5 text-text-muted">
            {selectedFixtureOption
              ? `${selectedFixtureOption.fixture.competition} · ${formatFixtureKickoffDate(selectedFixtureOption.fixture.date, selectedFixtureOption.fixture.time)} · ${formatFixtureKickoffTime(selectedFixtureOption.fixture.date, selectedFixtureOption.fixture.time)} · ${selectedFixtureOption.fixture.venue}`
              : loadingFixtures
                ? "Loading match details..."
                : "Match details will appear once you select a fixture."}
          </p>

          {selectedFixtureOption && (
            <span className="mt-4 inline-flex rounded-full border border-champagne/30 bg-champagne/10 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-champagne">
              {getFixtureTimingMessage(fixtureTimingStatus)}
            </span>
          )}

          <div className="mt-6 border-t border-border-subtle pt-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted">
              Selected seats ({quantity} / 6)
            </p>
            {quantity > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedSeats.map((seatId) => (
                  <span
                    key={seatId}
                    className="rounded-lg border border-champagne/40 bg-champagne/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-champagne"
                  >
                    {seatId}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-text-muted">
                Choose seats on the stadium map to build your pass.
              </p>
            )}
          </div>

          <dl className="mt-6 space-y-3 border-t border-border-subtle pt-5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-text-muted">Seating tier</dt>
              <dd className="font-medium text-beige">{selectedCategory.label}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-text-muted">Price per seat</dt>
              <dd className="tabular-nums text-beige">
                {formatPrice(ticketPriceCents)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-text-muted">Quantity</dt>
              <dd className="tabular-nums text-beige">
                {quantity} {quantity === 1 ? "seat" : "seats"}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-border pt-4 text-base font-semibold">
              <dt className="text-beige">Estimated total</dt>
              <dd className="tabular-nums text-champagne">
                {formatPrice(totalCents)}
              </dd>
            </div>
          </dl>

          <p className="mt-5 text-xs leading-5 text-text-muted">
            Checkout runs through Safepay Sandbox in USD. Seats are held during
            checkout and confirmed upon payment authorization.
          </p>
        </aside>
      </div>
    </div>
  )
}
