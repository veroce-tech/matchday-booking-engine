import assert from "node:assert/strict"
import { createServer } from "node:http"
import test from "node:test"
import {
  buildSafepayCheckoutUrl,
  computeSafepaySignature,
  createSafepayCheckoutSession,
  fetchSafepayTrackerStatus,
  getSafepayConfig,
  verifySafepayWebhookSignature,
  type SafepayConfig,
} from "../src/utils/safepay.js"
import { parseSafepayWebhookPayload } from "../src/controllers/paymentController.js"

test("enforces sandbox environment and rejects live production hosts", () => {
  const saved = { ...process.env }
  try {
    process.env.SAFEPAY_ENVIRONMENT = "production"
    process.env.SAFEPAY_WEBHOOK_SECRET = "whsec_test_1234567890"
    assert.throws(getSafepayConfig, /Only Safepay sandbox/)

    process.env.SAFEPAY_ENVIRONMENT = "sandbox"
    process.env.SAFEPAY_MODE = "local_sandbox"
    process.env.SAFEPAY_API_BASE_URL = "https://api.getsafepay.com"
    assert.throws(getSafepayConfig, /sandbox/)

    process.env.SAFEPAY_API_BASE_URL = "https://sandbox.api.getsafepay.com"
    const config = getSafepayConfig()
    assert.equal(config.environment, "sandbox")
    assert.equal(config.mode, "local_sandbox")
  } finally {
    process.env = saved
  }
})

test("builds hosted Safepay sandbox checkout URLs and creates local sandbox sessions in USD", async () => {
  const url = buildSafepayCheckoutUrl("https://sandbox.getsafepay.com/checkout", {
    tracker: "track_123",
    tbt: "tbt_456",
    redirectUrl: "http://localhost:5173/payment/success",
    cancelUrl: "http://localhost:5173/payment/cancel",
  })
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get("env"), "sandbox")
  assert.equal(parsed.searchParams.get("beacon"), "track_123")
  assert.equal(parsed.searchParams.get("tbt"), "tbt_456")
  assert.equal(parsed.searchParams.get("source"), "hosted")

  const session = await createSafepayCheckoutSession(
    {
      bookingId: "65f1a2b3c4d5e6f7a8b9c0d1",
      amountCents: 20,
      currency: "USD",
      customerEmail: "guest@example.com",
      redirectUrl: "http://localhost:5173/payment/success",
      cancelUrl: "http://localhost:5173/payment/cancel",
    },
    {
      environment: "sandbox",
      mode: "local_sandbox",
      apiBaseUrl: "https://sandbox.api.getsafepay.com",
      checkoutBaseUrl: "https://sandbox.getsafepay.com/checkout",
      apiKey: "sec_sandbox_test",
      v1Secret: "v1_test",
      webhookSecret: "whsec_test_secret_value",
    },
  )

  assert.match(session.tracker, /^track_/)
  assert.match(session.tbt, /^tbt_/)
  assert.ok(session.checkoutUrl.startsWith("/checkout/safepay?"))
  assert.equal(session.mode, "local_sandbox")
})

test("calls Safepay sandbox API endpoints for order creation, passport TBT, and tracker verification", async () => {
  const seenRequests: Array<{ path: string; secretHeader: string | undefined; body: string }> = []
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => {
      const bodyText = Buffer.concat(chunks).toString("utf8")
      const path = req.url ?? ""
      seenRequests.push({
        path,
        secretHeader: req.headers["x-sfpy-merchant-secret"] as string | undefined,
        body: bodyText,
      })

      res.setHeader("Content-Type", "application/json")
      if (path === "/order/payments/v3/") {
        res.end(
          JSON.stringify({ data: { tracker: { token: "track_sandbox_api_1" } } }),
        )
        return
      }
      if (path === "/client/passport/v1/token") {
        res.end(JSON.stringify({ data: "tbt_sandbox_api_1" }))
        return
      }
      if (path === "/reporter/api/v1/payments/track_sandbox_api_1") {
        res.end(
          JSON.stringify({
            data: {
              state: "TRACKER_ENDED",
              reference: "ch_test_999",
              amount: 30,
              currency: "USD",
            },
          }),
        )
        return
      }
      res.statusCode = 404
      res.end(JSON.stringify({ status: { message: "Not found" } }))
    })
  })

  server.listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("Mock Safepay server failed to bind.")
  }

  const config: SafepayConfig = {
    environment: "sandbox",
    mode: "api",
    apiBaseUrl: `http://127.0.0.1:${address.port}`,
    checkoutBaseUrl: "https://sandbox.getsafepay.com/checkout",
    apiKey: "sec_sandbox_real_key",
    v1Secret: "sfpy_v1_real_secret",
    webhookSecret: "whsec_real_secret",
  }

  try {
    const session = await createSafepayCheckoutSession(
      {
        bookingId: "65f1a2b3c4d5e6f7a8b9c0d1",
        amountCents: 30,
        currency: "USD",
        customerEmail: "guest@example.com",
        redirectUrl: "http://localhost:5173/payment/success",
        cancelUrl: "http://localhost:5173/payment/cancel",
      },
      config,
    )

    assert.equal(session.tracker, "track_sandbox_api_1")
    assert.equal(session.tbt, "tbt_sandbox_api_1")
    assert.ok(
      session.checkoutUrl.startsWith(
        "https://sandbox.getsafepay.com/checkout?env=sandbox&beacon=track_sandbox_api_1&tbt=tbt_sandbox_api_1",
      ),
    )

    const orderBody = JSON.parse(seenRequests[0].body) as Record<string, unknown>
    assert.equal(orderBody.currency, "USD")
    assert.equal(orderBody.amount, 30)
    assert.equal(seenRequests[0].secretHeader, "sfpy_v1_real_secret")

    const verified = await fetchSafepayTrackerStatus(
      "track_sandbox_api_1",
      config,
    )
    assert.equal(verified.state, "paid")
    assert.equal(verified.reference, "ch_test_999")
    assert.equal(verified.amountCents, 30)
    assert.equal(verified.currency, "USD")
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    )
  }
})

test("verifies Safepay webhook HMAC signatures and parses webhook payloads", () => {
  const secret = "whsec_sandbox_test_secret_123456"
  const rawBody = Buffer.from(
    JSON.stringify({
      id: "evt_1001",
      type: "payment.succeeded",
      data: {
        tracker: "track_abc",
        reference: "ch_123",
        amount: 20,
        currency: "USD",
        state: "TRACKER_ENDED",
      },
    }),
  )

  const sha512Sig = computeSafepaySignature(rawBody, secret, "sha512")
  assert.equal(
    verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: sha512Sig,
      secret,
    }),
    true,
  )

  const timestamp = "1734168000"
  const sha256Sig = computeSafepaySignature(
    `${timestamp}.${rawBody.toString("utf8")}`,
    secret,
    "sha256",
  )
  assert.equal(
    verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: `sha256=${sha256Sig}`,
      timestampHeader: timestamp,
      secret,
    }),
    true,
  )

  assert.equal(
    verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: "0".repeat(128),
      secret,
    }),
    false,
  )
  assert.equal(
    verifySafepayWebhookSignature({
      rawBody,
      signatureHeader: undefined,
      secret,
    }),
    false,
  )

  const parsed = parseSafepayWebhookPayload(JSON.parse(rawBody.toString("utf8")))
  assert.deepEqual(parsed, {
    tracker: "track_abc",
    outcome: "paid",
    reference: "ch_123",
    amountCents: 20,
    currency: "USD",
    eventId: "evt_1001",
  })
})
