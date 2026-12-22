const getEnvVar = (key: string): string | undefined => {
  const env: unknown = import.meta.env
  if (typeof env !== "object" || env === null) return undefined
  const value: unknown = Reflect.get(env, key)
  return typeof value === "string" ? value : undefined
}

export const normalizeBaseUrl = (value: string | undefined): string =>
  value ? value.trim().replace(/\/+$/, "") : ""

export const getApiBaseUrl = (overrideBaseUrl?: string): string =>
  normalizeBaseUrl(overrideBaseUrl ?? getEnvVar("VITE_API_BASE_URL"))

export const apiUrl = (path: string, overrideBaseUrl?: string): string => {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  const baseUrl = getApiBaseUrl(overrideBaseUrl)
  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath
}

export const getSocketUrl = (
  overrideSocketUrl?: string,
  overrideApiBaseUrl?: string,
): string | undefined => {
  const socketBase = normalizeBaseUrl(
    overrideSocketUrl ?? getEnvVar("VITE_SOCKET_URL"),
  )
  if (socketBase) return socketBase
  const apiBase = getApiBaseUrl(overrideApiBaseUrl)
  return apiBase || undefined
}

export const isLiveSocketsEnabled = (overrideFlag?: string): boolean => {
  const raw = overrideFlag ?? getEnvVar("VITE_LIVE_SOCKETS")
  return raw?.trim().toLowerCase() !== "false"
}
