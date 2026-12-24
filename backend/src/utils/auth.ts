import type { Response } from "express"
import jwt from "jsonwebtoken"
import { createHash, randomBytes } from "node:crypto"
import type { UserRole } from "../models/User.js"

export const AUTH_COOKIE_NAME = "token"
export const AUTH_TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
export const AUTH_TOKEN_TTL_SECONDS = AUTH_TOKEN_MAX_AGE_MS / 1000
export const ADMIN_APPROVAL_TTL_MS = 24 * 60 * 60 * 1000

const authCookieOptions = () => {
  const sameSiteRaw = process.env.COOKIE_SAME_SITE?.trim().toLowerCase()
  const sameSite = sameSiteRaw === "none" ? ("none" as const) : ("lax" as const)
  const isHostedRuntime =
    process.env.NODE_ENV === "production" ||
    process.env.NETLIFY === "true" ||
    process.env.VERCEL === "1"
  const secure =
    sameSite === "none"
      ? true
      : process.env.COOKIE_SECURE === "false"
        ? false
        : isHostedRuntime

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
  }
}

const PRIVILEGED_ADMIN_EMAILS = new Set([
  "veroce.tech@gmail.com",
  "archon.eng@gmail.com",
])

export const isPrivilegedAdminEmail = (email: string) =>
  PRIVILEGED_ADMIN_EMAILS.has(email.trim().toLowerCase())

export const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET
  if (
    !secret ||
    Buffer.byteLength(secret, "utf8") < 32 ||
    /^(replace-with|change-me|your-secret)/i.test(secret)
  ) {
    throw new Error(
      "JWT_SECRET must be a non-placeholder value of at least 32 bytes. Generate one with `openssl rand -base64 48`.",
    )
  }
  return secret
}

export const createAuthToken = (
  userId: string,
  role: UserRole,
  authVersion = 0,
) =>
  jwt.sign({ userId, role, authVersion }, getJwtSecret(), {
    expiresIn: AUTH_TOKEN_TTL_SECONDS,
    algorithm: "HS256",
  })

export const setAuthCookie = (res: Response, token: string) => {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...authCookieOptions(),
    maxAge: AUTH_TOKEN_MAX_AGE_MS,
  })
}

export const clearAuthCookie = (res: Response) => {
  res.clearCookie(AUTH_COOKIE_NAME, authCookieOptions())
}

export const createAdminApprovalToken = () => {
  const token = randomBytes(32).toString("hex")
  const tokenHash = createHash("sha256").update(token).digest("hex")
  return { token, tokenHash }
}

export const hashAdminApprovalToken = (token: string) =>
  createHash("sha256").update(token).digest("hex")
