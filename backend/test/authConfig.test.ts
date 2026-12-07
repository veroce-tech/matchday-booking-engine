import assert from "node:assert/strict"
import test from "node:test"
import { getJwtSecret } from "../src/utils/auth.js"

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
