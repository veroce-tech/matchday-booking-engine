export type FixtureTimingStatus =
  | "available"
  | "booking-closed"
  | "in-progress"
  | "finished"
  | "unavailable"

export interface FixtureScheduleLike {
  date: string
  time: string
}

export const BOOKING_CUTOFF_MS = 72 * 60 * 60 * 1000
export const MATCH_DURATION_MS = 120 * 60 * 1000
export const POST_MATCH_RETENTION_MS = 12 * 60 * 60 * 1000

const padTwo = (value: number) => String(value).padStart(2, "0")

export const parseFixtureKickoffUtc = (
  date: Date | string,
  time: string,
): number | null => {
  const parsedDate = date instanceof Date ? date : new Date(date)
  const timeParts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (Number.isNaN(parsedDate.getTime()) || !timeParts) {
    return null
  }

  return Date.UTC(
    parsedDate.getUTCFullYear(),
    parsedDate.getUTCMonth(),
    parsedDate.getUTCDate(),
    Number(timeParts[1]),
    Number(timeParts[2]),
  )
}

export const toUtcFixtureDateTime = (
  localDate: string,
  localTime: string,
): { date: string; time: string } | null => {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate)
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(localTime)
  if (!dateMatch || !timeMatch) return null

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])

  const localMoment = new Date(year, month - 1, day, hour, minute, 0, 0)
  if (
    Number.isNaN(localMoment.getTime()) ||
    localMoment.getFullYear() !== year ||
    localMoment.getMonth() !== month - 1 ||
    localMoment.getDate() !== day
  ) {
    return null
  }

  return {
    date: `${localMoment.getUTCFullYear()}-${padTwo(localMoment.getUTCMonth() + 1)}-${padTwo(localMoment.getUTCDate())}`,
    time: `${padTwo(localMoment.getUTCHours())}:${padTwo(localMoment.getUTCMinutes())}`,
  }
}

export const fromUtcFixtureDateTime = (
  utcDate: string,
  utcTime: string,
): { date: string; time: string } | null => {
  const kickoff = parseFixtureKickoffUtc(utcDate, utcTime)
  if (kickoff === null) return null

  const localMoment = new Date(kickoff)
  return {
    date: `${localMoment.getFullYear()}-${padTwo(localMoment.getMonth() + 1)}-${padTwo(localMoment.getDate())}`,
    time: `${padTwo(localMoment.getHours())}:${padTwo(localMoment.getMinutes())}`,
  }
}

export const formatFixtureKickoffDate = (
  date: string,
  time: string,
  dateStyle: "short" | "medium" | "long" = "medium",
): string => {
  const kickoff = parseFixtureKickoffUtc(date, time)
  if (kickoff === null) {
    const parsedDate = new Date(date)
    return Number.isNaN(parsedDate.getTime())
      ? date
      : new Intl.DateTimeFormat("en-US", { dateStyle }).format(parsedDate)
  }

  return new Intl.DateTimeFormat("en-US", { dateStyle }).format(
    new Date(kickoff),
  )
}

export const formatFixtureKickoffTime = (
  date: string,
  time: string,
): string => {
  const kickoff = parseFixtureKickoffUtc(date, time)
  if (kickoff === null) return time

  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(kickoff))
}

export const getFixtureTimingStatus = (
  fixture: FixtureScheduleLike,
  now = Date.now(),
): FixtureTimingStatus => {
  const kickoff = parseFixtureKickoffUtc(fixture.date, fixture.time)
  if (kickoff === null) {
    return "unavailable"
  }

  const timeUntilKickoff = kickoff - now

  if (timeUntilKickoff > BOOKING_CUTOFF_MS) return "available"
  if (timeUntilKickoff > 0) return "booking-closed"
  if (now < kickoff + MATCH_DURATION_MS) return "in-progress"
  return "finished"
}

export const getFixtureTimingMessage = (
  status: FixtureTimingStatus,
): string => {
  switch (status) {
    case "booking-closed":
      return "Ticket sales have closed (within 72 hours of kickoff)."
    case "in-progress":
      return "Match in progress"
    case "finished":
      return "Match Ended"
    case "unavailable":
      return "Match time unavailable"
    case "available":
      return "Tickets available"
  }
}

export const isFixtureVisibleInActiveSchedule = (
  fixture: FixtureScheduleLike,
  now = Date.now(),
): boolean => {
  const kickoff = parseFixtureKickoffUtc(fixture.date, fixture.time)
  if (kickoff === null) return true
  return now <= kickoff + MATCH_DURATION_MS + POST_MATCH_RETENTION_MS
}

export const getDefaultBookableFixtureKey = <T extends FixtureScheduleLike>(
  options: ReadonlyArray<{ key: string; fixture: T }>,
  now = Date.now(),
): string => {
  let closestKey = ""
  let closestCutoff = Number.POSITIVE_INFINITY

  for (const option of options) {
    if (getFixtureTimingStatus(option.fixture, now) !== "available") continue
    const kickoff = parseFixtureKickoffUtc(
      option.fixture.date,
      option.fixture.time,
    )
    if (kickoff === null) continue
    const cutoff = kickoff - BOOKING_CUTOFF_MS
    if (cutoff < closestCutoff) {
      closestCutoff = cutoff
      closestKey = option.key
    }
  }

  return closestKey || (options[0]?.key ?? "")
}
