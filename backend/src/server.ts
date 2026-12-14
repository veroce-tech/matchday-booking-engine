import cookieParser from "cookie-parser"
import cors from "cors"
import dotenv from "dotenv"
import express from "express"
import { createServer } from "node:http"
import { connectDB } from "./config/db.js"
import { errorHandler } from "./middleware/errorHandler.js"
import {
  createSameOriginGuard,
  securityHeaders,
} from "./middleware/securityHeaders.js"
import { handleSafepayWebhook } from "./controllers/paymentController.js"
import { initializeSeatReservations } from "./realtime/seatReservations.js"
import authRoutes from "./routes/authRoutes.js"
import { getJwtSecret } from "./utils/auth.js"
import { getSafepayConfig } from "./utils/safepay.js"

dotenv.config()

const app = express()

const portValue = process.env.PORT ?? "5000"
const port = Number(portValue)
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.")
}

const buildAllowedOrigins = (urls: URL[]): Set<string> => {
  const origins = new Set<string>()
  for (const url of urls) {
    origins.add(url.origin)
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      const loopback = new URL(url.origin)
      loopback.hostname =
        url.hostname === "localhost" ? "127.0.0.1" : "localhost"
      origins.add(loopback.origin)
    }
  }
  return origins
}

const clientUrl = new URL(process.env.CLIENT_URL || "http://localhost:5173")
const backendUrl = new URL(
  process.env.BACKEND_URL || `http://localhost:${port}`,
)
const allowedOrigins = buildAllowedOrigins([clientUrl, backendUrl])
const server = createServer(app)
initializeSeatReservations(server, allowedOrigins)

app.use(securityHeaders)
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, !origin || allowedOrigins.has(origin))
    },
    credentials: true,
  }),
)
// Capture raw body before express.json() so Safepay HMAC webhook signatures verify exactly.
app.post(
  "/api/webhooks/safepay",
  express.raw({ type: "application/json", limit: "64kb" }),
  handleSafepayWebhook,
)
app.use(express.json({ limit: "16kb" }))
app.use(express.urlencoded({ extended: false, limit: "16kb" }))
app.use(cookieParser())

app.use("/api", createSameOriginGuard(allowedOrigins))
app.use("/api/auth", authRoutes)
app.use(errorHandler)

const startServer = async () => {
  getJwtSecret()
  getSafepayConfig()
  await connectDB()

  server.listen(port, () => {
    console.log(`Server is listening on port ${port}.`)
  })
}

startServer().catch((error) => {
  console.error("Failed to start server:", error)
  process.exit(1)
})
