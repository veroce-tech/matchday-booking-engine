import assert from "node:assert/strict"
import test from "node:test"
import type { Request, Response } from "express"
import mongoose from "mongoose"
import {
  changePassword,
  completeAdminApproval,
  completePasswordReset,
  getMe,
  logIn,
  logOut,
  requestPasswordReset,
  reviewAdminApproval,
  signUp,
  updateProfile,
} from "../src/controllers/authController.js"
import {
  cancelBooking,
  createBooking,
  getBookingDetails,
  getBookingHistory,
  getFixtureSeats,
} from "../src/controllers/bookingController.js"
import {
  deleteFixture,
  getFixtureHistory,
  getFixtures,
  newFixture,
  updateFixture,
} from "../src/controllers/fixtureController.js"
import {
  cancelPendingCheckout,
  completeLocalSandboxPayment,
  handleSafepayWebhook,
  releaseExpiredPendingCheckouts,
  verifySafepayPayment,
} from "../src/controllers/paymentController.js"
import { Booking } from "../src/models/Booking.js"
import { BookingSeat } from "../src/models/BookingSeat.js"
import { Fixture } from "../src/models/Fixtures.js"
import { FixtureHistory } from "../src/models/FixtureHistory.js"
import { User } from "../src/models/User.js"
import { hashPassword } from "../src/utils/password.js"
import { computeSafepaySignature } from "../src/utils/safepay.js"

const createMockRes = () => {
  let statusCode = 200
  let jsonBody: unknown
  let textBody: string | undefined
  const cookies: Array<{ action: string; name: string }> = []

  const res = {
    status(code: number) {
      statusCode = code
      return this
    },
    type() {
      return this
    },
    json(body: unknown) {
      jsonBody = body
      return this
    },
    send(body: string) {
      textBody = body
      return this
    },
    cookie(name: string) {
      cookies.push({ action: "set", name })
      return this
    },
    clearCookie(name: string) {
      cookies.push({ action: "clear", name })
      return this
    },
  } as unknown as Response

  return {
    res,
    getStatus: () => statusCode,
    getJson: () => jsonBody as Record<string, unknown> | undefined,
    getText: () => textBody,
    cookies,
  }
}

const createSessionStub = () => ({
  withTransaction: async <T>(fn: () => Promise<T>) => fn(),
  endSession: async () => {},
})

