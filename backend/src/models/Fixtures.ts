import { Document, Schema, model } from "mongoose"

export interface IFixture extends Document {
  competition: string
  home: string
  away: string
  date: Date
  time: string
  venue: string
  soldSeats: string[]
  seatLockVersion: number
  lastEditedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const fixtureSchema = new Schema<IFixture>(
  {
    competition: { type: String, required: true },
    home: { type: String, required: true },
    away: { type: String, required: true },
    date: { type: Date, required: true },
    time: { type: String, required: true },
    venue: { type: String, required: true },
    soldSeats: {
      type: [String],
      default: [],
      validate: [
        (seats: string[]) =>
          seats.every((seat) => /^[A-E][1-8]$/.test(seat)) &&
          new Set(seats).size === seats.length,
        "Fixture seats must be unique valid seat identifiers.",
      ],
    },
    seatLockVersion: { type: Number, default: 0, min: 0, select: false },
    lastEditedAt: { type: Date },
  },
  { timestamps: true },
)

fixtureSchema.index(
  { competition: 1, home: 1, away: 1, date: 1, time: 1, venue: 1 },
  { unique: true },
)
fixtureSchema.index({ date: 1, time: 1 })

export const Fixture = model<IFixture>("Fixture", fixtureSchema)
