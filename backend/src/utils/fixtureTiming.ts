export const BOOKING_CUTOFF_MS = 72 * 60 * 60 * 1000
export const MATCH_DURATION_MS = 120 * 60 * 1000
export const POST_MATCH_RETENTION_MS = 12 * 60 * 60 * 1000

export type FixtureTimingStatus =
  | "available"
  | "booking-closed"
  | "in-progress"
  | "finished"
  | "unavailable"

export const getFixtureKickoffTimestamp = (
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

export const getFixtureTimingStatus = (
  date: Date | string,
  time: string,
  now = Date.now(),
): FixtureTimingStatus => {
  const kickoff = getFixtureKickoffTimestamp(date, time)
  if (kickoff === null) {
    return "unavailable"
  }

  const timeUntilKickoff = kickoff - now

  if (timeUntilKickoff > BOOKING_CUTOFF_MS) return "available"
  if (timeUntilKickoff > 0) return "booking-closed"
  if (now < kickoff + MATCH_DURATION_MS) return "in-progress"
  return "finished"
}

export const isFixtureVisibleInActiveSchedule = (
  date: Date | string,
  time: string,
  now = Date.now(),
): boolean => {
  const kickoff = getFixtureKickoffTimestamp(date, time)
  if (kickoff === null) return true
  return now <= kickoff + MATCH_DURATION_MS + POST_MATCH_RETENTION_MS
}