test("authController handles signup fallback name, login, getMe, logout, password changes, and admin approval pages", async (t) => {
  const prevSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = "d".repeat(48)

  try {
    const userId = "65f1a2b3c4d5e6f7a8b9c0d1"

    // getMe unauthenticated & authenticated
    const meUnauth = createMockRes()
    getMe({} as Request, meUnauth.res)
    assert.equal(meUnauth.getStatus(), 401)

    const meAuth = createMockRes()
    getMe(
      {
        auth: {
          userId,
          username: "Alex",
          email: "alex@example.com",
          role: "user",
        },
      } as Request,
      meAuth.res,
    )
    assert.equal(meAuth.getStatus(), 200)
    assert.deepEqual(meAuth.getJson(), {
      user: {
        _id: userId,
        username: "Alex",
        email: "alex@example.com",
        role: "user",
      },
    })

    // logOut clears cookie
    const outRes = createMockRes()
    logOut({} as Request, outRes.res)
    assert.equal(outRes.getStatus(), 200)
    assert.equal(outRes.cookies[0]?.action, "clear")

    // signUp sanitizes fallback username from email with '+' when username is empty
    t.mock.method(User, "findOne", async () => null)
    let createdPayload: Record<string, unknown> | undefined
    t.mock.method(User, "create", async (doc: Record<string, unknown>) => {
      createdPayload = doc
      return {
        _id: { toString: () => userId },
        username: doc.username,
        email: doc.email,
        role: doc.role,
        authVersion: 0,
      }
    })

    const signUpRes = createMockRes()
    await signUp(
      {
        body: {
          username: "",
          email: "alex+vip@example.com",
          password: "Password2026!",
          role: "user",
        },
      } as Request,
      signUpRes.res,
    )
    assert.equal(signUpRes.getStatus(), 201)
    assert.equal(createdPayload?.username, "alexvip")

    // logIn verifies password hash & sets cookie
    const passwordHash = await hashPassword("Password2026!")
    t.mock.restoreAll()
    t.mock.method(User, "findOne", () => ({
      select: async () => ({
        _id: { toString: () => userId },
        username: "Alex",
        email: "alex@example.com",
        passwordHash,
        role: "user",
        authVersion: 0,
      }),
    }))

    const loginRes = createMockRes()
    await logIn(
      {
        body: {
          email: "alex@example.com",
          password: "Password2026!",
          role: "user",
        },
      } as Request,
      loginRes.res,
    )
    assert.equal(loginRes.getStatus(), 200)
    assert.equal(loginRes.cookies[0]?.action, "set")

    // changePassword rejects wrong current password
    t.mock.restoreAll()
    t.mock.method(User, "findById", () => ({
      select: async () => ({
        _id: userId,
        passwordHash,
        authVersion: 0,
      }),
    }))
    const wrongPassRes = createMockRes()
    await changePassword(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        body: { currentPassword: "WrongPassword!", newPassword: "NewPassword2026!" },
      } as Request,
      wrongPassRes.res,
    )
    assert.equal(wrongPassRes.getStatus(), 400)

    // requestPasswordReset & completePasswordReset validation
    t.mock.restoreAll()
    t.mock.method(User, "findOneAndUpdate", () => ({
      select: async () => null,
    }))
    const resetReqRes = createMockRes()
    await requestPasswordReset(
      { body: { email: "alex@example.com" } } as Request,
      resetReqRes.res,
    )
    assert.equal(resetReqRes.getStatus(), 200)

    const resetBadToken = createMockRes()
    await completePasswordReset(
      { params: { token: "bad" }, body: { password: "NewPassword2026!" } } as unknown as Request,
      resetBadToken.res,
    )
    assert.equal(resetBadToken.getStatus(), 400)

    // reviewAdminApproval & completeAdminApproval
    const reviewInvalid = createMockRes()
    await reviewAdminApproval(
      { params: { token: "short" }, query: { action: "approve" } } as unknown as Request,
      reviewInvalid.res,
    )
    assert.equal(reviewInvalid.getStatus(), 400)

    t.mock.method(User, "findOneAndUpdate", async () => ({ _id: userId }))
    const approveRes = createMockRes()
    await completeAdminApproval(
      {
        params: { token: "a".repeat(64) },
        body: { action: "approve" },
      } as unknown as Request,
      approveRes.res,
    )
    assert.equal(approveRes.getStatus(), 200)
    assert.match(approveRes.getText() ?? "", /Administrator access approved/)

    // updateProfile blocks setting privileged email from non-admin account
    const profileRes = createMockRes()
    await updateProfile(
      {
        auth: {
          userId,
          username: "Alex",
          email: "alex@example.com",
          role: "user",
        },
        body: { username: "Alex", email: "veroce.tech@gmail.com" },
      } as Request,
      profileRes.res,
    )
    assert.equal(profileRes.getStatus(), 403)
  } finally {
    t.mock.restoreAll()
    if (prevSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = prevSecret
  }
})

