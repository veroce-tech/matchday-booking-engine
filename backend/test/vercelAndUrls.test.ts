import assert from "node:assert/strict"
import test from "node:test"
import { createApp, parseTrustProxy } from "../src/app.js"
import {
  getBackendBaseUrl,
  getClientBaseUrl,
  resolveAllowedOrigins,
} from "../src/utils/urls.js"

test("resolveAllowedOrigins includes Vercel hosts, CORS_ORIGINS, and loopback pairs", () => {
  const saved = { ...process.env }
  delete process.env.CLIENT_URL
  delete process.env.BACKEND_URL
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "matchday.vercel.app"
  process.env.VERCEL_BRANCH_URL = "matchday-git-main.vercel.app"
  process.env.VERCEL_URL = "matchday-abc123.vercel.app"
  process.env.CORS_ORIGINS = "https://custom.example.com, https://staging.example.com/"

  try {
    assert.equal(getClientBaseUrl(), "https://matchday.vercel.app")
    assert.equal(getBackendBaseUrl(), "https://matchday-abc123.vercel.app")

    const origins = resolveAllowedOrigins(5000)
    assert.equal(origins.has("https://matchday.vercel.app"), true)
    assert.equal(origins.has("https://matchday-git-main.vercel.app"), true)
    assert.equal(origins.has("https://matchday-abc123.vercel.app"), true)
    assert.equal(origins.has("https://custom.example.com"), true)
    assert.equal(origins.has("https://staging.example.com"), true)
  } finally {
    process.env = saved
  }
})

test("parseTrustProxy defaults to 1 on Vercel and respects explicit settings", () => {
  const savedVercel = process.env.VERCEL
  try {
    process.env.VERCEL = "1"
    assert.equal(parseTrustProxy(undefined), 1)
    assert.equal(parseTrustProxy("false"), false)
    assert.equal(parseTrustProxy("2"), 2)

    delete process.env.VERCEL
    assert.equal(parseTrustProxy(undefined), false)
    assert.equal(parseTrustProxy("true"), true)
  } finally {
    if (savedVercel === undefined) delete process.env.VERCEL
    else process.env.VERCEL = savedVercel
  }
})

test("createApp boots without binding a listening socket and exposes /healthz", async () => {
  let ensureCalled = false
  const app = createApp({
    ensureDatabase: async () => {
      ensureCalled = true
    },
  })

  const server = app.listen(0, "127.0.0.1")
  await new Promise<void>((resolve) => server.once("listening", resolve))
  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("App test server failed to bind.")
  }

  try {
    const res = await fetch(`http://127.0.0.1:${address.port}/healthz`)
    const body = (await res.json()) as { ok?: boolean; database?: string }
    assert.equal(res.status, 503)
    assert.equal(body.ok, false)
    assert.equal(body.database, "disconnected")
    assert.equal(ensureCalled, true)
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    )
  }
})
