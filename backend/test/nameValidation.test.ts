import assert from "node:assert/strict"
import test from "node:test"
import { isValidName } from "../src/utils/nameValidation.js"

test("allows only ASCII letters, digits, and periods in names", () => {
  for (const name of ["Alex", "ALEX.2", "a.9"]) {
    assert.equal(isValidName(name), true, `${name} should be allowed`)
  }

  for (const name of [
    "",
    "Alex Smith",
    "Alex-J",
    "Alex_J",
    "Émile",
    "Alex!",
    "Alex\n",
    "Alex\r\n",
  ]) {
    assert.equal(isValidName(name), false, `${name} should be rejected`)
  }
})