test("fixtureController manages creation, updates, deletion guards, 12h retention filtering, and history deduplication", async (t) => {
  const fixtureId = "65f1a2b3c4d5e6f7a8b9c0d2"
  const expiredFixtureId = "65f1a2b3c4d5e6f7a8b9c0d8"
  const deletedFixtureId = "65f1a2b3c4d5e6f7a8b9c0d7"

  try {
    const activeKickoff = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
    const expiredKickoff = new Date(Date.now() - 20 * 60 * 60 * 1000)
    t.mock.method(Fixture, "find", () => ({
      sort: async () => [
        {
          _id: { toString: () => expiredFixtureId },
          competition: "Cup",
          home: "Old",
          away: "Match",
          date: expiredKickoff,
          time: "12:00",
          venue: "Old Ground",
        },
        {
          _id: { toString: () => fixtureId },
          competition: "Premier League",
          home: "Arsenal",
          away: "Chelsea",
          date: activeKickoff,
          time: "17:30",
          venue: "Wembley Stadium",
          lastEditedAt: new Date("2026-06-01T10:15:00.000Z"),
        },
      ],
    }))
    const listRes = createMockRes()
    await getFixtures({} as Request, listRes.res)
    assert.equal(listRes.getStatus(), 200)
    const listedFixtures = listRes.getJson()?.fixtures as Array<Record<string, unknown>>
    assert.equal(listedFixtures.length, 1)

    t.mock.method(FixtureHistory, "find", () => ({
      sort: async () => [
        {
          fixtureId: { toString: () => fixtureId },
          competition: "Premier League",
          home: "Arsenal",
          away: "Old Opponent",
          date: activeKickoff,
          time: "17:30",
          venue: "Wembley Stadium",
          editedAt: new Date("2026-06-01T10:15:00.000Z"),
          isDeleted: false,
          deletedAt: null,
        },
        {
          fixtureId: { toString: () => deletedFixtureId },
          competition: "Friendly",
          home: "Inter",
          away: "Milan",
          date: new Date("2030-02-01T00:00:00.000Z"),
          time: "19:00",
          venue: "San Siro",
          editedAt: null,
          isDeleted: true,
          deletedAt: new Date("2026-05-01T12:00:00.000Z"),
        },
      ],
    }))
    const unauthHistoryRes = createMockRes()
    await getFixtureHistory({} as Request, unauthHistoryRes.res)
    assert.equal(unauthHistoryRes.getStatus(), 401)

    const userHistoryRes = createMockRes()
    await getFixtureHistory(
      {
        auth: {
          userId: "65f1a2b3c4d5e6f7a8b9c0d1",
          username: "Alex",
          email: "alex@example.com",
          role: "user",
        },
      } as Request,
      userHistoryRes.res,
    )
    assert.equal(userHistoryRes.getStatus(), 403)

    const historyRes = createMockRes()
    await getFixtureHistory(
      {
        auth: {
          userId: "65f1a2b3c4d5e6f7a8b9c0d0",
          username: "Admin",
          email: "admin@example.com",
          role: "admin",
        },
      } as Request,
      historyRes.res,
    )
    assert.equal(historyRes.getStatus(), 200)
    const historyItems = historyRes.getJson()?.fixtures as Array<Record<string, unknown>>
    assert.equal(historyItems.length, 3)
    assert.equal(
      historyItems.filter((item) => item._id === fixtureId).length,
      1,
    )
    assert.equal(historyItems.find((item) => item._id === fixtureId)?.away, "Chelsea")
    assert.equal(historyItems.find((item) => item._id === deletedFixtureId)?.isDeleted, true)

    t.mock.method(Fixture, "findOne", async () => null)
    t.mock.method(Fixture, "create", async (data: Record<string, unknown>) => ({
      ...data,
      _id: { toString: () => fixtureId },
    }))
    t.mock.method(FixtureHistory, "findOneAndUpdate", async () => ({}))
    const createRes = createMockRes()
    await newFixture(
      {
        body: {
          competition: "Premier League",
          home: "Arsenal",
          away: "Chelsea",
          date: "2030-01-16",
          time: "17:30",
          venue: "Wembley Stadium",
        },
      } as Request,
      createRes.res,
    )
    assert.equal(createRes.getStatus(), 201)

    const badUpdate = createMockRes()
    await updateFixture(
      { params: { id: "invalid" }, body: {} } as unknown as Request,
      badUpdate.res,
    )
    assert.equal(badUpdate.getStatus(), 400)

    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )
    t.mock.method(Booking, "exists", () => ({
      session: async () => ({ _id: "65f1a2b3c4d5e6f7a8b9c0d9" }),
    }))
    const blockedDelete = createMockRes()
    await deleteFixture(
      { params: { id: fixtureId } } as unknown as Request,
      blockedDelete.res,
    )
    assert.equal(blockedDelete.getStatus(), 409)
  } finally {
    t.mock.restoreAll()
  }
})

