import type { RequestHandler } from "express"

interface RateLimitOptions {
  windowMs: number
  limit: number
  message: string
}

interface RequestBucket {
  count: number
  resetAt: number
}

const MAX_TRACKED_CLIENTS = 20_000
const RATE_LIMIT_CLEANUP_INTERVAL_MS = 60_000

export const createRateLimit = ({
  windowMs,
  limit,
  message,
}: RateLimitOptions): RequestHandler => {
  const buckets = new Map<string, RequestBucket>()
  const cleanupTimer = setInterval(() => {
    const now = Date.now()
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key)
    }
  }, RATE_LIMIT_CLEANUP_INTERVAL_MS)
  cleanupTimer.unref()

  return (req, res, next) => {
    const now = Date.now()
    const clientKey = req.ip || req.socket.remoteAddress || "unknown"
    let bucket = buckets.get(clientKey)
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && buckets.size >= MAX_TRACKED_CLIENTS) {
        for (const [key, entry] of buckets) {
          if (entry.resetAt <= now) buckets.delete(key)
        }
      }
      if (!bucket && buckets.size >= MAX_TRACKED_CLIENTS) {
        res.status(503).json({
          message:
            "Account services are temporarily busy. Please try again shortly.",
        })
        return
      }
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(clientKey, bucket)
    }

    const remaining = Math.max(0, limit - bucket.count - 1)
    const resetInSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
    res.setHeader("RateLimit-Limit", limit)
    res.setHeader("RateLimit-Remaining", remaining)
    res.setHeader("RateLimit-Reset", resetInSeconds)

    if (bucket.count >= limit) {
      res.setHeader("Retry-After", resetInSeconds)
      res.status(429).json({ message })
      return
    }

    bucket.count += 1
    next()
  }
}

export const accountRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  message:
    "Too many account requests have been made from this connection. Please wait before trying again.",
})

export const apiRateLimit = createRateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 300,
  message:
    "Too many requests have been made. Please wait before trying again.",
})

export const passwordResetRequestRateLimit = createRateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 4,
  message:
    "Too many password-reset requests have been made. Please wait before requesting another link.",
})

export const passwordResetCompleteRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message:
    "Too many password-reset attempts have been made. Please wait before trying again.",
})

export const bookingRateLimit = createRateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  message:
    "Too many reservation attempts have been made. Please wait before trying again.",
})

export const fixtureMutationRateLimit = createRateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  message:
    "Too many schedule updates have been made. Please wait before trying again.",
})
