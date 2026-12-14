import mongoose from "mongoose"
import { Booking } from "../models/Booking.js"
import { BookingSeat } from "../models/BookingSeat.js"
import { Fixture } from "../models/Fixtures.js"
import { FixtureHistory } from "../models/FixtureHistory.js"
import { User } from "../models/User.js"

interface MigrationRecord {
  _id: string
  appliedAt: Date
}

interface SeatCollision {
  _id: { fixture: unknown; seat: string }
  bookingIds: unknown[]
}

interface OrphanedSoldSeat {
  _id: unknown
  seat: string
}

interface MissingSoldSeat {
  _id: unknown
  fixture: unknown
  seat: string
}

interface OrphanedBooking {
  _id: unknown
  fixture: unknown
}

interface DuplicateFixture {
  _id: Record<string, unknown>
  fixtureIds: unknown[]
}

const ensureNoDuplicateFixtures = async () => {
  const duplicates = await Fixture.aggregate<DuplicateFixture>([
    {
      $group: {
        _id: {
          competition: "$competition",
          home: "$home",
          away: "$away",
          date: "$date",
          time: "$time",
          venue: "$venue",
        },
        fixtureIds: { $push: "$_id" },
      },
    },
    { $match: { "fixtureIds.1": { $exists: true } } },
    { $limit: 5 },
  ])
  if (duplicates.length > 0) {
    const fixtures = duplicates
      .map(({ _id }) => JSON.stringify(_id))
      .join("; ")
    throw new Error(
      `Migration cannot create the unique fixture schedule index until duplicate fixtures are resolved: ${fixtures}.`,
    )
  }
}

const ensureNoOrphanedSoldSeats = async () => {
  const orphanedBookings = await Booking.aggregate<OrphanedBooking>([
    {
      $lookup: {
        from: Fixture.collection.name,
        localField: "fixture",
        foreignField: "_id",
        as: "matchingFixture",
      },
    },
    { $match: { matchingFixture: { $size: 0 } } },
    { $project: { _id: 1, fixture: 1 } },
    { $limit: 20 },
  ])
  if (orphanedBookings.length > 0) {
    const bookings = orphanedBookings
      .map(({ _id, fixture }) => `${String(_id)}->${String(fixture)}`)
      .join(", ")
    throw new Error(
      `Migration found reservations referencing missing fixtures. Restore or reconcile these records before continuing: ${bookings}.`,
    )
  }

  const orphanedSeats = await Fixture.aggregate<OrphanedSoldSeat>([
    { $unwind: "$soldSeats" },
    {
      $lookup: {
        from: Booking.collection.name,
        let: { fixtureId: "$_id", seatId: "$soldSeats" },
        pipeline: [
          {
            $match: {
              status: "confirmed",
              $expr: {
                $and: [
                  { $eq: ["$fixture", "$$fixtureId"] },
                  { $in: ["$$seatId", { $ifNull: ["$seats", []] }] },
                ],
              },
            },
          },
          { $limit: 1 },
        ],
        as: "matchingBookings",
      },
    },
    { $match: { matchingBookings: { $size: 0 } } },
    { $project: { _id: 1, seat: "$soldSeats" } },
    { $limit: 20 },
  ])
  if (orphanedSeats.length > 0) {
    const seats = orphanedSeats
      .map(({ _id, seat }) => `${String(_id)}:${seat}`)
      .join(", ")
    throw new Error(
      `Migration found fixture seats with no confirmed reservation. Reconcile these records before continuing: ${seats}.`,
    )
  }

  const missingSoldSeats = await Booking.aggregate<MissingSoldSeat>([
    { $match: { status: "confirmed" } },
    { $unwind: "$seats" },
    {
      $lookup: {
        from: Fixture.collection.name,
        localField: "fixture",
        foreignField: "_id",
        as: "matchingFixture",
      },
    },
    { $unwind: "$matchingFixture" },
    {
      $match: {
        $expr: {
          $not: {
            $in: [
              "$seats",
              { $ifNull: ["$matchingFixture.soldSeats", []] },
            ],
          },
        },
      },
    },
    { $project: { _id: 1, fixture: 1, seat: "$seats" } },
    { $limit: 20 },
  ])
  if (missingSoldSeats.length > 0) {
    const seats = missingSoldSeats
      .map(({ fixture, seat }) => `${String(fixture)}:${seat}`)
      .join(", ")
    throw new Error(
      `Migration found confirmed reservations missing from fixture availability. Reconcile these records before continuing: ${seats}.`,
    )
  }
}

