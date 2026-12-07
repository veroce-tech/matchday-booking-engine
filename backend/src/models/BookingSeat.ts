import { Document, Schema, Types, model } from "mongoose"

export interface IBookingSeat extends Document {
  fixture: Types.ObjectId
  booking: Types.ObjectId
  user: Types.ObjectId
  seat: string
  createdAt: Date
  updatedAt: Date
}

const bookingSeatSchema = new Schema<IBookingSeat>(
  {
    fixture: {
      type: Schema.Types.ObjectId,
      ref: "Fixture",
      required: true,
    },
    booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    seat: {
      type: String,
      required: true,
      match: /^[A-E][1-8]$/,
    },
  },
  { timestamps: true },
)

bookingSeatSchema.index({ fixture: 1, seat: 1 }, { unique: true })
bookingSeatSchema.index({ booking: 1 })

export const BookingSeat = model<IBookingSeat>("BookingSeat", bookingSeatSchema)
