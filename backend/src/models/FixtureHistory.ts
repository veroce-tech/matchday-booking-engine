import { Document, Schema, Types, model } from "mongoose"

export interface IFixtureHistory extends Document {
  fixtureId: Types.ObjectId
  competition: string
  home: string
  away: string
  date: Date
  time: string
  venue: string
  editedAt?: Date
  isDeleted: boolean
  deletedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const fixtureHistorySchema = new Schema<IFixtureHistory>(
  {
    fixtureId: {
      type: Schema.Types.ObjectId,
      required: true,
      unique: true,
    },
    competition: { type: String, required: true },
    home: { type: String, required: true },
    away: { type: String, required: true },
    date: { type: Date, required: true },
    time: { type: String, required: true },
    venue: { type: String, required: true },
    editedAt: { type: Date },
    isDeleted: { type: Boolean, default: false, required: true },
    deletedAt: { type: Date },
  },
  { timestamps: true },
)

fixtureHistorySchema.index({ date: 1, time: 1 })

export const FixtureHistory = model<IFixtureHistory>(
  "FixtureHistory",
  fixtureHistorySchema,
)
