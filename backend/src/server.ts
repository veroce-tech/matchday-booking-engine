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
import authRoutes from "./routes/authRoutes.js"
import { initializeSeatReservations } from "./realtime/seatReservations.js"
import { getJwtSecret } from "./utils/auth.js"

dotenv.config()

const app = express()

const portValue = process.env.PORT ?? "5000"
const port = Number(portValue)
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.")
}

const clientUrl = new URL(
  process.env.CLIENT_URL || "http://localhost:5173",
)
const backendUrl = new URL(
  process.env.BACKEND_URL || `http://localhost:${port}`,
)
const allowedOrigins = new Set([clientUrl.origin, backendUrl.origin])
const server = createServer(app)
initializeSeatReservations(server, clientUrl.origin)

app.use(securityHeaders)
app.use(
  cors({
    origin: clientUrl.origin,
    credentials: true,
  }),
)
app.use(express.json({ limit: "16kb" }))
app.use(express.urlencoded({ extended: false, limit: "16kb" }))
app.use(cookieParser())

app.use("/api", createSameOriginGuard(allowedOrigins))
app.use("/api/auth", authRoutes)
app.use(errorHandler)

const startServer = async () => {
  getJwtSecret()
  await connectDB()

  server.listen(port, () => {
    console.log(`Server is listening on port ${port}.`)
  })
}

startServer().catch((error) => {
  console.error("Failed to start server:", error)
  process.exit(1)
})
