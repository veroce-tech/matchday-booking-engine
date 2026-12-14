import jwt, { type JwtPayload } from "jsonwebtoken"
import { Types } from "mongoose"
import { randomUUID } from "node:crypto"
import { createServer } from "node:http"
import { Server, type Socket } from "socket.io"
import { z } from "zod"
import { Fixture } from "../models/Fixtures.js"
import { User } from "../models/User.js"
import {
  AUTH_COOKIE_NAME,
  getJwtSecret,
  isPrivilegedAdminEmail,
} from "../utils/auth.js"
import {
  getFixtureTimingStatus,
  type FixtureTimingStatus,
} from "../utils/fixtureTiming.js"

const SEAT_LOCK_TTL_MS = 5 * 60 * 1000
const SEAT_ACTION_WINDOW_MS = 60 * 1000
const SEAT_ACTION_LIMIT = 80
const SEAT_ID_PATTERN = /^[A-E][1-8]$/
const MAX_TRACKED_SEAT_ACTION_USERS = 20_000

interface SeatLock {
  fixtureId: string
  seatId: string
  userId: string
  socketIds: Set<string>
  expiresAt: number
}

interface BookingClaim {
  userId: string
  claimId: string
}

interface SeatActionBucket {
  count: number
  resetAt: number
}

interface SeatSocketData {
  userId?: string
  fixtureId?: string
}

interface SeatInterServerEvents {}

interface SeatServerEvents {
  "seat:locked": (payload: { seatId: string; lockedBy: string }) => void
  "seat:unlocked": (payload: { seatId: string }) => void
  "seat:booked": (payload: { seatIds: string[] }) => void
  "seat:released": (payload: { seatIds: string[] }) => void
}

interface SeatClientEvents {
  "join:match": (
    payload: unknown,
    acknowledge: (result: JoinMatchResult) => void,
  ) => void
  "seat:lock": (
    payload: unknown,
    acknowledge: (result: SeatLockResult) => void,
  ) => void
  "seat:unlock": (payload: unknown) => void
}

interface JoinMatchResult {
  ok: boolean
  lockedSeats?: Array<{ seatId: string; lockedBy: string }>
  message?: string
}

interface SeatLockResult {
  ok: boolean
  message?: string
}

type SeatSocket = Socket<
  SeatClientEvents,
  SeatServerEvents,
  SeatInterServerEvents,
  SeatSocketData
>

const joinMatchSchema = z.object({
  matchId: z.string().regex(/^[a-f\d]{24}$/i),
})

const seatEventSchema = z.object({
  matchId: z.string().regex(/^[a-f\d]{24}$/i),
  seatId: z.string().regex(SEAT_ID_PATTERN),
})

const locks = new Map<string, SeatLock>()
const bookingClaims = new Map<string, BookingClaim>()
const seatActionBuckets = new Map<string, SeatActionBucket>()
let io: Server<
  SeatClientEvents,
  SeatServerEvents,
  SeatInterServerEvents,
  SeatSocketData
> | null = null
let lockExpiryTimer: ReturnType<typeof setInterval> | null = null

const roomForFixture = (fixtureId: string) => `fixture:${fixtureId}`
const keyForSeat = (fixtureId: string, seatId: string) =>
  `${fixtureId}:${seatId}`

const emitSeatUnlocked = (fixtureId: string, seatId: string) => {
  io?.to(roomForFixture(fixtureId)).emit("seat:unlocked", { seatId })
}

const clearExpiredLocks = () => {
  const now = Date.now()
  for (const [key, lock] of locks) {
    if (lock.expiresAt <= now) {
      locks.delete(key)
      emitSeatUnlocked(lock.fixtureId, lock.seatId)
    }
  }
  for (const [userId, bucket] of seatActionBuckets) {
    if (bucket.resetAt <= now) seatActionBuckets.delete(userId)
  }
}

