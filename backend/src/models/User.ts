import { Document, Schema, model } from "mongoose"

export type UserRole = "user" | "admin"

export interface IUser extends Document {
  username: string
  email: string
  passwordHash: string
  role: UserRole
  adminApproved?: boolean
  adminApprovalTokenHash?: string
  adminApprovalExpiresAt?: Date
  passwordResetTokenHash?: string
  passwordResetExpiresAt?: Date
  authVersion: number
  createdAt: Date
  updatedAt: Date
}

const userSchema = new Schema<IUser>(
  {
    username: { type: String, required: true, trim: true, maxlength: 64 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["user", "admin"], required: true },
    adminApproved: { type: Boolean, select: false },
    adminApprovalTokenHash: { type: String, select: false },
    adminApprovalExpiresAt: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    authVersion: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
)

export const User = model<IUser>("User", userSchema)
