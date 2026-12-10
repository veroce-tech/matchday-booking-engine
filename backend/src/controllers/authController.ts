import type { Request, Response } from "express"
import { createHash, randomBytes } from "node:crypto"
import { z } from "zod"
import { User, type IUser } from "../models/User.js"
import {
  ADMIN_APPROVAL_TTL_MS,
  clearAuthCookie,
  createAdminApprovalToken,
  createAuthToken,
  hashAdminApprovalToken,
  isPrivilegedAdminEmail,
  setAuthCookie,
} from "../utils/auth.js"
import {
  sendAdminApprovalEmail,
  sendPasswordResetEmail,
} from "../utils/sendMail.js"
import { hashPassword, verifyPassword } from "../utils/password.js"
import {
  isValidName,
  NAME_VALIDATION_MESSAGE,
} from "../utils/nameValidation.js"

const signupNameSchema = z
  .string()
  .max(64)
  .refine((value) => value === "" || isValidName(value), {
    message: NAME_VALIDATION_MESSAGE,
  })

const emailSchema = z
  .string()
  .trim()
  .pipe(z.email({ message: "Enter a valid email address." }))
  .transform((email) => email.toLowerCase())

const signUpSchema = z.strictObject({
  username: signupNameSchema,
  email: emailSchema,
  password: z
    .string()
    .min(8, {
      message: "Your password must be at least eight characters long.",
    })
    .max(128, {
      message: "Your password must be no more than 128 characters long.",
    }),
  role: z.enum(["user", "admin"]),
})

const logInSchema = z.strictObject({
  email: emailSchema,
  password: z
    .string()
    .min(1, { message: "Enter your password." })
    .max(128, { message: "Your password must be no more than 128 characters long." }),
  role: z.enum(["user", "admin"]),
})

const passwordResetRequestSchema = z.strictObject({ email: emailSchema })
const passwordResetSchema = z.strictObject({
  password: z
    .string()
    .min(8, {
      message: "Your password must be at least eight characters long.",
    })
    .max(128, {
      message: "Your password must be no more than 128 characters long.",
    }),
})

const passwordChangeSchema = z.strictObject({
  currentPassword: z
    .string()
    .min(1, { message: "Enter your current password." })
    .max(128, {
      message: "Your password must be no more than 128 characters long.",
    }),
  newPassword: z
    .string()
    .min(8, {
      message: "Your new password must be at least eight characters long.",
    })
    .max(128, {
      message: "Your password must be no more than 128 characters long.",
    }),
})

const profileUpdateSchema = z.strictObject({
  username: z
    .string()
    .min(1, { message: "Enter your name." })
    .max(64)
    .refine(isValidName, { message: NAME_VALIDATION_MESSAGE }),
  email: emailSchema,
})

const getAuthValidationErrors = (error: z.ZodError) =>
  z.flattenError(error).fieldErrors

// Privileged administrator identities are managed in utils/auth.ts.

const isDuplicateKeyError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000

const publicUser = (
  user: Pick<IUser, "_id" | "username" | "email" | "role">,
) => ({
  username: user.username,
  email: user.email,
  _id: user._id.toString(),
  role: user.role,
})

const isApprovalToken = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f\d]{64}$/i.test(value)

const escapeApprovalHtml = (value: string) =>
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