test("bookingController enforces 72-hour cutoff and completes full Safepay checkout + webhook lifecycle", async (t) => {
  const savedEnv = { ...process.env }
  process.env.SAFEPAY_ENVIRONMENT = "sandbox"
  process.env.SAFEPAY_MODE = "local_sandbox"
  process.env.SAFEPAY_WEBHOOK_SECRET = "whsec_controller_test_secret_123456"
  process.env.CLIENT_URL = "http://localhost:5173"

  const userId = "65f1a2b3c4d5e6f7a8b9c0d1"
  const fixtureId = "65f1a2b3c4d5e6f7a8b9c0d2"
  const bookingId = "65f1a2b3c4d5e6f7a8b9c0d3"

  try {
    // 1. Rejects booking within 72 hours (even at 50 hours, which exceeded the old 48h rule)
    const within72hDate = new Date(Date.now() + 50 * 60 * 60 * 1000)
    const within72hTime = `${String(within72hDate.getUTCHours()).padStart(2, "0")}:${String(within72hDate.getUTCMinutes()).padStart(2, "0")}`

    t.mock.method(Booking, "findOne", () => {
      const result = Promise.resolve(null) as Promise<null> & {
        session: () => Promise<null>
      }
      result.session = async () => null
      return result
    })
    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )
    t.mock.method(Fixture, "findById", () => ({
      session: async () => ({
        _id: fixtureId,
        date: within72hDate,
        time: within72hTime,
      }),
    }))

    const rejectedRes = createMockRes()
    await createBooking(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        body: { fixtureId, category: "pitch-side", seats: ["A1"] },
        get: (name: string) =>
          name.toLowerCase() === "idempotency-key"
            ? "11111111-1111-4111-8111-111111111111"
            : undefined,
      } as unknown as Request,
      rejectedRes.res,
    )
    assert.equal(rejectedRes.getStatus(), 409)
    assert.equal(
      rejectedRes.getJson()?.message,
      "Ticket sales close 72 hours before kickoff.",
    )

    // 2. Creates pending booking + Safepay checkout session when > 72 hours remain
    t.mock.restoreAll()
    const futureDate = new Date(Date.now() + 96 * 60 * 60 * 1000)
    const futureTime = "18:00"

    t.mock.method(Booking, "findOne", (query: Record<string, unknown>) => {
      if ("idempotencyKey" in query && !("safepayTracker" in query)) {
        const result = Promise.resolve(null) as Promise<null> & {
          session: () => Promise<null>
        }
        result.session = async () => null
        return result
      }
      return { session: async () => null }
    })
    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )
    t.mock.method(Fixture, "findById", () => ({
      session: async () => ({
        _id: fixtureId,
        date: futureDate,
        time: futureTime,
      }),
    }))
    t.mock.method(Fixture, "findOneAndUpdate", async () => ({
      _id: fixtureId,
      competition: "Premier League",
      home: "Arsenal",
      away: "Chelsea",
      date: futureDate,
      time: futureTime,
      venue: "Wembley Stadium",
    }))
    t.mock.method(BookingSeat, "insertMany", async () => [])

    let savedBookingSnapshot:
      | {
          status: unknown
          paymentStatus: unknown
          paymentCurrency: unknown
          paymentOrderRef: unknown
          totalCents: unknown
        }
      | undefined
    t.mock.method(Booking.prototype, "save", async function (this: Record<string, unknown>) {
      if (!this._id) this._id = bookingId
      savedBookingSnapshot = {
        status: this.status,
        paymentStatus: this.paymentStatus,
        paymentCurrency: this.paymentCurrency,
        paymentOrderRef: this.paymentOrderRef,
        totalCents: this.totalCents,
      }
      return this
    })

    const createdRes = createMockRes()
    await createBooking(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        body: { fixtureId, category: "pitch-side", seats: ["B2", "B3"] },
        get: (name: string) =>
          name.toLowerCase() === "idempotency-key"
            ? "22222222-2222-4222-8222-222222222222"
            : undefined,
      } as unknown as Request,
      createdRes.res,
    )

    assert.equal(createdRes.getStatus(), 201)
    const createdJson = createdRes.getJson()
    assert.ok(typeof createdJson?.checkoutUrl === "string")
    assert.match(String(createdJson?.tracker), /^track_/)
    assert.equal(savedBookingSnapshot?.status, "pending")
    assert.equal(savedBookingSnapshot?.paymentStatus, "pending")
    assert.equal(savedBookingSnapshot?.paymentCurrency, "USD")
    assert.equal(
      savedBookingSnapshot?.paymentOrderRef,
      (createdJson?.booking as { _id?: string } | undefined)?._id,
    )
    assert.equal(savedBookingSnapshot?.totalCents, 20)

    // 3. Webhook signature verification & booking state transition to confirmed/paid
    const tracker = String(createdJson?.tracker)
    t.mock.restoreAll()
    const pendingBookingRecord = {
      _id: { toString: () => bookingId },
      fixture: { toString: () => fixtureId },
      category: "pitch-side",
      seats: ["B2", "B3"],
      unitPriceCents: 10,
      totalCents: 20,
      status: "pending",
      paymentStatus: "pending",
      paymentProvider: "safepay",
      paymentCurrency: "USD",
      safepayTracker: tracker,
      paymentOrderRef: bookingId,
      paymentMethod: undefined as string | undefined,
      processedWebhookEvents: [] as string[],
      createdAt: new Date(),
      save: async function () {
        return this
      },
    }

    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )
    t.mock.method(Booking, "findOne", () => ({
      session: async () => pendingBookingRecord,
    }))

    const rawWebhook = Buffer.from(
      JSON.stringify({
        id: "evt_sfpy_1",
        type: "payment.succeeded",
        data: {
          tracker,
          reference: "ch_sfpy_1",
          payment_method: "card",
          amount: 20,
          currency: "USD",
          state: "TRACKER_ENDED",
        },
      }),
    )
    const badSigRes = createMockRes()
    await handleSafepayWebhook(
      { body: rawWebhook, get: () => "invalid" } as unknown as Request,
      badSigRes.res,
    )
    assert.equal(badSigRes.getStatus(), 401)

    const validSig = computeSafepaySignature(
      rawWebhook,
      process.env.SAFEPAY_WEBHOOK_SECRET,
      "sha512",
    )
    const goodWebhookRes = createMockRes()
    await handleSafepayWebhook(
      {
        body: rawWebhook,
        get: (name: string) => {
          const key = name.toLowerCase()
          if (key === "x-sfpy-signature") return validSig
          if (key === "x-sfpy-event-id") return "evt_sfpy_1"
          return undefined
        },
      } as unknown as Request,
      goodWebhookRes.res,
    )
    assert.equal(goodWebhookRes.getStatus(), 200)
    assert.equal(pendingBookingRecord.status, "confirmed")
    assert.equal(pendingBookingRecord.paymentStatus, "paid")
    assert.equal(pendingBookingRecord.safepayReference, "ch_sfpy_1")
    assert.equal(pendingBookingRecord.paymentMethod, "card")

    // 4. getFixtureSeats, getBookingHistory, getBookingDetails, cancelBooking, verify/cancel/sandbox endpoints
    t.mock.restoreAll()
    t.mock.method(Fixture, "findById", () => ({
      select: async () => ({ soldSeats: ["B2", "B3"] }),
    }))
    const seatsRes = createMockRes()
    await getFixtureSeats(
      { params: { fixtureId } } as unknown as Request,
      seatsRes.res,
    )
    assert.equal(seatsRes.getStatus(), 200)
    assert.deepEqual(seatsRes.getJson(), { occupiedSeats: ["B2", "B3"] })

    t.mock.method(Booking, "countDocuments", async () => 0)
    t.mock.method(Booking, "find", () => ({
      sort: () => ({
        skip: () => ({
          limit: () => ({
            populate: async () => [],
          }),
        }),
      }),
    }))
    const histRes = createMockRes()
    await getBookingHistory(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        query: { page: "1" },
      } as unknown as Request,
      histRes.res,
    )
    assert.equal(histRes.getStatus(), 200)

    const badDetailRes = createMockRes()
    await getBookingDetails(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        params: { bookingId: "invalid" },
      } as unknown as Request,
      badDetailRes.res,
    )
    assert.equal(badDetailRes.getStatus(), 400)

    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )
    t.mock.method(Booking, "findOne", () => ({
      session: async () => null,
    }))
    const missingCancelRes = createMockRes()
    await cancelBooking(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        params: { bookingId },
      } as unknown as Request,
      missingCancelRes.res,
    )
    assert.equal(missingCancelRes.getStatus(), 404)

    const verifyBadRes = createMockRes()
    await verifySafepayPayment(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        query: {},
      } as unknown as Request,
      verifyBadRes.res,
    )
    assert.equal(verifyBadRes.getStatus(), 400)

    const cancelPendingBad = createMockRes()
    await cancelPendingCheckout(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        body: {},
      } as unknown as Request,
      cancelPendingBad.res,
    )
    assert.equal(cancelPendingBad.getStatus(), 400)

    const sandboxBad = createMockRes()
    await completeLocalSandboxPayment(
      {
        auth: { userId, username: "Alex", email: "alex@example.com", role: "user" },
        body: { bookingId: "bad", tracker: "", action: "succeed" },
      } as unknown as Request,
      sandboxBad.res,
    )
    assert.equal(sandboxBad.getStatus(), 400)
  } finally {
    t.mock.restoreAll()
    process.env = savedEnv
  }
})

