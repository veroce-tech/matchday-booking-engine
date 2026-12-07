import assert from "node:assert/strict"
import { createServer } from "node:http"
import test from "node:test"
import express from "express"
import { createRateLimit } from "../src/middleware/rateLimit.js"

test("rate limits requests and reports retry headers", async () => {
  const app = express()
  app.get(
    "/limited",
    createRateLimit({
      windowMs: 60_000,
      limit: 1,
      message: "Please wait before retrying.",
    }),
    (_req, res) => res.status(200).json({ ok: true }),
  )

  const server = createServer(app)
  server.listen(0, "127.0.0.1")
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve)
    server.once("error", reject)
  })

  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("The test server did not bind to a TCP port.")
  }

  try {
    const url = `http://127.0.0.1:${address.port}/limited`
    assert.equal((await fetch(url)).status, 200)

    const limitedResponse = await fetch(url)
    assert.equal(limitedResponse.status, 429)
    const retryAfter = Number(limitedResponse.headers.get("retry-after"))
    assert.ok(retryAfter >= 1 && retryAfter <= 60)
    assert.deepEqual(await limitedResponse.json(), {
      message: "Please wait before retrying.",
    })
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
