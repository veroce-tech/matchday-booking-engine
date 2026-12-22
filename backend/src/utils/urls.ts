const normalizeUrlOrigin = (rawUrl: string): string | null => {
  try {
    return new URL(rawUrl).origin
  } catch {
    return null
  }
}

const normalizeVercelHostOrigin = (rawHost: string | undefined): string | null => {
  const trimmed = rawHost?.trim()
  if (!trimmed) return null
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return normalizeUrlOrigin(candidate)
}

export const getClientBaseUrl = (): string => {
  const explicit = process.env.CLIENT_URL?.trim()
  if (explicit) return explicit.replace(/\/+$/, "")

  const vercelProd = normalizeVercelHostOrigin(
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  )
  if (vercelProd) return vercelProd

  const vercelUrl = normalizeVercelHostOrigin(process.env.VERCEL_URL)
  if (vercelUrl) return vercelUrl

  return "http://localhost:5173"
}

export const getBackendBaseUrl = (fallbackPort = 5000): string => {
  const explicit = process.env.BACKEND_URL?.trim()
  if (explicit) return explicit.replace(/\/+$/, "")

  const vercelUrl = normalizeVercelHostOrigin(process.env.VERCEL_URL)
  if (vercelUrl) return vercelUrl

  return `http://localhost:${fallbackPort}`
}

export const buildAllowedOrigins = (urls: URL[]): Set<string> => {
  const origins = new Set<string>()
  for (const url of urls) {
    origins.add(url.origin)
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      const loopback = new URL(url.origin)
      loopback.hostname =
        url.hostname === "localhost" ? "127.0.0.1" : "localhost"
      origins.add(loopback.origin)
    }
  }
  return origins
}

export const resolveAllowedOrigins = (fallbackPort = 5000): Set<string> => {
  const candidates: string[] = [
    getClientBaseUrl(),
    getBackendBaseUrl(fallbackPort),
  ]

  const vercelHosts = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]
  for (const host of vercelHosts) {
    const origin = normalizeVercelHostOrigin(host)
    if (origin) candidates.push(origin)
  }

  const extraOrigins = process.env.CORS_ORIGINS ?? ""
  for (const entry of extraOrigins.split(",")) {
    const trimmed = entry.trim()
    if (trimmed) candidates.push(trimmed)
  }

  const parsedUrls: URL[] = []
  for (const candidate of candidates) {
    try {
      parsedUrls.push(new URL(candidate))
    } catch {
      throw new Error(`Invalid origin URL configuration: ${candidate}`)
    }
  }

  return buildAllowedOrigins(parsedUrls)
}
