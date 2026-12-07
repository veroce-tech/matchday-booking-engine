import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import {
  claimSeatLocksForBooking,
  releaseBookingClaims,
} from "../src/realtime/seatReservations.js"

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
