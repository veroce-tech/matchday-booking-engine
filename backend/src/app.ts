import cookieParser from "cookie-parser"
import cors from "cors"
import dotenv from "dotenv"
import express from "express"
import mongoose from "mongoose"
import { fileURLToPath } from "node:url"
import { handleSafepayWebhook } from "./controllers/paymentController.js"
import { errorHandler } from "./middleware/errorHandler.js"
import {
  createSameOriginGuard,
  securityHeaders,
} from "./middleware/securityHeaders.js"
import authRoutes from "./routes/authRoutes.js"
import { resolveAllowedOrigins } from "./utils/urls.js"

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) })

export const parseTrustProxy = (
  raw: string | undefined,
): boolean | number | string => {
  if (!raw || !raw.trim()) {
    return process.env.NETLIFY === "true" || process.env.VERCEL === "1"
      ? 1
      : false
  }
  const value = raw.trim()
  if (value === "true") return true
  if (value === "false") return false
  const numeric = Number(value)
  if (Number.isInteger(numeric) && numeric >= 0) return numeric
  return value
}

export interface CreateAppOptions {
  allowedOrigins?: Set<string>
  ensureDatabase?: () => Promise<void>
}

export const createApp = (options: CreateAppOptions = {}) => {
  const app = express()
  app.disable("x-powered-by")

  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY)
  if (trustProxy !== false) {
    app.set("trust proxy", trustProxy)
  }

  const allowedOrigins = options.allowedOrigins ?? resolveAllowedOrigins()

  app.use(securityHeaders)
  app.get("/healthz", async (_req, res) => {
    if (options.ensureDatabase && mongoose.connection.readyState !== 1) {
      try {
        await options.ensureDatabase()
      } catch (error) {
        console.error("Healthcheck database connection error:", error)
      }
    }
    const databaseReady = mongoose.connection.readyState === 1
    res.status(databaseReady ? 200 : 503).json({
      ok: databaseReady,
      database: databaseReady ? "connected" : "disconnected",
    })
  })
  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, !origin || allowedOrigins.has(origin))
      },
      credentials: true,
    }),
  )

  if (options.ensureDatabase) {
    const ensureDatabase = options.ensureDatabase
    app.use("/api", (_req, _res, next) => {
      void ensureDatabase().then(() => next(), next)
    })
  }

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

  return app
}
