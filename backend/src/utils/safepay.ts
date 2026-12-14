import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { z } from "zod"

export type SafepayMode = "api" | "local_sandbox"

export interface SafepayConfig {
  environment: "sandbox"
  mode: SafepayMode
  apiBaseUrl: string
  checkoutBaseUrl: string
  apiKey: string
  v1Secret: string
  webhookSecret: string
}

export interface CheckoutSessionRequest {
  bookingId: string
  amountCents: number
  currency: "USD"
  customerEmail: string
  redirectUrl: string
  cancelUrl: string
}

export interface CheckoutSessionResult {
  tracker: string
  tbt: string
  checkoutUrl: string
  mode: SafepayMode
}

export interface SafepayTrackerVerification {
  tracker: string
  state: "paid" | "pending" | "failed" | "cancelled"
  reference?: string
  amountCents?: number
  currency?: string
}

export interface WebhookSignatureInput {
  rawBody: Buffer | string
  signatureHeader: string | undefined
  timestampHeader?: string | undefined
  secret?: string
}

const DEFAULT_API_BASE_URL = "https://sandbox.api.getsafepay.com"
const DEFAULT_CHECKOUT_BASE_URL = "https://sandbox.getsafepay.com/checkout"

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const readRequiredEnv = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Safepay configuration missing required value: ${name}.`)
  }
  return value
}

const validateSandboxUrl = (rawUrl: string, label: string): string => {
  const parsed = new URL(rawUrl)
  const isLocalHost =
    parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost"
  if (!isLocalHost && !parsed.hostname.includes("sandbox")) {
    throw new Error(
      `${label} must target a Safepay sandbox or localhost test URL.`,
    )
  }
  return rawUrl.replace(/\/+$/, "")
}

export const getSafepayConfig = (): SafepayConfig => {
  const environment = (process.env.SAFEPAY_ENVIRONMENT ?? "sandbox").trim()
  if (environment !== "sandbox") {
    throw new Error(
      "Only Safepay sandbox environment is permitted; live charges are disabled.",
    )
  }

  const modeRaw = (process.env.SAFEPAY_MODE ?? "local_sandbox").trim()
  if (modeRaw !== "api" && modeRaw !== "local_sandbox") {
    throw new Error("SAFEPAY_MODE must be 'api' or 'local_sandbox'.")
  }

  const apiBaseUrl = validateSandboxUrl(
    process.env.SAFEPAY_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL,
    "SAFEPAY_API_BASE_URL",
  )
  const checkoutBaseUrl = validateSandboxUrl(
    process.env.SAFEPAY_CHECKOUT_BASE_URL?.trim() || DEFAULT_CHECKOUT_BASE_URL,
    "SAFEPAY_CHECKOUT_BASE_URL",
  )

  const webhookSecret = readRequiredEnv("SAFEPAY_WEBHOOK_SECRET")
  const apiKey =
    modeRaw === "api"
      ? readRequiredEnv("SAFEPAY_API_KEY")
      : process.env.SAFEPAY_API_KEY?.trim() || "sec_sandbox_local"
  const v1Secret =
    modeRaw === "api"
      ? readRequiredEnv("SAFEPAY_V1_SECRET")
      : process.env.SAFEPAY_V1_SECRET?.trim() || "sfpy_sandbox_local_v1"

  if (
    modeRaw === "api" &&
    (/^(replace-with|sec_sandbox_demo)/i.test(apiKey) ||
      /^(replace-with|sfpy_sandbox_v1_secret_replace)/i.test(v1Secret))
  ) {
    throw new Error(
      "Configure real Safepay sandbox credentials before enabling SAFEPAY_MODE=api.",
    )
  }

  return {
    environment: "sandbox",
    mode: modeRaw,
    apiBaseUrl,
    checkoutBaseUrl,
    apiKey,
    v1Secret,
    webhookSecret,
  }
}

export const buildSafepayCheckoutUrl = (
  checkoutBaseUrl: string,
  params: {
    tracker: string
    tbt: string
    redirectUrl: string
    cancelUrl: string
  },
): string => {
  const url = new URL(checkoutBaseUrl)
  url.searchParams.set("env", "sandbox")
  url.searchParams.set("beacon", params.tracker)
  url.searchParams.set("tbt", params.tbt)
  url.searchParams.set("source", "hosted")
  url.searchParams.set("redirect_url", params.redirectUrl)
  url.searchParams.set("cancel_url", params.cancelUrl)
  return url.toString()
}

const safepayOrderResponseSchema = z.object({
  data: z
    .object({
      tracker: z.object({ token: z.string().min(1) }).optional(),
      token: z.string().min(1).optional(),
    })
    .optional(),
})

const safepayPassportResponseSchema = z.object({
  data: z.string().min(1),
})

const extractTrackerToken = (payload: unknown): string | null => {
  const parsed = safepayOrderResponseSchema.safeParse(payload)
  if (!parsed.success || !parsed.data.data) return null
  return parsed.data.data.tracker?.token ?? parsed.data.data.token ?? null
}

const postSafepayJson = async (
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<unknown> => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })

  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      isRecord(payload) &&
      isRecord(payload.status) &&
      typeof payload.status.message === "string"
        ? payload.status.message
        : `Safepay sandbox API returned HTTP ${response.status}.`
    throw new Error(message)
  }

  return payload
}

export const createSafepayCheckoutSession = async (
  input: CheckoutSessionRequest,
  config: SafepayConfig = getSafepayConfig(),
): Promise<CheckoutSessionResult> => {
  if (input.currency !== "USD") {
    throw new Error("Only USD checkout sessions are supported.")
  }

  if (config.mode === "local_sandbox") {
    const tracker = `track_${randomUUID()}`
    const tbt = `tbt_${randomUUID().replaceAll("-", "")}`
    const query = new URLSearchParams({
      bookingId: input.bookingId,
      tracker,
      tbt,
    })
    return {
      tracker,
      tbt,
      checkoutUrl: `/checkout/safepay?${query.toString()}`,
      mode: "local_sandbox",
    }
  }

  const orderPayload = await postSafepayJson(
    `${config.apiBaseUrl}/order/payments/v3/`,
    { "X-SFPY-MERCHANT-SECRET": config.v1Secret },
    {
      merchant_api_key: config.apiKey,
      amount: input.amountCents,
      currency: input.currency,
      intent: "CYBERSOURCE",
      mode: "payment",
      entry_mode: "raw",
      order_id: input.bookingId,
      metadata: {
        bookingId: input.bookingId,
        customerEmail: input.customerEmail,
      },
    },
  )
  const tracker = extractTrackerToken(orderPayload)
  if (!tracker) {
    throw new Error("Safepay order initialization returned no tracker token.")
  }

  const passportPayload = await postSafepayJson(
    `${config.apiBaseUrl}/client/passport/v1/token`,
    { "X-SFPY-MERCHANT-SECRET": config.v1Secret },
    { client: config.apiKey },
  )
  const passport = safepayPassportResponseSchema.safeParse(passportPayload)
  if (!passport.success) {
    throw new Error("Safepay passport token response was invalid.")
  }

  return {
    tracker,
    tbt: passport.data.data,
    checkoutUrl: buildSafepayCheckoutUrl(config.checkoutBaseUrl, {
      tracker,
      tbt: passport.data.data,
      redirectUrl: input.redirectUrl,
      cancelUrl: input.cancelUrl,
    }),
    mode: "api",
  }
}

const mapSafepayState = (
  rawState: string | undefined,
): SafepayTrackerVerification["state"] => {
  const normalized = (rawState ?? "").toUpperCase()
  if (
    normalized === "TRACKER_ENDED" ||
    normalized === "PAID" ||
    normalized === "SUCCEEDED"
  ) {
    return "paid"
  }
  if (normalized === "TRACKER_CANCELLED" || normalized === "CANCELLED") {
    return "cancelled"
  }
  if (normalized === "TRACKER_FAILED" || normalized === "FAILED") {
    return "failed"
  }
  return "pending"
}

export const fetchSafepayTrackerStatus = async (
  tracker: string,
  config: SafepayConfig = getSafepayConfig(),
): Promise<SafepayTrackerVerification> => {
  if (config.mode === "local_sandbox") {
    return { tracker, state: "pending" }
  }

  const response = await fetch(
    `${config.apiBaseUrl}/reporter/api/v1/payments/${encodeURIComponent(tracker)}`,
    {
      method: "GET",
      headers: { "X-SFPY-MERCHANT-SECRET": config.v1Secret },
      signal: AbortSignal.timeout(10_000),
    },
  )
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok || !isRecord(payload) || !isRecord(payload.data)) {
    throw new Error(
      `Unable to verify Safepay tracker status (HTTP ${response.status}).`,
    )
  }

  const data = payload.data
  const stateValue = typeof data.state === "string" ? data.state : undefined
  const reference = typeof data.reference === "string" ? data.reference : undefined
  const amountCents =
    typeof data.amount === "number" && Number.isInteger(data.amount)
      ? data.amount
      : undefined
  const currency = typeof data.currency === "string" ? data.currency : undefined

  return {
    tracker,
    state: mapSafepayState(stateValue),
    reference,
    amountCents,
    currency,
  }
}

export const computeSafepaySignature = (
  payload: Buffer | string,
  secret: string | Buffer,
  algorithm: "sha512" | "sha256" = "sha512",
): string => createHmac(algorithm, secret).update(payload).digest("hex")

const timingSafeHexEquals = (expectedHex: string, receivedHex: string) => {
  const cleanExpected = expectedHex.trim().toLowerCase()
  const cleanReceived = receivedHex.trim().toLowerCase()
  if (
    cleanExpected.length === 0 ||
    cleanExpected.length !== cleanReceived.length ||
    !/^[a-f\d]+$/.test(cleanReceived)
  ) {
    return false
  }
  return timingSafeEqual(
    Buffer.from(cleanExpected, "hex"),
    Buffer.from(cleanReceived, "hex"),
  )
}

export const verifySafepayWebhookSignature = ({
  rawBody,
  signatureHeader,
  timestampHeader,
  secret,
}: WebhookSignatureInput): boolean => {
  if (!signatureHeader || !signatureHeader.trim()) return false

  const resolvedSecret = secret ?? getSafepayConfig().webhookSecret
  if (!resolvedSecret) return false

  const trimmedHeader = signatureHeader.trim()
  const [prefix, explicitDigest] = trimmedHeader.includes("=")
    ? trimmedHeader.split("=", 2)
    : ["", trimmedHeader]
  const algorithms: Array<"sha512" | "sha256"> =
    prefix.toLowerCase() === "sha256"
      ? ["sha256"]
      : prefix.toLowerCase() === "sha512"
        ? ["sha512"]
        : ["sha512", "sha256"]

  const bodyText = Buffer.isBuffer(rawBody)
    ? rawBody.toString("utf8")
    : rawBody
  const payloads: Array<Buffer | string> = timestampHeader?.trim()
    ? [rawBody, `${timestampHeader.trim()}.${bodyText}`]
    : [rawBody]

  const keyVariants: Array<string | Buffer> = [resolvedSecret]
  if (/^[A-Za-z0-9+/=]+$/.test(resolvedSecret) && resolvedSecret.length >= 16) {
    keyVariants.push(Buffer.from(resolvedSecret, "base64"))
  }

  for (const algorithm of algorithms) {
    for (const candidatePayload of payloads) {
      for (const key of keyVariants) {
        const computed = computeSafepaySignature(
          candidatePayload,
          key,
          algorithm,
        )
        if (timingSafeHexEquals(computed, explicitDigest)) {
          return true
        }
      }
    }
  }

  return false
}
