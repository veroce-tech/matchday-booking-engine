import cookieParser from "cookie-parser"
import cors from "cors"
import dotenv from "dotenv"
import express from "express"
import { createServer } from "node:http"
import { Server } from "socket.io"
import { connectDB } from "./config/db.js"
import { errorHandler } from "./middleware/errorHandler.js"
import authRoutes from "./routes/authRoutes.js"

dotenv.config()

const app = express()

const portValue = process.env.PORT ?? "5000"
const port = Number(portValue)
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.")
}

const clientUrl = process.env.CLIENT_URL || "http://localhost:5173"
const server = createServer(app)

export const io = new Server(server, {
  cors: {
    origin: clientUrl,
    credentials: true,
  },
})

app.use(
  cors({
    origin: clientUrl,
    credentials: true,
  }),
)
app.use(express.json({ limit: "16kb" }))
app.use(express.urlencoded({ extended: false, limit: "16kb" }))
app.use(cookieParser())

app.use("/api/auth", authRoutes)
app.use(errorHandler)

// Real-time seat reservation events
io.on("connection", (socket) => {
  console.log(`Client connected: ${socket.id}`)

  socket.on("join:match", (matchId: string) => {
    socket.join(matchId)
  })

  socket.on("seat:select", ({ matchId, seatId, userId }) => {
    socket.to(matchId).emit("seat:locked", { seatId, lockedBy: userId })
  })

  socket.on("seat:deselect", ({ matchId, seatId }) => {
    socket.to(matchId).emit("seat:unlocked", { seatId })
  })

  socket.on("disconnect", () => {
    console.log(`Client disconnected: ${socket.id}`)
  })
})

const startServer = async () => {
  await connectDB()

  server.listen(port, () => {
    console.log(`Server is listening on port ${port}.`)
  })
}

startServer().catch((error) => {
  console.error("Failed to start server:", error)
  process.exit(1)
})
