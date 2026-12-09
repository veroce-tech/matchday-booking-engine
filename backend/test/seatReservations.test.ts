import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import {
  claimSeatLocksForBooking,
  isAllowedSocketOrigin,
  releaseBookingClaims,
} from "../src/realtime/seatReservations.js"

test("socket origin check permits same-origin requests without Origin and rejects untrusted origins", () => {
  const allowedOrigins = new Set([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ])

  assert.equal(isAllowedSocketOrigin(undefined, allowedOrigins), true)
  assert.equal(isAllowedSocketOrigin("http://localhost:5173", allowedOrigins), true)
  assert.equal(isAllowedSocketOrigin("http://127.0.0.1:5173", allowedOrigins), true)
  assert.equal(isAllowedSocketOrigin("https://untrusted.example", allowedOrigins), false)
})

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