test("cancellation endpoints enforce booking status, kickoff timing, and payment status eligibility", async (t) => {
  const savedEnv = { ...process.env }
  process.env.SAFEPAY_ENVIRONMENT = "sandbox"
  process.env.SAFEPAY_MODE = "local_sandbox"
  process.env.SAFEPAY_WEBHOOK_SECRET = "whsec_cancel_eligibility_secret_123456"

  const userId = "65f1a2b3c4d5e6f7a8b9c0d1"
  const fixtureId = "65f1a2b3c4d5e6f7a8b9c0d2"
  const bookingId = "65f1a2b3c4d5e6f7a8b9c0d3"
  const auth = { userId, username: "Alex", email: "alex@example.com", role: "user" as const }
  const startedDate = new Date(Date.now() - 30 * 60 * 1000)
  const startedTime = `${String(startedDate.getUTCHours()).padStart(2, "0")}:${String(startedDate.getUTCMinutes()).padStart(2, "0")}`
  const futureDate = new Date(Date.now() + 96 * 60 * 60 * 1000)

  try {
    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )

    // 1. Reject already-cancelled and failed bookings with 409 Conflict
    let currentBooking: Record<string, unknown> = {
      _id: bookingId,
      fixture: fixtureId,
      seats: ["A1"],
      status: "cancelled",
      paymentStatus: "cancelled",
    }
    t.mock.method(Booking, "findOne", () => ({
      session: async () => currentBooking,
    }))

    const alreadyCancelledRes = createMockRes()
    await cancelBooking({ auth, params: { bookingId } } as unknown as Request, alreadyCancelledRes.res)
    assert.equal(alreadyCancelledRes.getStatus(), 409)

    currentBooking = {
      _id: bookingId,
      fixture: fixtureId,
      seats: ["A1"],
      status: "failed",
      paymentStatus: "failed",
    }
    const failedCancelRes = createMockRes()
    await cancelBooking({ auth, params: { bookingId } } as unknown as Request, failedCancelRes.res)
    assert.equal(failedCancelRes.getStatus(), 409)

    // 2. Reject cancellation once match has kicked off (even using fixtureSnapshot when fixture doc is absent)
    currentBooking = {
      _id: bookingId,
      fixture: fixtureId,
      seats: ["A1"],
      status: "confirmed",
      paymentStatus: "paid",
      fixtureSnapshot: {
        competition: "Premier League",
        home: "Arsenal",
        away: "Chelsea",
        date: startedDate,
        time: startedTime,
        venue: "Wembley Stadium",
      },
    }
    t.mock.method(Fixture, "findById", () => ({ session: async () => null }))
    const postKickoffRes = createMockRes()
    await cancelBooking({ auth, params: { bookingId } } as unknown as Request, postKickoffRes.res)
    assert.equal(postKickoffRes.getStatus(), 409)

    // 3. Reject confirmed booking if paymentStatus is not paid
    currentBooking = {
      _id: bookingId,
      fixture: fixtureId,
      seats: ["A1"],
      status: "confirmed",
      paymentStatus: "pending",
      fixtureSnapshot: {
        competition: "Premier League",
        home: "Arsenal",
        away: "Chelsea",
        date: futureDate,
        time: "18:00",
        venue: "Wembley Stadium",
      },
    }
    const unpaidConfirmedRes = createMockRes()
    await cancelBooking({ auth, params: { bookingId } } as unknown as Request, unpaidConfirmedRes.res)
    assert.equal(unpaidConfirmedRes.getStatus(), 409)

    // 4. Reject ineligible cancelPendingCheckout calls & allow untracked pre-kickoff cancellation
    t.mock.restoreAll()
    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )

    let pendingDoc: Record<string, unknown> = {
      _id: { toString: () => bookingId },
      fixture: { toString: () => fixtureId },
      category: "pitch-side",
      seats: ["A1"],
      unitPriceCents: 10,
      totalCents: 10,
      status: "confirmed",
      paymentStatus: "paid",
      paymentCurrency: "USD",
      safepayTracker: "track_paid",
      createdAt: new Date(),
      fixtureSnapshot: {
        competition: "Premier League",
        home: "Arsenal",
        away: "Chelsea",
        date: futureDate,
        time: "18:00",
        venue: "Wembley Stadium",
      },
    }
    t.mock.method(Booking, "findOne", async () => pendingDoc)

    const cancelPaidCheckoutRes = createMockRes()
    await cancelPendingCheckout(
      { auth, body: { bookingId } } as unknown as Request,
      cancelPaidCheckoutRes.res,
    )
    assert.equal(cancelPaidCheckoutRes.getStatus(), 409)

    pendingDoc = {
      ...pendingDoc,
      status: "pending",
      paymentStatus: "pending",
      safepayTracker: undefined,
      fixtureSnapshot: {
        competition: "Premier League",
        home: "Arsenal",
        away: "Chelsea",
        date: startedDate,
        time: startedTime,
        venue: "Wembley Stadium",
      },
    }
    const cancelPostKickoffCheckoutRes = createMockRes()
    await cancelPendingCheckout(
      { auth, body: { bookingId } } as unknown as Request,
      cancelPostKickoffCheckoutRes.res,
    )
    assert.equal(cancelPostKickoffCheckoutRes.getStatus(), 409)

    // Sandbox completion rejects cancel on already confirmed booking & succeed after kickoff
    pendingDoc = {
      ...pendingDoc,
      status: "confirmed",
      paymentStatus: "paid",
      safepayTracker: "track_done",
    }
    const sandboxCancelConfirmed = createMockRes()
    await completeLocalSandboxPayment(
      {
        auth,
        body: { bookingId, tracker: "track_done", action: "cancel" },
      } as unknown as Request,
      sandboxCancelConfirmed.res,
    )
    assert.equal(sandboxCancelConfirmed.getStatus(), 409)

    pendingDoc = {
      ...pendingDoc,
      status: "pending",
      paymentStatus: "pending",
      safepayTracker: "track_late",
    }
    const sandboxSucceedLate = createMockRes()
    await completeLocalSandboxPayment(
      {
        auth,
        body: { bookingId, tracker: "track_late", action: "succeed" },
      } as unknown as Request,
      sandboxSucceedLate.res,
    )
    assert.equal(sandboxSucceedLate.getStatus(), 409)
  } finally {
    t.mock.restoreAll()
    process.env = savedEnv
  }
})