const approvalPage = (
  title: string,
  message: string,
  token?: string,
  action?: "approve" | "reject",
) => {
  const safeTitle = escapeApprovalHtml(title)
  const safeMessage = escapeApprovalHtml(message)
  const actionLabel =
    action === "approve" ? "Approve administrator access" : "Decline access request"
  const actionBackground = action === "approve" ? "#d6c19b" : "transparent"
  const actionColor = action === "approve" ? "#11100e" : "#f2ebdd"
  const actionBorder =
    action === "approve" ? "1px solid #d6c19b" : "1px solid rgba(242,235,221,0.22)"
  const form =
    token && action
      ? `<form method="post" action="/api/auth/verify-admin/${token}" style="margin-top:32px;"><input type="hidden" name="action" value="${action}"><button type="submit" style="display:inline-flex;align-items:center;justify-content:center;min-width:220px;padding:14px 24px;border:${actionBorder};border-radius:999px;background:${actionBackground};color:${actionColor};font:600 14px/1.2 Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;letter-spacing:0.01em;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,0.22);">${actionLabel}</button></form>`
      : ""

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#11100e">
    <title>${safeTitle} | Matchday Booking Engine</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@500;600;700&display=swap" rel="stylesheet">
  </head>
  <body style="margin:0;min-height:100vh;padding:40px 20px;background:radial-gradient(circle at top right, rgba(214,193,155,0.12), transparent 28%), linear-gradient(180deg, #141310 0%, #11100e 100%);color:#f2ebdd;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;-webkit-font-smoothing:antialiased;">
    <main style="max-width:680px;margin:0 auto;overflow:hidden;background:rgba(27,25,21,0.98);border:1px solid rgba(242,235,221,0.14);border-radius:24px;box-shadow:0 28px 80px rgba(0,0,0,0.42);">
      <div style="height:3px;background:linear-gradient(90deg, #d6c19b 0%, rgba(214,193,155,0.35) 100%);"></div>
      <section style="padding:40px 36px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:30px;">
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="width:36px;height:36px;border:1px solid rgba(214,193,155,0.45);border-radius:10px;color:#d6c19b;font:700 17px/36px Manrope, Inter, sans-serif;text-align:center;">M</div>
            <div>
              <p style="margin:0;color:#f2ebdd;font:700 12px/1.2 Manrope, Inter, sans-serif;letter-spacing:0.08em;">VELOCE PITCH</p>
              <p style="margin:4px 0 0;color:#a79b89;font:600 9px/1.2 Inter, sans-serif;letter-spacing:0.16em;text-transform:uppercase;">Guest services</p>
            </div>
          </div>
          <p style="margin:0;color:#d6c19b;font:600 10px/1.2 Inter, sans-serif;letter-spacing:0.14em;text-transform:uppercase;">Administrator review</p>
        </div>

        <p style="margin:0 0 14px;color:#d6c19b;font:700 10px/1.4 Inter, sans-serif;letter-spacing:0.2em;text-transform:uppercase;">Account services</p>
        <h1 style="margin:0;color:#f2ebdd;font:600 34px/1.15 Manrope, Inter, sans-serif;letter-spacing:-0.02em;">${safeTitle}</h1>
        <p style="margin:18px 0 0;color:#c9c0b1;font:400 16px/1.75 Inter, sans-serif;max-width:56ch;">${safeMessage}</p>
        ${form}
      </section>
      <footer style="padding:18px 36px;border-top:1px solid rgba(242,235,221,0.1);color:#8f8576;font:400 11px/1.7 Inter, sans-serif;">
        Matchday Booking Engine &middot; Secure administrator access review
      </footer>
    </main>
  </body>
</html>`
}

export const signUp = async (req: Request, res: Response) => {
  try {
    const result = signUpSchema.safeParse(req.body)
    if (!result.success) {
      return res.status(400).json({ errors: getAuthValidationErrors(result.error) })
    }

    const { username, email, password, role } = result.data
    if (isPrivilegedAdminEmail(email) && role !== "admin") {
      return res.status(403).json({
        message:
          "This email address is reserved for administrator access. Select Administrator sign-in to continue.",
      })
    }

    const fallbackName =
      email
        .split("@")[0]
        .replace(/[^A-Za-z0-9.]/g, "")
        .slice(0, 64) || "guest"
    const name = (username || fallbackName).slice(0, 64)
    if (!isValidName(name)) {
      return res.status(400).json({
        errors: { username: [NAME_VALIDATION_MESSAGE] },
      })
    }

    const existingUser = await User.findOne({ email })
    if (existingUser) {
      return res.status(409).json({
        message:
          "An account with this email address already exists. Sign in or use a different email address.",
      })
    }

    const passwordHash = await hashPassword(password)

    if (role === "admin") {
      if (isPrivilegedAdminEmail(email)) {
        const user = await User.create({
          username: name,
          email,
          passwordHash,
          role,
          adminApproved: true,
        })
        setAuthCookie(
          res,
          createAuthToken(
            user._id.toString(),
            user.role,
            user.authVersion ?? 0,
          ),
        )
        return res.status(201).json({ user: publicUser(user) })
      }

      const { token, tokenHash } = createAdminApprovalToken()
      const pendingAdmin = await User.create({
        username: name,
        email,
        passwordHash,
        role,
        adminApproved: false,
        adminApprovalTokenHash: tokenHash,
        adminApprovalExpiresAt: new Date(Date.now() + ADMIN_APPROVAL_TTL_MS),
      })

      try {
        await sendAdminApprovalEmail(email, token)
      } catch (error) {
        console.error("Admin approval email could not be sent:", error)
        pendingAdmin.adminApprovalTokenHash = undefined
        pendingAdmin.adminApprovalExpiresAt = undefined
        await pendingAdmin.save()
        return res.status(202).json({
          message:
            "Your administrator access request is awaiting review, but we could not send the review email. Please try again later to request another email.",
        })
      }

      return res.status(202).json({
        message:
          "Your administrator access request has been received and is awaiting review.",
      })
    }

    const user = await User.create({
      username: name,
      email,
      passwordHash,
      role,
    })
    setAuthCookie(
      res,
      createAuthToken(user._id.toString(), user.role, user.authVersion ?? 0),
    )
    return res.status(201).json({ user: publicUser(user) })
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        message:
          "An account with this email address already exists. Please sign in to continue.",
      })
    }
    console.error("Account registration failed:", error)
    return res.status(500).json({
      message:
        "We could not complete your account request. Please try again shortly.",
    })
  }
}

export const logIn = async (req: Request, res: Response) => {
  try {
    const result = logInSchema.safeParse(req.body)
    if (!result.success) {
      return res.status(400).json({ errors: getAuthValidationErrors(result.error) })
    }

    const { email, password, role } = result.data
    if (isPrivilegedAdminEmail(email) && role !== "admin") {
      return res.status(403).json({
        message:
          "This email address is reserved for administrator access. Select Administrator sign-in to continue.",
      })
    }

    const user = await User.findOne({ email }).select(
      "+adminApproved +adminApprovalTokenHash +adminApprovalExpiresAt",
    )
    if (!user) {
      return res.status(401).json({
        message:
          "We could not verify those sign-in details. Check your information and try again.",
      })
    }

    const isMatch = await verifyPassword(password, user.passwordHash)
    if (!isMatch || user.role !== role) {
      return res.status(401).json({
        message:
          "We could not verify those sign-in details. Check your information and try again.",
      })
    }

    if (
      user.role === "admin" &&
      user.adminApproved !== true &&
      !isPrivilegedAdminEmail(email)
    ) {
      const approvalIsPending =
        user.adminApprovalTokenHash &&
        user.adminApprovalExpiresAt &&
        user.adminApprovalExpiresAt.getTime() > Date.now()

      if (!approvalIsPending) {
        const { token, tokenHash } = createAdminApprovalToken()
        user.adminApproved = false
        user.adminApprovalTokenHash = tokenHash
        user.adminApprovalExpiresAt = new Date(
          Date.now() + ADMIN_APPROVAL_TTL_MS,
        )
        await user.save()

        try {
          await sendAdminApprovalEmail(email, token)
        } catch (error) {
          console.error("Admin approval email could not be sent:", error)
          user.adminApprovalTokenHash = undefined
          user.adminApprovalExpiresAt = undefined
          await user.save()
          return res.status(202).json({
            message:
              "Your administrator access request remains under review, but we could not send the review email. Please try again later to request another email.",
          })
        }

        return res.status(202).json({
          message:
            "A new administrator access review email has been sent.",
        })
      }

      return res.status(202).json({
        message:
          "Your administrator access request is under review. Thank you for your patience.",
      })
    }

    setAuthCookie(
      res,
      createAuthToken(user._id.toString(), user.role, user.authVersion ?? 0),
    )
    return res.status(200).json({ user: publicUser(user) })
  } catch (error) {
    console.error("Sign-in failed:", error)
    return res.status(500).json({
      message:
        "We could not complete your sign-in. Please try again shortly.",
    })
  }
}

export const logOut = (_req: Request, res: Response) => {
  clearAuthCookie(res)
  return res
    .status(200)
    .json({ message: "You have signed out successfully." })
}

export const requestPasswordReset = async (req: Request, res: Response) => {
  const result = passwordResetRequestSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ errors: getAuthValidationErrors(result.error) })
  }

  try {
    const now = new Date()
    const token = randomBytes(32).toString("hex")
    const tokenHash = createHash("sha256").update(token).digest("hex")
    const user = await User.findOneAndUpdate(
      {
        email: result.data.email,
        $or: [
          { passwordResetExpiresAt: { $exists: false } },
          { passwordResetExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        },
      },
      { new: true },
    ).select("email")

    if (user) {
      try {
        await sendPasswordResetEmail(user.email, token)
      } catch (error) {
        console.error("Password-reset email could not be sent:", error)
        await User.updateOne(
          { _id: user._id, passwordResetTokenHash: tokenHash },
          {
            $unset: {
              passwordResetTokenHash: 1,
              passwordResetExpiresAt: 1,
            },
          },
        )
      }
    }

    return res.status(200).json({
      message:
        "If an account is registered with that email address, a secure password-reset link will arrive shortly.",
    })
  } catch (error) {
    console.error("Password-reset request failed:", error)
    return res.status(500).json({
      message:
        "We could not process your password-reset request. Please try again shortly.",
    })
  }
}

export const completePasswordReset = async (req: Request, res: Response) => {
  const token = req.params.token
  const result = passwordResetSchema.safeParse(req.body)
  if (
    typeof token !== "string" ||
    !/^[a-f\d]{64}$/i.test(token) ||
    !result.success
  ) {
    return res.status(400).json({
      message: "This password-reset request is invalid or incomplete.",
      ...(result.success
        ? {}
        : { errors: getAuthValidationErrors(result.error) }),
    })
  }

  const tokenHash = createHash("sha256").update(token).digest("hex")
  const resetQuery = {
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }

  try {
    const resetRequestExists = await User.exists(resetQuery)
    if (!resetRequestExists) {
      return res.status(410).json({
        message:
          "This password-reset link has expired or has already been used. Request a new link to continue.",
      })
    }

    const passwordHash = await hashPassword(result.data.password)
    const user = await User.findOneAndUpdate(
      resetQuery,
      {
        $set: { passwordHash },
        $inc: { authVersion: 1 },
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
        },
      },
      { new: true, runValidators: true },
    )

    if (!user) {
      return res.status(410).json({
        message:
          "This password-reset link has expired or has already been used. Request a new link to continue.",
      })
    }

    clearAuthCookie(res)
    return res.status(200).json({
      message:
        "Your password has been updated. You may now sign in with your new password.",
    })
  } catch (error) {
    console.error("Password-reset completion failed:", error)
    return res.status(500).json({
      message:
        "We could not update your password. Request a new reset link and try again.",
    })
  }
}

export const changePassword = async (req: Request, res: Response) => {
  const auth = req.auth
  if (!auth?.userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to update your password." })
  }

  const result = passwordChangeSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ errors: getAuthValidationErrors(result.error) })
  }

  try {
    const user = await User.findById(auth.userId).select("+passwordHash")
    if (!user) {
      return res
        .status(401)
        .json({ message: "Please sign in to update your password." })
    }

    const currentPasswordMatches = await verifyPassword(
      result.data.currentPassword,
      user.passwordHash,
    )
    if (!currentPasswordMatches) {
      return res
        .status(400)
        .json({ message: "Your current password is incorrect." })
    }

    const passwordHash = await hashPassword(result.data.newPassword)
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        authVersion: user.authVersion ?? 0,
      },
      {
        $set: { passwordHash },
        $inc: { authVersion: 1 },
      },
      { new: true, runValidators: true },
    )

    if (!updatedUser) {
      return res.status(409).json({
        message:
          "Your account changed while the password was being updated. Please sign in again.",
      })
    }

    setAuthCookie(
      res,
      createAuthToken(
        updatedUser._id.toString(),
        updatedUser.role,
        updatedUser.authVersion ?? 0,
      ),
    )
    return res.status(200).json({ message: "Your password has been updated." })
  } catch (error) {
    console.error("Password update failed:", error)
    return res.status(500).json({
      message: "We could not update your password. Please try again shortly.",
    })
  }
}

export const getMe = (req: Request, res: Response) => {
  if (!req.auth) {
    return res
      .status(401)
      .json({ message: "Please sign in to access your account." })
  }

  return res.status(200).json({
    user: {
      _id: req.auth.userId,
      username: req.auth.username,
      email: req.auth.email,
      role: req.auth.role,
    },
  })
}

const pendingAdminApprovalQuery = (token: string) => ({
  role: "admin" as const,
  adminApproved: false,
  adminApprovalTokenHash: hashAdminApprovalToken(token),
  adminApprovalExpiresAt: { $gt: new Date() },
})

export const reviewAdminApproval = async (req: Request, res: Response) => {
  const token = req.params.token
  const action = req.query.action
  if (
    !isApprovalToken(token) ||
    (action !== "approve" && action !== "reject")
  ) {
    return res
      .status(400)
      .type("html")
      .send(
        approvalPage(
          "Invalid administrator access request",
          "This administrator review link is invalid or incomplete. Request a new review email and try again.",
        ),
      )
  }

  try {
    const request = await User.exists(pendingAdminApprovalQuery(token))
    if (!request) {
      return res
        .status(410)
        .type("html")
        .send(
          approvalPage(
            "Administrator access request unavailable",
            "This administrator access request has expired or has already been completed. If access is still required, submit a new request from the sign-in page.",
          ),
        )
    }

    return res
      .status(200)
      .type("html")
      .send(
        approvalPage(
          action === "approve"
            ? "Approve administrator access"
            : "Decline administrator access",
          action === "approve"
            ? "Confirm that you would like to grant administrator access to this account."
            : "Confirm that you would like to decline this administrator access request.",
          token,
          action,
        ),
      )
  } catch (error) {
    console.error("Admin approval review failed:", error)
    return res
      .status(500)
      .type("html")
      .send(
        approvalPage(
          "Administrator review temporarily unavailable",
          "We could not display this administrator access request. Please try again shortly.",
        ),
      )
  }
}

export const completeAdminApproval = async (req: Request, res: Response) => {
  const token = req.params.token
  const action =
    typeof req.body === "object" && req.body !== null
      ? req.body.action
      : undefined
  if (
    !isApprovalToken(token) ||
    (action !== "approve" && action !== "reject")
  ) {
    return res
      .status(400)
      .type("html")
      .send(
        approvalPage(
          "Invalid administrator access request",
          "We could not verify this administrator access request. Return to the review email and try again.",
        ),
      )
  }

  try {
    const requestQuery = pendingAdminApprovalQuery(token)
    const user =
      action === "approve"
        ? await User.findOneAndUpdate(
            requestQuery,
            {
              $set: { adminApproved: true },
              $unset: {
                adminApprovalTokenHash: 1,
                adminApprovalExpiresAt: 1,
              },
            },
            { new: true },
          )
        : await User.findOneAndDelete(requestQuery)

    if (!user) {
      return res
        .status(410)
        .type("html")
        .send(
          approvalPage(
            "Administrator access request unavailable",
            "This administrator access request has expired or has already been completed.",
          ),
        )
    }

    return res
      .status(200)
      .type("html")
      .send(
        approvalPage(
          action === "approve"
            ? "Administrator access approved"
            : "Administrator access declined",
          action === "approve"
            ? "Administrator access has been approved. This account may now sign in."
            : "This administrator access request has been declined.",
        ),
      )
  } catch (error) {
    console.error("Admin approval completion failed:", error)
    return res
      .status(500)
      .type("html")
      .send(
        approvalPage(
          "Administrator review temporarily unavailable",
          "We could not complete this administrator access request. Please try again shortly.",
        ),
      )
  }
}

export const updateProfile = async (req: Request, res: Response) => {
  const auth = req.auth
  if (!auth?.userId) {
    return res
      .status(401)
      .json({ message: "Please sign in to update your account." })
  }

  const result = profileUpdateSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ errors: getAuthValidationErrors(result.error) })
  }

  const currentEmail = auth.email
  const nextEmail = result.data.email
  if (isPrivilegedAdminEmail(currentEmail) && nextEmail !== currentEmail) {
    return res.status(403).json({
      message:
        "The email address associated with this administrator account cannot be changed.",
    })
  }
  if (
    isPrivilegedAdminEmail(nextEmail) &&
    (!isPrivilegedAdminEmail(currentEmail) || auth.role !== "admin")
  ) {
    return res.status(403).json({
      message:
        "This email address is reserved for administrator access.",
    })
  }

  try {
    const user = await User.findByIdAndUpdate(auth.userId, result.data, {
      new: true,
      runValidators: true,
    }).select("-passwordHash")

    if (!user) {
      return res
        .status(404)
        .json({ message: "We could not locate the requested account." })
    }

    return res.status(200).json({ user: publicUser(user) })
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        message:
          "An account with this email address already exists. Choose a different email address.",
      })
    }

    console.error("Profile update error:", error)
    return res.status(500).json({
      message:
        "We could not update your account details. Please try again shortly.",
    })
  }
}
