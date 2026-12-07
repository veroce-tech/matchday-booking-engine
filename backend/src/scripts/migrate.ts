import dotenv from "dotenv"
import mongoose from "mongoose"
import { fileURLToPath } from "node:url"
import { connectDB } from "../config/db.js"
import { runMigrations } from "../migrations/runMigrations.js"

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) })

try {
  await connectDB()
  await runMigrations()
} catch (error) {
  console.error("Database migrations failed:", error)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
