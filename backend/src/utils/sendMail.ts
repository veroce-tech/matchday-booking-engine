import nodemailer from "nodemailer"
import { getBackendBaseUrl, getClientBaseUrl } from "./urls.js"

// Configuration and email utilities

const getRequiredEnv = (name: string): string => {
  const value = process.env[name]
  if (!value) {
    throw new Error(
      `A required configuration value is unavailable: ${name}. Please contact support to complete the service configuration.`,
    )
  }
  return value
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }
    return entities[character]
  })

// Administrator access review

export const sendAdminApprovalEmail = async (
  userEmail: string,
  approvalToken: string,
): Promise<void> => {
  const emailTo = getRequiredEnv("EMAIL_TO")
  const emailSender = getRequiredEnv("EMAIL_SENDER")
  const emailSenderPassword = getRequiredEnv("EMAIL_SENDER_PASSWORD")

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: emailSender,
      pass: emailSenderPassword,
    },
  })

  const safeUserEmail = escapeHtml(userEmail)

  const hasHostedBackendUrl = Boolean(
    process.env.URL?.trim() ||
      process.env.DEPLOY_PRIME_URL?.trim() ||
      process.env.DEPLOY_URL?.trim() ||
      process.env.VERCEL_URL?.trim(),
  )
  const baseUrl = process.env.BACKEND_URL?.trim()
    ? process.env.BACKEND_URL.trim().replace(/\/+$/, "")
    : hasHostedBackendUrl
      ? getBackendBaseUrl()
      : getRequiredEnv("BACKEND_URL").replace(/\/+$/, "")
  const encodedToken = encodeURIComponent(approvalToken)
  const verifyUrl = `${baseUrl}/api/auth/verify-admin/${encodedToken}?action=approve`
  const rejectUrl = `${baseUrl}/api/auth/verify-admin/${encodedToken}?action=reject`

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <meta name="color-scheme" content="dark">
      <meta name="supported-color-schemes" content="dark">
      <title>Administrator Access Review | Matchday Booking Engine</title>
      <style>
        @media only screen and (max-width: 560px) {
          .email-shell { padding: 20px 12px !important; }
          .email-pad { padding: 28px 22px !important; }
          .email-action { display: block !important; width: 100% !important; }
          .email-gap { display: block !important; height: 12px !important; width: 100% !important; }
        }
      </style>
    </head>
    <body style="margin: 0; padding: 0; background-color: #11100e; color: #f2ebdd; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; -webkit-font-smoothing: antialiased;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width: 100%; background: #11100e;">
        <tr>
          <td class="email-shell" align="center" style="padding: 44px 20px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width: 100%; max-width: 600px; background-color: #1b1915; border: 1px solid rgba(242,235,221,0.14); border-radius: 24px; overflow: hidden; box-shadow: 0 28px 80px rgba(0, 0, 0, 0.42);">
              <tr>
                <td height="3" style="height: 3px; background: linear-gradient(90deg, #d6c19b 0%, rgba(214,193,155,0.35) 100%); font-size: 0; line-height: 0;">&nbsp;</td>
              </tr>
              <tr>
                <td class="email-pad" style="padding: 40px 42px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td width="42" valign="middle">
                        <div style="width: 36px; height: 36px; border: 1px solid rgba(214,193,155,0.45); border-radius: 10px; color: #d6c19b; font-family: Manrope, Inter, sans-serif; font-size: 17px; font-weight: 700; line-height: 36px; text-align: center;">M</div>
                      </td>
                      <td valign="middle" style="padding-left: 12px;">
                        <p style="margin: 0; color: #f2ebdd; font-family: Manrope, Inter, sans-serif; font-size: 12px; font-weight: 700; letter-spacing: 0.08em;">VELOCE PITCH</p>
                        <p style="margin: 4px 0 0; color: #a79b89; font-size: 9px; letter-spacing: 0.16em; text-transform: uppercase;">Guest services</p>
                      </td>
                      <td align="right" valign="middle" style="color: #d6c19b; font-size: 9px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase;">Administrator review</td>
                    </tr>
                  </table>

                  <p style="margin: 34px 0 12px; color: #d6c19b; font-size: 10px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase;">Account services</p>
                  <h1 style="margin: 0; color: #f2ebdd; font-family: Manrope, Inter, sans-serif; font-size: 32px; font-weight: 600; line-height: 1.18; letter-spacing: -0.02em;">Administrator access request</h1>
                  <p style="margin: 18px 0 26px; color: #c9c0b1; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 15px; line-height: 1.75;">
                    A request for administrator access is ready for your review. Please review the applicant's details below before approving or declining access.
                  </p>

                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #11100e; border: 1px solid rgba(242,235,221,0.12); border-radius: 14px;">
                    <tr>
                      <td style="padding: 18px 20px;">
                        <p style="margin: 0 0 8px; color: #a79b89; font-size: 9px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;">Applicant email address</p>
                        <p style="margin: 0; color: #f2ebdd; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; line-height: 1.6; word-break: break-word;">${safeUserEmail}</p>
                      </td>
                    </tr>
                  </table>

                  <table role="presentation" class="email-actions" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top: 30px;">
                    <tr>
                      <td class="email-action" width="50%" align="left" valign="top">
                        <a href="${escapeHtml(verifyUrl)}" target="_blank" style="display: block; padding: 14px 12px; background-color: #d6c19b; border: 1px solid #d6c19b; border-radius: 999px; color: #11100e; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; font-weight: 700; line-height: 1.2; text-align: center; text-decoration: none;">
                          Approve request
                        </a>
                      </td>
                      <td class="email-gap" width="16" style="width: 16px; font-size: 0;">&nbsp;</td>
                      <td class="email-action" width="50%" align="right" valign="top">
                        <a href="${escapeHtml(rejectUrl)}" target="_blank" style="display: block; padding: 14px 12px; background-color: transparent; border: 1px solid rgba(242,235,221,0.22); border-radius: 999px; color: #f2ebdd; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; font-weight: 600; line-height: 1.2; text-align: center; text-decoration: none;">
                          Decline request
                        </a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="padding: 18px 42px; border-top: 1px solid rgba(242,235,221,0.1); color: #8f8576; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 10px; line-height: 1.7;">
                  This confidential notice was sent automatically by Matchday Booking Engine. If you did not initiate this request, please decline it.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `

  const safeEmailSubject = userEmail.replace(/[\r\n]+/g, " ")

  await transporter.sendMail({
    from: `"Matchday Booking Engine | Administrator Services" <${emailSender}>`,
    to: emailTo,
    subject: `Administrator access request: ${safeEmailSubject}`,
    html: htmlContent,
  })
}

export const sendPasswordResetEmail = async (
  userEmail: string,
  resetToken: string,
): Promise<void> => {
  const emailSender = getRequiredEnv("EMAIL_SENDER")
  const emailSenderPassword = getRequiredEnv("EMAIL_SENDER_PASSWORD")

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: emailSender,
      pass: emailSenderPassword,
    },
  })

  const hasHostedClientUrl = Boolean(
    process.env.URL?.trim() ||
      process.env.DEPLOY_PRIME_URL?.trim() ||
      process.env.DEPLOY_URL?.trim() ||
      process.env.VERCEL_URL?.trim() ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim(),
  )
  const baseUrl = process.env.CLIENT_URL?.trim()
    ? process.env.CLIENT_URL.trim().replace(/\/+$/, "")
    : hasHostedClientUrl
      ? getClientBaseUrl()
      : getRequiredEnv("CLIENT_URL").replace(/\/+$/, "")
  const resetUrl = `${baseUrl}/reset-password/${encodeURIComponent(resetToken)}`
  const safeResetUrl = escapeHtml(resetUrl)

  await transporter.sendMail({
    from: `"Matchday Booking Engine | Account Services" <${emailSender}>`,
    to: userEmail,
    subject: "Reset your password | Matchday Booking Engine",
    html: `
      <!doctype html>
      <html lang="en">
        <body style="margin:0;padding:40px 20px;background:#11100e;color:#f2ebdd;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
          <main style="max-width:600px;margin:0 auto;padding:36px;background:#1b1915;border:1px solid rgba(242,235,221,.14);border-radius:20px;">
            <p style="margin:0;color:#d6c19b;font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;">Matchday Booking Engine · Guest Services</p>
            <h1 style="margin:24px 0 12px;font-family:Manrope,Inter,sans-serif;font-size:28px;font-weight:600;">Reset your password</h1>
            <p style="color:#c9c0b1;font-size:15px;line-height:1.7;">We received a request to update your account password. Use the secure link below within one hour. If you did not request this change, no further action is required.</p>
            <p style="margin:28px 0;">
              <a href="${safeResetUrl}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#d6c19b;color:#11100e;font-size:14px;font-weight:700;text-decoration:none;">Reset password</a>
            </p>
            <p style="color:#8f8576;font-size:12px;line-height:1.6;">For your protection, this single-use link expires in one hour.</p>
          </main>
        </body>
      </html>
    `,
  })
}
