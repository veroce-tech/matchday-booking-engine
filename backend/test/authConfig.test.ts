import assert from "node:assert/strict"
import test from "node:test"
import jwt from "jsonwebtoken"
import type { Response } from "express"
import {
  AUTH_COOKIE_NAME,
  clearAuthCookie,
  createAdminApprovalToken,
  createAuthToken,
  getJwtSecret,
  hashAdminApprovalToken,
  isPrivilegedAdminEmail,
  setAuthCookie,
} from "../src/utils/auth.js"

test("rejects missing, short, and placeholder JWT secrets", () => {
  const previousSecret = process.env.JWT_SECRET
  try {
    delete process.env.JWT_SECRET
    assert.throws(getJwtSecret, /JWT_SECRET must be/)

    process.env.JWT_SECRET = "short"
    assert.throws(getJwtSecret, /JWT_SECRET must be/)

    process.env.JWT_SECRET = "replace-with-a-long-random-secret"
    assert.throws(getJwtSecret, /JWT_SECRET must be/)

    process.env.JWT_SECRET = "a".repeat(32)
    assert.equal(getJwtSecret(), "a".repeat(32))
  } finally {
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET
    } else {
      process.env.JWT_SECRET = previousSecret
    }
  }
})

test("normalizes privileged administrator email checks", () => {
  assert.equal(isPrivilegedAdminEmail("veroce.tech@gmail.com"), true)
  assert.equal(isPrivilegedAdminEmail("  ARCHON.ENG@GMAIL.COM "), true)
  assert.equal(isPrivilegedAdminEmail("guest@example.com"), false)
})

test("creates and signs auth tokens and admin approval hashes", () => {
  const previousSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = "b".repeat(48)
  try {
    const token = createAuthToken("65f1a2b3c4d5e6f7a8b9c0d1", "user", 2)
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    })
    assert.equal(typeof decoded, "object")
    if (typeof decoded === "object" && decoded !== null) {
      assert.equal(decoded.userId, "65f1a2b3c4d5e6f7a8b9c0d1")
      assert.equal(decoded.role, "user")
      assert.equal(decoded.authVersion, 2)
    }

    const approval = createAdminApprovalToken()
    assert.match(approval.token, /^[a-f\d]{64}$/)
    assert.equal(hashAdminApprovalToken(approval.token), approval.tokenHash)
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousSecret
  }
})

test("sets and clears the authentication cookie with expected attributes", () => {
  const calls: Array<{ action: string; name: string; value?: string }> = []
  const mockRes = {
    cookie: (name: string, value: string) => {
      calls.push({ action: "set", name, value })
    },
    clearCookie: (name: string) => {
      calls.push({ action: "clear", name })
    },
  } as unknown as Response

  setAuthCookie(mockRes, "jwt-token-value")
  clearAuthCookie(mockRes)

  assert.deepEqual(calls, [
    { action: "set", name: AUTH_COOKIE_NAME, value: "jwt-token-value" },
    { action: "clear", name: AUTH_COOKIE_NAME },
  ])
})
