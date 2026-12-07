import assert from "node:assert/strict"
import test from "node:test"
import { Types } from "mongoose"
import { Booking } from "../src/models/Booking.js"
import { CATEGORY_PRICES } from "../src/utils/bookingPricing.js"

test("every seating category costs no more than ten cents per seat", () => {
  assert.deepEqual(CATEGORY_PRICES, {
    "pitch-side": 10,
    "lower-tier": 8,
    "upper-tier": 5,
  })

  const prices = Object.values(CATEGORY_PRICES)

  assert.equal(prices.length, 3)
  assert.ok(
    prices.every(
      (price) => Number.isInteger(price) && price > 0 && price <= 10,
    ),
  )
})

test("booking records enforce the ten-cent seat-price and sixty-cent total limits", async () => {
  const booking = new Booking({
    user: new Types.ObjectId(),
    fixture: new Types.ObjectId(),
    fixtureSnapshot: {
      competition: "Premier League",
      home: "Arsenal",
      away: "Chelsea",
      date: new Date("2030-01-10T00:00:00.000Z"),
      time: "08:00",
      venue: "Wembley Stadium",
    },
    category: "pitch-side",
    seats: ["A1", "A2", "A3", "A4", "A5", "A6"],
    unitPriceCents: 11,
    totalCents: 66,
  })

  await assert.rejects(booking.validate(), (error: unknown) => {
    if (
      typeof error !== "object" ||
      error === null ||
      !("errors" in error)
    ) {
      return false
    }

    const errors = error.errors
    return (
      typeof errors === "object" &&
      errors !== null &&
      "unitPriceCents" in errors &&
      "totalCents" in errors
    )
  })
})

test("the price ceiling allows six ten-cent seats and preserves fixture details", async () => {
  const booking = new Booking({
    user: new Types.ObjectId(),
    fixture: new Types.ObjectId(),
    fixtureSnapshot: {
      competition: "Premier League",
      home: "Arsenal",
      away: "Chelsea",
      date: new Date("2030-01-10T00:00:00.000Z"),
      time: "08:00",
      venue: "Wembley Stadium",
    },
    category: "pitch-side",
    seats: ["A1", "A2", "A3", "A4", "A5", "A6"],
    unitPriceCents: 10,
    totalCents: 60,
  })

  await booking.validate()
  assert.equal(booking.fixtureSnapshot?.venue, "Wembley Stadium")
})
