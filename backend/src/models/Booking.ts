import { Document, Schema, Types, model } from "mongoose"

export type BookingCategory = "pitch-side" | "lower-tier" | "upper-tier"
export type BookingStatus = "pending" | "confirmed" | "cancelled" | "failed"
export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "cancelled"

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
  idempotencyKey?: string
  requestHash?: string
  status: BookingStatus
  paymentStatus: PaymentStatus
  paymentProvider?: "safepay"
  paymentCurrency: "USD"
  safepayTracker?: string
  safepayToken?: string
  safepayReference?: string
  paymentOrderRef?: string
  paymentMethod?: string
  paidAt?: Date
  processedWebhookEvents: string[]
  cancelledAt?: Date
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
    fixtureSnapshot: { type: bookingFixtureSnapshotSchema },
    category: {
      type: String,
      enum: ["pitch-side", "lower-tier", "upper-tier"],
      required: true,
    },
    seats: {
      type: [{ type: String, match: /^[A-E][1-8]$/ }],
      required: true,
      validate: [
        (value: string[]) =>
          value.length > 0 &&
          value.length <= 6 &&
          new Set(value).size === value.length,
      ],
    },
    unitPriceCents: { type: Number, required: true, min: 1, max: 10 },
    totalCents: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
    },
    idempotencyKey: { type: String, minlength: 16, maxlength: 128 },
    requestHash: { type: String, match: /^[a-f\d]{64}$/ },
    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "failed"],
      default: "confirmed",
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "pending", "paid", "failed", "refunded", "cancelled"],
      default: "unpaid",
      required: true,
    },
    paymentProvider: { type: String, enum: ["safepay"] },
    paymentCurrency: {
      type: String,
      enum: ["USD"],
      default: "USD",
      required: true,
    },
    safepayTracker: { type: String, maxlength: 128 },
    safepayToken: { type: String, maxlength: 256 },
    safepayReference: { type: String, maxlength: 128 },
    paymentOrderRef: { type: String, maxlength: 128 },
    paymentMethod: { type: String, maxlength: 64 },
    paidAt: { type: Date },
    processedWebhookEvents: { type: [String], default: [] },
    cancelledAt: { type: Date },
  },
  { timestamps: true },
)

bookingSchema.pre("validate", function () {
  if (this.totalCents !== this.unitPriceCents * this.seats.length) {
    this.invalidate(
      "totalCents",
      "The reservation total must match its seat count and price.",
    )
  }
})

bookingSchema.index({ fixture: 1, createdAt: -1 })
bookingSchema.index({ user: 1, createdAt: -1, _id: -1 })
bookingSchema.index(
  { user: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
)
bookingSchema.index(
  { safepayTracker: 1 },
  {
    unique: true,
    partialFilterExpression: { safepayTracker: { $type: "string" } },
  },
)

export const Booking = model<IBooking>("Booking", bookingSchema)
