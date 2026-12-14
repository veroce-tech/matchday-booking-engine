import assert from "node:assert/strict"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { Fixture } from "../src/models/Fixtures.js"
import { User } from "../src/models/User.js"
import {
  claimSeatLocksForBooking,
  initializeSeatReservations,
  isAllowedSocketOrigin,
  releaseBookingClaims,
} from "../src/realtime/seatReservations.js"
import { AUTH_COOKIE_NAME, createAuthToken } from "../src/utils/auth.js"

const parsePollingPackets = (payload: string) => payload.split("\x1e")

const pollGet = async (baseUrl: string, cookie: string, sid?: string) => {
  const url = sid
    ? `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`
    : `${baseUrl}/socket.io/?EIO=4&transport=polling`
  const res = await fetch(url, { headers: { Cookie: cookie } })
  const text = await res.text()
  return { status: res.status, packets: parsePollingPackets(text) }
}

const pollPost = async (
  baseUrl: string,
  cookie: string,
  sid: string,
  body: string,
) => {
  const res = await fetch(
    `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`,
    {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "text/plain;charset=UTF-8" },
      body,
    },
  )
  return res.status
}

test("booking claims prevent concurrent reservations of the same seat", () => {
  const fixtureId = randomUUID()
  const seats = ["A1"]
  const firstClaim = claimSeatLocksForBooking(fixtureId, seats, "guest-one")

  assert.ok(firstClaim)
  assert.equal(claimSeatLocksForBooking(fixtureId, seats, "guest-two"), null)
  assert.equal(claimSeatLocksForBooking(fixtureId, seats, "guest-one"), null)

  releaseBookingClaims(fixtureId, seats, firstClaim)
  const nextClaim = claimSeatLocksForBooking(fixtureId, seats, "guest-two")

  assert.ok(nextClaim)
  releaseBookingClaims(fixtureId, seats, nextClaim)
})

test("socket origin check permits same-origin requests without Origin and rejects untrusted origins", () => {
  const allowedOrigins = new Set([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ])

  assert.equal(isAllowedSocketOrigin(undefined, allowedOrigins), true)
  assert.equal(
    isAllowedSocketOrigin("http://localhost:5173", allowedOrigins),
    true,
  )
  assert.equal(
    isAllowedSocketOrigin("http://127.0.0.1:5173", allowedOrigins),
    true,
  )
  assert.equal(
    isAllowedSocketOrigin("https://untrusted.example", allowedOrigins),
    false,
  )
})

