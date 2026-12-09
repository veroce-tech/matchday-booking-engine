interface AuthResponse {
  message?: string
  errors?: Record<string, string[]>
  user?: unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export const getRedirectTarget = (state: unknown): string => {
  if (!isRecord(state) || typeof state.from !== "string") return "/dashboard"
  const from = state.from
  return from.startsWith("/") && !from.startsWith("//") ? from : "/dashboard"
}

export const parseAuthResponse = (value: unknown): AuthResponse => {
  if (!isRecord(value)) return {}

  const errors = isRecord(value.errors)
    ? Object.fromEntries(
        Object.entries(value.errors).filter(
          (entry): entry is [string, string[]] =>
            Array.isArray(entry[1]) &&
            entry[1].every((message) => typeof message === "string"),
        ),
      )
    : undefined

  return {
    ...(typeof value.message === "string" && value.message.trim()
      ? { message: value.message }
      : {}),
    ...(errors && Object.keys(errors).length > 0 ? { errors } : {}),
    ...(Object.hasOwn(value, "user") ? { user: value.user } : {}),
  }
}