const consumeSeatAction = (userId: string | undefined) => {
  if (!userId) return false
  const now = Date.now()
  let bucket = seatActionBuckets.get(userId)
  if (!bucket || bucket.resetAt <= now) {
    if (!bucket && seatActionBuckets.size >= MAX_TRACKED_SEAT_ACTION_USERS) {
      return false
    }
    bucket = { count: 0, resetAt: now + SEAT_ACTION_WINDOW_MS }
    seatActionBuckets.set(userId, bucket)
  }
  if (bucket.count >= SEAT_ACTION_LIMIT) return false
  bucket.count += 1
  return true
}

const readAuthCookie = (cookieHeader: string | undefined) => {
  if (!cookieHeader) return null
  const tokenCookie = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${AUTH_COOKIE_NAME}=`))
  return tokenCookie?.slice(AUTH_COOKIE_NAME.length + 1) || null
}

const releaseSocketLocks = (socket: SeatSocket) => {
  for (const [key, lock] of locks) {
    if (!lock.socketIds.delete(socket.id) || lock.socketIds.size > 0) continue
    locks.delete(key)
    emitSeatUnlocked(lock.fixtureId, lock.seatId)
  }
}

const getTimingUnavailableMessage = (status: FixtureTimingStatus): string => {
  switch (status) {
    case "booking-closed":
      return "Ticket sales close 72 hours before kickoff."
    case "in-progress":
      return "This match is already in progress."
    case "finished":
      return "This match has finished."
    default:
      return "This match is unavailable for booking."
  }
}

const lockSeat = async (
  socket: SeatSocket,
  fixtureId: string,
  seatId: string,
): Promise<SeatLockResult> => {
  const userId = socket.data.userId
  if (!userId) return { ok: false, message: "Please sign in to select seats." }

  clearExpiredLocks()

  const fixture = await Fixture.findById(fixtureId).select("date time soldSeats")
  if (!fixture) {
    return { ok: false, message: "We could not find this match." }
  }

  const timingStatus = getFixtureTimingStatus(fixture.date, fixture.time)
  if (timingStatus !== "available") {
    releaseSocketLocks(socket)
    return { ok: false, message: getTimingUnavailableMessage(timingStatus) }
  }

  if (fixture.soldSeats.includes(seatId)) {
    return { ok: false, message: "This seat has already been reserved." }
  }

  const key = keyForSeat(fixtureId, seatId)
  const claim = bookingClaims.get(key)
  if (claim && claim.userId !== userId) {
    return {
      ok: false,
      message: "This seat is being confirmed by another guest.",
    }
  }

  const existingLock = locks.get(key)
  if (existingLock && existingLock.userId !== userId) {
    return {
      ok: false,
      message: "This seat is temporarily held by another guest.",
    }
  }

  const lock: SeatLock = existingLock ?? {
    fixtureId,
    seatId,
    userId,
    socketIds: new Set(),
    expiresAt: 0,
  }
  lock.socketIds.add(socket.id)
  lock.expiresAt = Date.now() + SEAT_LOCK_TTL_MS
  locks.set(key, lock)
  io?.to(roomForFixture(fixtureId)).emit("seat:locked", {
    seatId,
    lockedBy: lock.userId,
  })

  const becameOccupied = await Fixture.exists({
    _id: fixtureId,
    soldSeats: seatId,
  })
  if (becameOccupied) {
    if (locks.get(key) === lock) {
      locks.delete(key)
      emitSeatUnlocked(fixtureId, seatId)
    }
    return { ok: false, message: "This seat has already been reserved." }
  }

  return { ok: true }
}

const unlockSeat = (socket: SeatSocket, fixtureId: string, seatId: string) => {
  const key = keyForSeat(fixtureId, seatId)
  const lock = locks.get(key)
  if (!lock || !lock.socketIds.delete(socket.id) || lock.socketIds.size > 0) {
    return
  }
  locks.delete(key)
  emitSeatUnlocked(fixtureId, seatId)
}

export const isAllowedSocketOrigin = (
  origin: string | undefined,
  allowedOrigins: ReadonlySet<string>,
) => !origin || allowedOrigins.has(origin)

export const initializeSeatReservations = (
  httpServer: ReturnType<typeof createServer>,
  allowedOrigins: ReadonlySet<string>,
) => {
  io = new Server<
    SeatClientEvents,
    SeatServerEvents,
    SeatInterServerEvents,
    SeatSocketData
  >(httpServer, {
    cors: {
      origin: (origin, callback) => {
        callback(null, isAllowedSocketOrigin(origin, allowedOrigins))
      },
      credentials: true,
    },
    // Browsers omit Origin on same-origin GET polling requests behind the dev proxy.
    allowRequest: (request, callback) => {
      callback(
        null,
        isAllowedSocketOrigin(request.headers.origin, allowedOrigins),
      )
    },
  })

  io.use(async (socket, next) => {
    const token = readAuthCookie(socket.handshake.headers.cookie)
    if (!token) {
      next(new Error("Please sign in to access live seat availability."))
      return
    }

    let payload: JwtPayload
    try {
      const verified = jwt.verify(token, getJwtSecret(), {
        algorithms: ["HS256"],
      })
      if (
        typeof verified === "string" ||
        typeof verified.userId !== "string" ||
        !/^[a-f\d]{24}$/i.test(verified.userId)
      ) {
        next(new Error("Your session is no longer valid."))
        return
      }
      payload = verified
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        next(new Error("Your session is no longer valid."))
        return
      }
      console.error("Socket authentication configuration failed:", error)
      next(new Error("Live seat availability is temporarily unavailable."))
      return
    }

    try {
      const user = await User.findById(payload.userId).select(
        "role email authVersion +adminApproved",
      )
      const tokenAuthVersion =
        typeof payload.authVersion === "number" &&
        Number.isInteger(payload.authVersion)
          ? payload.authVersion
          : 0
      if (
        !user ||
        tokenAuthVersion !== (user.authVersion ?? 0) ||
        (user.role === "admin" &&
          user.adminApproved !== true &&
          !isPrivilegedAdminEmail(user.email))
      ) {
        next(new Error("Your session is no longer valid."))
        return
      }

      socket.data.userId = user._id.toString()
      next()
    } catch (error) {
      console.error("Socket session verification failed:", error)
      next(new Error("Live seat availability is temporarily unavailable."))
    }
  })

  io.on("connection", (connectedSocket) => {
    const socket = connectedSocket

    socket.on("join:match", async (payload, acknowledge) => {
      if (typeof acknowledge !== "function") return
      if (!consumeSeatAction(socket.data.userId)) {
        acknowledge({
          ok: false,
          message:
            "Too many live seat requests. Please wait before trying again.",
        })
        return
      }

      const parsed = joinMatchSchema.safeParse(payload)
      if (!parsed.success) {
        acknowledge({ ok: false, message: "The selected match is invalid." })
        return
      }

      const fixtureId = new Types.ObjectId(parsed.data.matchId).toString()
      try {
        const fixture = await Fixture.findById(fixtureId).select("date time")
        if (!fixture) {
          acknowledge({ ok: false, message: "We could not find this match." })
          return
        }

        const timingStatus = getFixtureTimingStatus(fixture.date, fixture.time)
        if (timingStatus !== "available") {
          acknowledge({
            ok: false,
            message: getTimingUnavailableMessage(timingStatus),
          })
          return
        }

        if (socket.data.fixtureId && socket.data.fixtureId !== fixtureId) {
          releaseSocketLocks(socket)
          await socket.leave(roomForFixture(socket.data.fixtureId))
        }
        socket.data.fixtureId = fixtureId
        await socket.join(roomForFixture(fixtureId))
        clearExpiredLocks()
        acknowledge({
          ok: true,
          lockedSeats: Array.from(locks.values())
            .filter((lock) => lock.fixtureId === fixtureId)
            .map(({ seatId, userId }) => ({ seatId, lockedBy: userId })),
        })
      } catch (error) {
        console.error("Socket fixture subscription failed:", error)
        acknowledge({
          ok: false,
          message: "Live seat availability is temporarily unavailable.",
        })
      }
    })

    socket.on("seat:lock", async (payload, acknowledge) => {
      if (typeof acknowledge !== "function") return
      if (!consumeSeatAction(socket.data.userId)) {
        acknowledge({
          ok: false,
          message:
            "Too many live seat requests. Please wait before trying again.",
        })
        return
      }

      const parsed = seatEventSchema.safeParse(payload)
      const fixtureId =
        parsed.success && new Types.ObjectId(parsed.data.matchId).toString()
      if (
        !parsed.success ||
        !fixtureId ||
        socket.data.fixtureId !== fixtureId
      ) {
        acknowledge({
          ok: false,
          message: "Join this match before selecting seats.",
        })
        return
      }

      try {
        acknowledge(await lockSeat(socket, fixtureId, parsed.data.seatId))
      } catch (error) {
        console.error("Seat lock request failed:", error)
        acknowledge({
          ok: false,
          message: "We could not hold this seat. Please try again.",
        })
      }
    })

    socket.on("seat:unlock", (payload) => {
      if (!consumeSeatAction(socket.data.userId)) return

      const parsed = seatEventSchema.safeParse(payload)
      const fixtureId =
        parsed.success && new Types.ObjectId(parsed.data.matchId).toString()
      if (
        !parsed.success ||
        !fixtureId ||
        socket.data.fixtureId !== fixtureId
      ) {
        return
      }
      unlockSeat(socket, fixtureId, parsed.data.seatId)
    })

    socket.on("disconnect", () => {
      releaseSocketLocks(socket)
    })
  })

  if (lockExpiryTimer) {
    clearInterval(lockExpiryTimer)
  }
  lockExpiryTimer = setInterval(clearExpiredLocks, 15_000)
  lockExpiryTimer.unref()
}

export const closeSeatReservations = async () => {
  if (lockExpiryTimer) {
    clearInterval(lockExpiryTimer)
    lockExpiryTimer = null
  }
  if (!io) return
  const activeIo = io
  io = null
  await new Promise<void>((resolve) => {
    activeIo.close(() => resolve())
  })
}

export const claimSeatLocksForBooking = (
  fixtureId: string,
  seats: string[],
  userId: string,
) => {
  clearExpiredLocks()
  if (
    seats.some((seatId) => {
      const lock = locks.get(keyForSeat(fixtureId, seatId))
      const claim = bookingClaims.get(keyForSeat(fixtureId, seatId))
      return (
        (lock && lock.userId !== userId) || (claim && claim.userId !== userId)
      )
    })
  ) {
    return null
  }

  if (
    seats.some((seatId) => bookingClaims.has(keyForSeat(fixtureId, seatId)))
  ) {
    return null
  }

  const claimId = randomUUID()
  for (const seatId of seats) {
    bookingClaims.set(keyForSeat(fixtureId, seatId), { userId, claimId })
  }
  return claimId
}

export const releaseBookingClaims = (
  fixtureId: string,
  seats: string[],
  claimId: string,
) => {
  for (const seatId of seats) {
    const key = keyForSeat(fixtureId, seatId)
    if (bookingClaims.get(key)?.claimId === claimId) {
      bookingClaims.delete(key)
    }
  }
}

export const publishSeatsBooked = (fixtureId: string, seats: string[]) => {
  for (const seatId of seats) {
    const key = keyForSeat(fixtureId, seatId)
    locks.delete(key)
    bookingClaims.delete(key)
  }
  io?.to(roomForFixture(fixtureId)).emit("seat:booked", { seatIds: seats })
}

export const publishSeatsReleased = (fixtureId: string, seats: string[]) => {
  for (const seatId of seats) {
    locks.delete(keyForSeat(fixtureId, seatId))
  }
  io?.to(roomForFixture(fixtureId)).emit("seat:released", { seatIds: seats })
}
