import assert from "node:assert/strict";
import test from "node:test";
import validateUserCredentials from "../src/context/validateUserCredentials.ts";
import {
    apiUrl,
    getApiBaseUrl,
    getSocketUrl,
    isLiveSocketsEnabled,
} from "../src/utils/api.ts";
import { getRedirectTarget, parseAuthResponse } from "../src/utils/authResponse.ts";
import {
    BOOKING_CUTOFF_MS,
    MATCH_DURATION_MS,
    POST_MATCH_RETENTION_MS,
    formatFixtureKickoffDate,
    formatFixtureKickoffTime,
    fromUtcFixtureDateTime,
    getDefaultBookableFixtureKey,
    getFixtureTimingMessage,
    getFixtureTimingStatus,
    isFixtureVisibleInActiveSchedule,
    parseFixtureKickoffUtc,
    toUtcFixtureDateTime,
} from "../src/utils/fixtureTiming.ts";
import { getNameValidationError } from "../src/utils/nameValidation.ts";

test("fixtureTiming enforces 72-hour cutoff and converts local/UTC schedules", () => {
  assert.equal(BOOKING_CUTOFF_MS, 72 * 60 * 60 * 1000)
  assert.equal(MATCH_DURATION_MS, 120 * 60 * 1000)

  const kickoff = Date.UTC(2030, 0, 10, 8, 0)
  const fixture = { date: new Date(kickoff).toISOString(), time: "08:00" }

  assert.equal(parseFixtureKickoffUtc(fixture.date, fixture.time), kickoff)
  assert.equal(
    getFixtureTimingStatus(fixture, kickoff - BOOKING_CUTOFF_MS - 1),
    "available",
  )
  assert.equal(
    getFixtureTimingStatus(fixture, kickoff - BOOKING_CUTOFF_MS),
    "booking-closed",
  )
  assert.equal(
    getFixtureTimingStatus(fixture, kickoff - 48 * 60 * 60 * 1000),
    "booking-closed",
  )
  assert.equal(getFixtureTimingStatus(fixture, kickoff), "in-progress")
  assert.equal(
    getFixtureTimingStatus(fixture, kickoff + MATCH_DURATION_MS),
    "finished",
  )
  assert.equal(
    getFixtureTimingStatus({ date: "invalid", time: "08:00" }, kickoff),
    "unavailable",
  )
  assert.match(getFixtureTimingMessage("booking-closed"), /72 hours/)
  assert.equal(getFixtureTimingMessage("finished"), "Match Ended")
  assert.equal(POST_MATCH_RETENTION_MS, 12 * 60 * 60 * 1000)
  assert.equal(
    isFixtureVisibleInActiveSchedule(
      fixture,
      kickoff + MATCH_DURATION_MS + POST_MATCH_RETENTION_MS,
    ),
    true,
  )
  assert.equal(
    isFixtureVisibleInActiveSchedule(
      fixture,
      kickoff + MATCH_DURATION_MS + POST_MATCH_RETENTION_MS + 1,
    ),
    false,
  )

  const defaultKey = getDefaultBookableFixtureKey(
    [
      {
        key: "closed-soon",
        fixture: { date: new Date(kickoff - 24 * 60 * 60 * 1000).toISOString(), time: "08:00" },
      },
      {
        key: "open-farther",
        fixture: { date: new Date(kickoff + 10 * 24 * 60 * 60 * 1000).toISOString(), time: "08:00" },
      },
      {
        key: "open-closest-cutoff",
        fixture: { date: new Date(kickoff + 4 * 24 * 60 * 60 * 1000).toISOString(), time: "08:00" },
      },
    ],
    kickoff,
  )
  assert.equal(defaultKey, "open-closest-cutoff")

  const utcPair = toUtcFixtureDateTime("2030-05-15", "19:30")
  assert.ok(utcPair)
  const roundTrip = fromUtcFixtureDateTime(
    `${utcPair.date}T00:00:00.000Z`,
    utcPair.time,
  )
  assert.deepEqual(roundTrip, { date: "2030-05-15", time: "19:30" })
  assert.equal(toUtcFixtureDateTime("2030-02-31", "12:00"), null)

  assert.ok(formatFixtureKickoffDate(fixture.date, fixture.time).length > 0)
  assert.ok(formatFixtureKickoffTime(fixture.date, fixture.time).length > 0)
})

test("authResponse parses responses and blocks open redirects", () => {
  assert.deepEqual(parseAuthResponse(null), {})
  assert.deepEqual(
    parseAuthResponse({
      message: "Signed in",
      errors: { email: ["Invalid email"] },
      user: { _id: "1" },
    }),
    {
      message: "Signed in",
      errors: { email: ["Invalid email"] },
      user: { _id: "1" },
    },
  )

  assert.equal(
    getRedirectTarget({ from: "/booking/form?fixture=123" }),
    "/booking/form?fixture=123",
  )
  assert.equal(getRedirectTarget({ from: "//evil.example" }), "/dashboard")
  assert.equal(getRedirectTarget({ from: "https://evil.example" }), "/dashboard")
  assert.equal(getRedirectTarget(null), "/dashboard")
})

test("nameValidation and validateUserCredentials validate user inputs strictly", () => {
  assert.equal(getNameValidationError("", false), "")
  assert.equal(getNameValidationError("", true), "Enter your name.")
  assert.equal(getNameValidationError("Alex.9", true), "")
  assert.match(getNameValidationError("Alex Smith", true), /letters, numbers/)

  const user = validateUserCredentials({
    _id: "65f1a2b3c4d5e6f7a8b9c0d1",
    username: " Alex.9 ",
    email: " ALEX@EXAMPLE.COM ",
    role: "user",
  })
  assert.deepEqual(user, {
    _id: "65f1a2b3c4d5e6f7a8b9c0d1",
    username: "Alex.9",
    email: "alex@example.com",
    role: "user",
  })

  assert.throws(() => validateUserCredentials({ email: "a@b.com" }))
})

test("api URL helpers support same-origin Vercel rewrites and external backend origins", () => {
  assert.equal(getApiBaseUrl(""), "")
  assert.equal(getApiBaseUrl("https://api.example.com/"), "https://api.example.com")
  assert.equal(apiUrl("/api/auth/me", ""), "/api/auth/me")
  assert.equal(
    apiUrl("api/auth/get_fixtures", "https://api.example.com/"),
    "https://api.example.com/api/auth/get_fixtures",
  )
  assert.equal(getSocketUrl("", ""), undefined)
  assert.equal(
    getSocketUrl("", "https://api.example.com/"),
    "https://api.example.com",
  )
  assert.equal(
    getSocketUrl("https://ws.example.com/", "https://api.example.com/"),
    "https://ws.example.com",
  )
  assert.equal(isLiveSocketsEnabled("false"), false)
  assert.equal(isLiveSocketsEnabled(undefined), true)
})
