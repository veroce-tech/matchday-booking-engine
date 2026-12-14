import assert from "node:assert/strict"
import test from "node:test"
import type { NextFunction, Request, Response } from "express"
import { authenticate, requireAdmin } from "../src/middleware/authentication.js"
import { errorHandler } from "../src/middleware/errorHandler.js"
import {
  createSameOriginGuard,
  securityHeaders,
} from "../src/middleware/securityHeaders.js"
import { User } from "../src/models/User.js"
import { AUTH_COOKIE_NAME, createAuthToken } from "../src/utils/auth.js"

const createMockResponse = () => {
  const headers = new Map<string, string>()
  let statusCode = 200
  let jsonBody: unknown
  let headersSent = false

  const res = {
    get headersSent() {
      return headersSent
    },
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value)
      return this
    },
    status(code: number) {
      statusCode = code
      return this
    },
    json(body: unknown) {
      jsonBody = body
      headersSent = true
      return this
    },
  } as unknown as Response

  return {
    res,
    getStatus: () => statusCode,
    getJson: () => jsonBody,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
  }
}

test("securityHeaders sets expected defensive headers and production HSTS", () => {
  const prevNodeEnv = process.env.NODE_ENV
  try {
    process.env.NODE_ENV = "production"
    const mock = createMockResponse()
    let nextCalled = false
    securityHeaders({} as Request, mock.res, () => {
      nextCalled = true
    })

    assert.equal(nextCalled, true)
    assert.equal(mock.getHeader("x-content-type-options"), "nosniff")
    assert.equal(mock.getHeader("x-frame-options"), "DENY")
    assert.equal(mock.getHeader("referrer-policy"), "no-referrer")
    assert.match(
      mock.getHeader("strict-transport-security") ?? "",
      /max-age=31536000/,
    )
  } finally {
    process.env.NODE_ENV = prevNodeEnv
  }
})

test("createSameOriginGuard permits safe methods and trusted origins while rejecting untrusted ones", () => {
  const allowedOrigins = new Set(["http://localhost:5173"])
  const guard = createSameOriginGuard(allowedOrigins)

  let nextCalled = false
  const getMock = createMockResponse()
  guard(
    { method: "GET", get: () => undefined, cookies: {} } as unknown as Request,
    getMock.res,
    () => {
      nextCalled = true
    },
  )
  assert.equal(nextCalled, true)

  const badOriginMock = createMockResponse()
  guard(
    {
      method: "POST",
      get: (name: string) =>
        name.toLowerCase() === "origin" ? "https://evil.example" : undefined,
      cookies: {},
    } as unknown as Request,
    badOriginMock.res,
    () => {},
  )
  assert.equal(badOriginMock.getStatus(), 403)

  const missingOriginWithCookie = createMockResponse()
  guard(
    {
      method: "POST",
      get: () => undefined,
      cookies: { [AUTH_COOKIE_NAME]: "jwt" },
    } as unknown as Request,
    missingOriginWithCookie.res,
    () => {},
  )
  assert.equal(missingOriginWithCookie.getStatus(), 403)

  nextCalled = false
  const validPost = createMockResponse()
  guard(
    {
      method: "POST",
      get: (name: string) =>
        name.toLowerCase() === "origin" ? "http://localhost:5173" : undefined,
      cookies: { [AUTH_COOKIE_NAME]: "jwt" },
    } as unknown as Request,
    validPost.res,
    () => {
      nextCalled = true
    },
  )
  assert.equal(nextCalled, true)
})

test("authenticate and requireAdmin enforce valid sessions, authVersion, and admin role", async (t) => {
  const prevSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = "c".repeat(48)

  try {
    const noCookie = createMockResponse()
    await authenticate(
      { cookies: {} } as unknown as Request,
      noCookie.res,
      (() => {}) as NextFunction,
    )
    assert.equal(noCookie.getStatus(), 401)

    const userId = "65f1a2b3c4d5e6f7a8b9c0d1"
    const token = createAuthToken(userId, "admin", 1)

    t.mock.method(User, "findById", () => ({
      select: async () => ({
        _id: { toString: () => userId },
        username: "Alex",
        email: "alex@example.com",
        role: "admin",
        authVersion: 2,
        adminApproved: true,
      }),
    }))

    const staleReq = {
      cookies: { [AUTH_COOKIE_NAME]: token },
    } as unknown as Request
    const staleRes = createMockResponse()
    await authenticate(staleReq, staleRes.res, (() => {}) as NextFunction)
    assert.equal(staleRes.getStatus(), 401)

    t.mock.restoreAll()
    t.mock.method(User, "findById", () => ({
      select: async () => ({
        _id: { toString: () => userId },
        username: "Alex",
        email: "alex@example.com",
        role: "admin",
        authVersion: 1,
        adminApproved: false,
      }),
    }))

    const unapprovedRes = createMockResponse()
    await authenticate(
      { cookies: { [AUTH_COOKIE_NAME]: token } } as unknown as Request,
      unapprovedRes.res,
      (() => {}) as NextFunction,
    )
    assert.equal(unapprovedRes.getStatus(), 403)

    t.mock.restoreAll()
    t.mock.method(User, "findById", () => ({
      select: async () => ({
        _id: { toString: () => userId },
        username: "Alex",
        email: "alex@example.com",
        role: "admin",
        authVersion: 1,
        adminApproved: true,
      }),
    }))

    const validReq = {
      cookies: { [AUTH_COOKIE_NAME]: token },
    } as unknown as Request
    const validRes = createMockResponse()
    let authedNext = false
    await authenticate(validReq, validRes.res, () => {
      authedNext = true
    })
    assert.equal(authedNext, true)
    assert.equal(validReq.auth?.userId, userId)
    assert.equal(validReq.auth?.role, "admin")

    let adminNext = false
    requireAdmin(validReq, createMockResponse().res, () => {
      adminNext = true
    })
    assert.equal(adminNext, true)

    const nonAdminRes = createMockResponse()
    requireAdmin(
      {
        auth: {
          userId,
          username: "Guest",
          email: "guest@example.com",
          role: "user",
        },
      } as unknown as Request,
      nonAdminRes.res,
      () => {},
    )
    assert.equal(nonAdminRes.getStatus(), 403)
  } finally {
    t.mock.restoreAll()
    if (prevSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = prevSecret
  }
})

test("errorHandler formats 4xx/5xx responses and passes through sent headers", () => {
  const serverMock = createMockResponse()
  errorHandler(
    new Error("Database internals"),
    {} as Request,
    serverMock.res,
    () => {},
  )
  assert.equal(serverMock.getStatus(), 500)
  assert.deepEqual(serverMock.getJson(), {
    message: "We could not complete your request. Please try again shortly.",
  })

  const clientMock = createMockResponse()
  errorHandler(
    Object.assign(new Error("Too large"), { status: 413 }),
    {} as Request,
    clientMock.res,
    () => {},
  )
  assert.equal(clientMock.getStatus(), 413)

  const sentMock = createMockResponse()
  sentMock.res.json({ ok: true })
  let delegatedError: unknown
  const err = new Error("late error")
  errorHandler(err, {} as Request, sentMock.res, (passed) => {
    delegatedError = passed
  })
  assert.equal(delegatedError, err)
})
