import assert from "node:assert/strict"
import test from "node:test"
import { hashBookingRequest } from "../src/utils/bookingRequest.js"

test("booking request hashes ignore seat ordering but bind all reservation details", () => {
  const firstHash = hashBookingRequest("fixture-1", "lower-tier", ["A1", "A2"])

  assert.equal(
    hashBookingRequest("fixture-1", "lower-tier", ["A2", "A1"]),
    firstHash,
  )
  assert.notEqual(
    hashBookingRequest("fixture-2", "lower-tier", ["A1", "A2"]),
    firstHash,
  )
  assert.notEqual(
    hashBookingRequest("fixture-1", "upper-tier", ["A1", "A2"]),
    firstHash,
  )
  assert.notEqual(
    hashBookingRequest("fixture-1", "lower-tier", ["A1", "A3"]),
    firstHash,
  )
})