const backfillFixtureSnapshots = async () => {
  for await (const booking of Booking.find({
    $or: [
      { fixtureSnapshot: { $exists: false } },
      { fixtureSnapshot: null },
    ],
  })
    .select("_id fixture")
    .lean()
    .cursor()) {
    const fixture = await Fixture.findById(booking.fixture)
      .select("competition home away date time venue")
      .lean()
    if (!fixture) continue

    await Booking.updateOne(
      {
        _id: booking._id,
        $or: [
          { fixtureSnapshot: { $exists: false } },
          { fixtureSnapshot: null },
        ],
      },
      {
        $set: {
          fixtureSnapshot: {
            competition: fixture.competition,
            home: fixture.home,
            away: fixture.away,
            date: fixture.date,
            time: fixture.time,
            venue: fixture.venue,
          },
        },
      },
    )
  }
}

const backfillBookingSeats = async () => {
  await ensureNoOrphanedSoldSeats()
  const collisions = await Booking.aggregate<SeatCollision>([
    { $match: { status: "confirmed" } },
    { $unwind: "$seats" },
    {
      $group: {
        _id: { fixture: "$fixture", seat: "$seats" },
        bookingIds: { $addToSet: "$_id" },
      },
    },
    {
      $match: {
        $expr: { $gt: [{ $size: "$bookingIds" }, 1] },
      },
    },
    { $limit: 5 },
  ])
  if (collisions.length > 0) {
    const seats = collisions
      .map(({ _id }) => `${String(_id.fixture)}:${_id.seat}`)
      .join(", ")
    throw new Error(
      `Migration cannot create unique seat allocations; resolve existing duplicate bookings first: ${seats}.`,
    )
  }

  const batch: Parameters<typeof BookingSeat.bulkWrite>[0] = []
  const flushBatch = async () => {
    if (batch.length === 0) return
    await BookingSeat.bulkWrite(batch.splice(0, batch.length), {
      ordered: true,
    })
  }

  for await (const booking of Booking.find({ status: "confirmed" })
    .select("_id fixture user seats")
    .lean()
    .cursor()) {
    for (const seat of booking.seats) {
      batch.push({
        updateOne: {
          filter: { fixture: booking.fixture, seat },
          update: {
            $setOnInsert: {
              fixture: booking.fixture,
              booking: booking._id,
              user: booking.user,
              seat,
            },
          },
          upsert: true,
        },
      })
      if (batch.length >= 500) await flushBatch()
    }
  }
  await flushBatch()
}

const migrations = [
  {
    id: "001-booking-status-and-indexes",
    up: async () => {
      await Booking.collection.updateMany(
        { status: { $exists: false } },
        { $set: { status: "confirmed" } },
      )
      await ensureNoDuplicateFixtures()
      await backfillFixtureSnapshots()
      await backfillBookingSeats()
      await Promise.all([
        User.createIndexes(),
        Fixture.createIndexes(),
        FixtureHistory.createIndexes(),
        Booking.createIndexes(),
        BookingSeat.createIndexes(),
      ])
    },
  },
  {
    id: "002-safepay-payment-fields-and-indexes",
    up: async () => {
      await Booking.collection.updateMany(
        { paymentStatus: { $exists: false } },
        {
          $set: {
            paymentStatus: "unpaid",
            paymentCurrency: "USD",
            processedWebhookEvents: [],
          },
        },
      )
      await Booking.createIndexes()
    },
  },
  {
    id: "003-fixture-history-and-payment-ref-indexes",
    up: async () => {
      await Promise.all([
        FixtureHistory.createIndexes(),
        Booking.createIndexes(),
      ])
    },
  },
] as const

export const runMigrations = async () => {
  const collection =
    mongoose.connection.collection<MigrationRecord>("_schema_migrations")

  for (const migration of migrations) {
    const applied = await collection.findOne({ _id: migration.id })
    if (applied) continue

    await migration.up()
    await collection.insertOne({
      _id: migration.id,
      appliedAt: new Date(),
    })
    console.log(`Applied database migration ${migration.id}.`)
  }
}