test("socket join:match rejects fixtures within 72 hours and allows locking beyond 72 hours", async (t) => {
  const prevSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = "e".repeat(48)

  const userId = "65f1a2b3c4d5e6f7a8b9c0d1"
  const closedFixtureId = "65f1a2b3c4d5e6f7a8b9c0d2"
  const openFixtureId = "65f1a2b3c4d5e6f7a8b9c0d3"

  const closedKickoff = new Date(Date.now() + 48 * 60 * 60 * 1000)
  const closedTime = `${String(closedKickoff.getUTCHours()).padStart(2, "0")}:${String(closedKickoff.getUTCMinutes()).padStart(2, "0")}`
  const openKickoff = new Date(Date.now() + 96 * 60 * 60 * 1000)

  t.mock.method(User, "findById", () => ({
    select: async () => ({
      _id: { toString: () => userId },
      role: "user",
      email: "guest@example.com",
      authVersion: 0,
    }),
  }))
  let openFixtureWithinCutoff = false
  t.mock.method(Fixture, "findById", (id: string) => ({
    select: async () => {
      if (id === closedFixtureId) {
        return { date: closedKickoff, time: closedTime, soldSeats: [] }
      }
      if (id === openFixtureId) {
        return openFixtureWithinCutoff
          ? { date: closedKickoff, time: closedTime, soldSeats: [] }
          : { date: openKickoff, time: "18:00", soldSeats: [] }
      }
      return null
    },
  }))
  t.mock.method(Fixture, "exists", async () => null)

  const httpServer = createServer()
  initializeSeatReservations(
    httpServer,
    new Set(["http://localhost:5173", "http://127.0.0.1:5173"]),
  )
  httpServer.listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => httpServer.once("listening", resolve))
  const address = httpServer.address()
  if (!address || typeof address === "string") {
    throw new Error("Socket test server failed to bind.")
  }

  const baseUrl = `http://127.0.0.1:${address.port}`
  const token = createAuthToken(userId, "user", 0)
  const cookie = `${AUTH_COOKIE_NAME}=${token}`

  try {
    // 1. Handshake without Origin header succeeds (Vite proxy GET polling behavior)
    const handshake = await pollGet(baseUrl, cookie)
    assert.equal(handshake.status, 200)
    const openJson = JSON.parse(handshake.packets[0].slice(1)) as { sid: string }
    const sid = openJson.sid
    assert.ok(sid)

    // 2. Connect to Socket.IO default namespace
    assert.equal(await pollPost(baseUrl, cookie, sid, "40"), 200)
    const connectPoll = await pollGet(baseUrl, cookie, sid)
    assert.ok(connectPoll.packets.some((p) => p.startsWith("40")))

    // 3. join:match rejects fixture within 72 hours
    assert.equal(
      await pollPost(
        baseUrl,
        cookie,
        sid,
        `420${JSON.stringify(["join:match", { matchId: closedFixtureId }])}`,
      ),
      200,
    )
    const closedPoll = await pollGet(baseUrl, cookie, sid)
    const closedAckPacket = closedPoll.packets.find((p) => p.startsWith("430"))
    assert.ok(closedAckPacket)
    const [closedAck] = JSON.parse(closedAckPacket.slice(3)) as [
      { ok: boolean; message?: string },
    ]
    assert.equal(closedAck.ok, false)
    assert.equal(
      closedAck.message,
      "Ticket sales close 72 hours before kickoff.",
    )

    // 4. join:match succeeds beyond 72 hours & seat:lock succeeds, then rejects once match crosses inside 72h window
    assert.equal(
      await pollPost(
        baseUrl,
        cookie,
        sid,
        `421${JSON.stringify(["join:match", { matchId: openFixtureId }])}`,
      ),
      200,
    )
    const openPoll = await pollGet(baseUrl, cookie, sid)
    const openAckPacket = openPoll.packets.find((p) => p.startsWith("431"))
    assert.ok(openAckPacket)
    const [openAck] = JSON.parse(openAckPacket.slice(3)) as [{ ok: boolean }]
    assert.equal(openAck.ok, true)

    assert.equal(
      await pollPost(
        baseUrl,
        cookie,
        sid,
        `422${JSON.stringify(["seat:lock", { matchId: openFixtureId, seatId: "A1" }])}`,
      ),
      200,
    )
    const lockPoll = await pollGet(baseUrl, cookie, sid)
    const lockAckPacket = lockPoll.packets.find((p) => p.startsWith("432"))
    assert.ok(lockAckPacket)
    const [lockAck] = JSON.parse(lockAckPacket.slice(3)) as [{ ok: boolean }]
    assert.equal(lockAck.ok, true)

    openFixtureWithinCutoff = true
    assert.equal(
      await pollPost(
        baseUrl,
        cookie,
        sid,
        `423${JSON.stringify(["seat:lock", { matchId: openFixtureId, seatId: "A2" }])}`,
      ),
      200,
    )
    const expiredLockPoll = await pollGet(baseUrl, cookie, sid)
    const expiredLockPacket = expiredLockPoll.packets.find((p) =>
      p.startsWith("433"),
    )
    assert.ok(expiredLockPacket)
    const [expiredLockAck] = JSON.parse(expiredLockPacket.slice(3)) as [
      { ok: boolean; message?: string },
    ]
    assert.equal(expiredLockAck.ok, false)
    assert.equal(
      expiredLockAck.message,
      "Ticket sales close 72 hours before kickoff.",
    )
  } finally {
    httpServer.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve())),
    )
    t.mock.restoreAll()
    if (prevSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = prevSecret
  }
})
