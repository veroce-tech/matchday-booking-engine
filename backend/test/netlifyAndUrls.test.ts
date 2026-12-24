import assert from "node:assert/strict"
import test from "node:test"
import express from "express"
import { createApp, parseTrustProxy } from "../src/app.js"
import {
  getBackendBaseUrl,
  getClientBaseUrl,
  resolveAllowedOrigins,
} from "../src/utils/urls.js"
import { createNetlifyHandler } from "../../netlify/functions/expressAdapter.mjs"

test("resolveAllowedOrigins and base URLs support Netlify production, branch, and deploy URLs", () => {
  const saved = { ...process.env }
  delete process.env.CLIENT_URL
  delete process.env.BACKEND_URL
  delete process.env.VERCEL_URL
  delete process.env.VERCEL_BRANCH_URL
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL
  process.env.URL = "https://veloce-pitch.netlify.app"
  process.env.DEPLOY_PRIME_URL = "https://deploy-preview-7--veloce-pitch.netlify.app"
  process.env.DEPLOY_URL = "https://abc123--veloce-pitch.netlify.app"

  try {
    assert.equal(getClientBaseUrl(), "https://veloce-pitch.netlify.app")
    assert.equal(getBackendBaseUrl(), "https://veloce-pitch.netlify.app")

    const origins = resolveAllowedOrigins(5000)
    assert.equal(origins.has("https://veloce-pitch.netlify.app"), true)
    assert.equal(
      origins.has("https://deploy-preview-7--veloce-pitch.netlify.app"),
      true,
    )
    assert.equal(origins.has("https://abc123--veloce-pitch.netlify.app"), true)
  } finally {
    process.env = saved
  }
})

test("parseTrustProxy defaults to 1 on Netlify", () => {
  const savedNetlify = process.env.NETLIFY
  const savedVercel = process.env.VERCEL
  try {
    delete process.env.VERCEL
    process.env.NETLIFY = "true"
    assert.equal(parseTrustProxy(undefined), 1)
    assert.equal(parseTrustProxy("false"), false)
  } finally {
    if (savedNetlify === undefined) delete process.env.NETLIFY
    else process.env.NETLIFY = savedNetlify
    if (savedVercel === undefined) delete process.env.VERCEL
    else process.env.VERCEL = savedVercel
  }
})

test("createNetlifyHandler routes /healthz, returns 404 for /socket.io, preserves raw bodies and multi Set-Cookie", async () => {
  let ensureCalled = false
  const realApp = createApp({
    ensureDatabase: async () => {
      ensureCalled = true
    },
  })
  const realHandler = createNetlifyHandler(realApp)

  const healthRes = await realHandler(
    new Request("https://veloce-pitch.netlify.app/healthz"),
    { ip: "203.0.113.10" },
  )
  assert.equal(healthRes.status, 503)
  assert.equal(ensureCalled, true)
  const healthBody = (await healthRes.json()) as {
    ok?: boolean
    database?: string
  }
  assert.equal(healthBody.ok, false)
  assert.equal(healthBody.database, "disconnected")

  const socketRes = await realHandler(
    new Request(
      "https://veloce-pitch.netlify.app/socket.io/?EIO=4&transport=polling",
    ),
    { ip: "203.0.113.10" },
  )
  assert.equal(socketRes.status, 404)

  const echoApp = express()
  echoApp.post(
    "/api/webhooks/raw",
    express.raw({ type: "application/json" }),
    (req, res) => {
      res.cookie("a", "1", { httpOnly: true, path: "/" })
      res.cookie("b", "2", { httpOnly: true, path: "/" })
      res.status(200).json({
        isBuffer: Buffer.isBuffer(req.body),
        raw: req.body.toString("utf8"),
      })
    },
  )
  const echoHandler = createNetlifyHandler(echoApp)
  const rawPayload = '{"event":  "payment.completed"}'
  const rawRes = await echoHandler(
    new Request("https://veloce-pitch.netlify.app/api/webhooks/raw", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: rawPayload,
    }),
    { ip: "203.0.113.10" },
  )
  assert.equal(rawRes.status, 200)
  const rawJson = (await rawRes.json()) as { isBuffer: boolean; raw: string }
  assert.equal(rawJson.isBuffer, true)
  assert.equal(rawJson.raw, rawPayload)
  assert.equal(rawRes.headers.getSetCookie().length, 2)
})
