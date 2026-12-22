import dotenv from "dotenv"
import mongoose from "mongoose"
import { createServer } from "node:http"
import { fileURLToPath } from "node:url"
import { createApp } from "./app.js"
import { connectDB } from "./config/db.js"
import { releaseExpiredPendingCheckouts } from "./controllers/paymentController.js"
import {
  closeSeatReservations,
  initializeSeatReservations,
} from "./realtime/seatReservations.js"
import { getJwtSecret } from "./utils/auth.js"
import { getSafepayConfig } from "./utils/safepay.js"
import { resolveAllowedOrigins } from "./utils/urls.js"

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) })

const portValue = process.env.PORT ?? "5000"
const port = Number(portValue)
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.")
}

const allowedOrigins = resolveAllowedOrigins(port)
const app = createApp({ allowedOrigins })
const server = createServer(app)
initializeSeatReservations(server, allowedOrigins)

const PENDING_SWEEP_INTERVAL_MS = 5 * 60 * 1000
let pendingSweepTimer: ReturnType<typeof setInterval> | null = null
let shuttingDown = false

const shutdownServer = async (signal: string) => {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`Received ${signal}; shutting down gracefully.`)

  if (pendingSweepTimer) {
    clearInterval(pendingSweepTimer)
    pendingSweepTimer = null
  }

  const forceExitTimer = setTimeout(() => {
    console.error("Forced shutdown after graceful timeout elapsed.")
    process.exit(1)
  }, 10_000)
  forceExitTimer.unref()

  try {
    await closeSeatReservations()
    await new Promise<void>((resolve, reject) => {
      if (!server.listening) {
        resolve()
        return
      }
      server.close((error) => (error ? reject(error) : resolve()))
    })
    await mongoose.disconnect()
    clearTimeout(forceExitTimer)
    process.exit(0)
  } catch (error) {
    console.error("Graceful shutdown error:", error)
    process.exit(1)
  }
}

process.on("SIGINT", () => {
  void shutdownServer("SIGINT")
})
process.on("SIGTERM", () => {
  void shutdownServer("SIGTERM")
})

const startServer = async () => {
  getJwtSecret()
  getSafepayConfig()
  await connectDB()

  pendingSweepTimer = setInterval(() => {
    void releaseExpiredPendingCheckouts().catch((error) => {
      console.error("Pending checkout sweeper error:", error)
    })
  }, PENDING_SWEEP_INTERVAL_MS)
  pendingSweepTimer.unref()

  server.listen(port, () => {
    console.log(`Server is listening on port ${port}.`)
  })
}

startServer().catch((error) => {
  console.error("Failed to start server:", error)
  process.exit(1)
})
