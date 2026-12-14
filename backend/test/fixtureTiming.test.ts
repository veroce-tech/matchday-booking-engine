import assert from "node:assert/strict"
import test from "node:test"
import {
  BOOKING_CUTOFF_MS,
  MATCH_DURATION_MS,
  POST_MATCH_RETENTION_MS,
  getFixtureTimingStatus,
  isFixtureVisibleInActiveSchedule,
} from "../src/utils/fixtureTiming.js"

const kickoff = Date.UTC(2030, 0, 10, 8)
const matchDate = new Date(kickoff)

test("booking is available only more than 72 hours before kickoff", () => {
  assert.equal(BOOKING_CUTOFF_MS, 72 * 60 * 60 * 1000)
  assert.equal(MATCH_DURATION_MS, 120 * 60 * 1000)

  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff - 72 * 60 * 60 * 1000 - 1),
    "available",
  )
  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff - 72 * 60 * 60 * 1000),
    "booking-closed",
  )
  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff - 48 * 60 * 60 * 1000),
    "booking-closed",
  )
  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff - 1),
    "booking-closed",
  )
})

test("match timing changes from in progress to finished after 120 minutes", () => {
  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff),
    "in-progress",
  )
  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff + 119 * 60 * 1000),
    "in-progress",
  )
  assert.equal(
    getFixtureTimingStatus(matchDate, "08:00", kickoff + 120 * 60 * 1000),
    "finished",
  )
})

test("active schedule retains finished matches for 12 hours after match end", () => {
  assert.equal(POST_MATCH_RETENTION_MS, 12 * 60 * 60 * 1000)
  const matchEnd = kickoff + MATCH_DURATION_MS

  assert.equal(
    isFixtureVisibleInActiveSchedule(matchDate, "08:00", matchEnd + 11 * 60 * 60 * 1000),
    true,
  )
  assert.equal(
    isFixtureVisibleInActiveSchedule(matchDate, "08:00", matchEnd + POST_MATCH_RETENTION_MS),
    true,
  )
  assert.equal(
    isFixtureVisibleInActiveSchedule(matchDate, "08:00", matchEnd + POST_MATCH_RETENTION_MS + 1),
    false,
  )
})

test("invalid fixture date or time is unavailable", () => {
  assert.equal(
    getFixtureTimingStatus("invalid", "08:00", kickoff),
    "unavailable",
  )
  assert.equal(
    getFixtureTimingStatus(matchDate, "8:00 AM", kickoff),
    "unavailable",
  )
})
