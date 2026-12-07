import { Document, Schema, Types, model } from "mongoose"

export type BookingCategory = "pitch-side" | "lower-tier" | "upper-tier"

export interface IBookingFixtureSnapshot {
  competition: string
  home: string
  away: string
  date: Date
  time: string
  venue: string
}

export interface IBooking extends Document {
  user: Types.ObjectId
  fixture: Types.ObjectId
  fixtureSnapshot?: IBookingFixtureSnapshot
  category: BookingCategory
  seats: string[]
  unitPriceCents: number
  totalCents: number
  status: "confirmed"
  createdAt: Date
  updatedAt: Date
}

const bookingFixtureSnapshotSchema = new Schema<IBookingFixtureSnapshot>(
  {
    competition: { type: String, required: true },
    home: { type: String, required: true },
    away: { type: String, required: true },
    date: { type: Date, required: true },
    time: { type: String, required: true },
    venue: { type: String, required: true },
  },
  { _id: false },
)

const bookingSchema = new Schema<IBooking>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    fixture: { type: Schema.Types.ObjectId, ref: "Fixture", required: true },
    fixtureSnapshot: {
      type: bookingFixtureSnapshotSchema,
      required: true,
    },
    category: {
      type: String,
      enum: ["pitch-side", "lower-tier", "upper-tier"],
      required: true,
    },
    seats: {
      type: [String],
      required: true,
      validate: [(value: string[]) => value.length > 0 && value.length <= 6],
    },
    unitPriceCents: { type: Number, required: true, min: 1, max: 10 },
    totalCents: { type: Number, required: true, min: 1, max: 60 },
    status: { type: String, enum: ["confirmed"], default: "confirmed" },
  },
  { timestamps: true },
)

bookingSchema.index({ fixture: 1, createdAt: -1 })
bookingSchema.index({ user: 1, createdAt: -1 })

export const Booking = model<IBooking>("Booking", bookingSchema)
