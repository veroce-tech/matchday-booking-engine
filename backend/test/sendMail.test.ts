import assert from "node:assert/strict"
import test from "node:test"
import nodemailer from "nodemailer"
import {
  sendAdminApprovalEmail,
  sendPasswordResetEmail,
} from "../src/utils/sendMail.js"

const setMailEnv = () => {
  process.env.EMAIL_TO = "approver@example.com"
  process.env.EMAIL_SENDER = "concierge@example.com"
  process.env.EMAIL_SENDER_PASSWORD = "app-password-secret"
  process.env.BACKEND_URL = "https://api.example.com/"
  process.env.CLIENT_URL = "https://client.example.com/"
}

test("sendAdminApprovalEmail requires configured mail environment variables", async () => {
  const saved = { ...process.env }
  delete process.env.EMAIL_TO
  try {
    await assert.rejects(
      () => sendAdminApprovalEmail("applicant@example.com", "token-123"),
      /EMAIL_TO/,
    )
  } finally {
    process.env = saved
  }
})

test("sendAdminApprovalEmail and sendPasswordResetEmail escape untrusted content and invoke transport", async (t) => {
  const saved = { ...process.env }
  setMailEnv()

  const sentPayloads: Array<Record<string, unknown>> = []
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (payload: Record<string, unknown>) => {
      sentPayloads.push(payload)
      return { messageId: "msg-1" }
    },
  }))

  try {
    await sendAdminApprovalEmail('alice+"<admin>"@example.com\r\nBcc:evil', "tok/1+2")
    assert.equal(sentPayloads.length, 1)
    const approvalMail = sentPayloads[0]
    assert.equal(approvalMail.to, "approver@example.com")
    assert.equal(
      String(approvalMail.subject).includes("\n") ||
        String(approvalMail.subject).includes("\r"),
      false,
    )
    const approvalHtml = String(approvalMail.html)
    assert.match(approvalHtml, /&lt;admin&gt;/)
    assert.match(
      approvalHtml,
      /https:\/\/api\.example\.com\/api\/auth\/verify-admin\/tok%2F1%2B2\?action=approve/,
    )

    await sendPasswordResetEmail("guest@example.com", "reset&token=1")
    assert.equal(sentPayloads.length, 2)
    const resetMail = sentPayloads[1]
    assert.equal(resetMail.to, "guest@example.com")
    const resetHtml = String(resetMail.html)
    assert.match(
      resetHtml,
      /https:\/\/client\.example\.com\/reset-password\/reset%26token%3D1/,
    )
  } finally {
    t.mock.restoreAll()
    process.env = saved
  }
})