test("releaseExpiredPendingCheckouts releases stale unpaid bookings cleanly", async (t) => {
  const savedEnv = { ...process.env }
  process.env.SAFEPAY_ENVIRONMENT = "sandbox"
  process.env.SAFEPAY_MODE = "local_sandbox"
  process.env.SAFEPAY_WEBHOOK_SECRET = "whsec_sweeper_test_secret_123456"

  const bookingId = "65f1a2b3c4d5e6f7a8b9c0d3"
  const fixtureId = "65f1a2b3c4d5e6f7a8b9c0d2"
  let fixturePulled = false

  try {
    const staleRecord: Record<string, unknown> = {
      _id: { toString: () => bookingId },
      fixture: { toString: () => fixtureId },
      seats: ["C1", "C2"],
      status: "pending",
      paymentStatus: "pending",
      safepayTracker: undefined,
      save: async function () {
        return this
      },
    }

    t.mock.method(Booking, "find", () => ({
      limit: async () => [staleRecord],
    }))
    t.mock.method(
      mongoose.connection,
      "startSession",
      async () => createSessionStub() as unknown as mongoose.ClientSession,
    )
    t.mock.method(Booking, "findById", () => ({
      session: async () => staleRecord,
    }))
    t.mock.method(Fixture, "updateOne", async () => {
      fixturePulled = true
      return { modifiedCount: 1 }
    })
    t.mock.method(BookingSeat, "deleteMany", async () => ({ deletedCount: 2 }))

    const releasedCount = await releaseExpiredPendingCheckouts(Date.now())
    assert.equal(releasedCount, 1)
    assert.equal(fixturePulled, true)
    assert.equal(staleRecord.status, "cancelled")
    assert.equal(staleRecord.paymentStatus, "cancelled")
  } finally {
    t.mock.restoreAll()
    process.env = savedEnv
  }
})
