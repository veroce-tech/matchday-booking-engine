import type { RequestHandler } from "express"
import { AUTH_COOKIE_NAME } from "../utils/auth.js"

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("X-Frame-Options", "DENY")
  res.setHeader("Referrer-Policy", "no-referrer")
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com",
  )

  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    )
  }

  next()
}

export const createSameOriginGuard = (
  allowedOrigins: ReadonlySet<string>,
): RequestHandler => (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next()
    return
  }

  const origin = req.get("Origin")
  const hasAuthenticationCookie =
    typeof req.cookies?.[AUTH_COOKIE_NAME] === "string"
  if (
    (origin && !allowedOrigins.has(origin)) ||
    (!origin && hasAuthenticationCookie)
  ) {
    res.status(403).json({
      message: "This request origin is not permitted.",
    })
    return
  }

  next()
}
