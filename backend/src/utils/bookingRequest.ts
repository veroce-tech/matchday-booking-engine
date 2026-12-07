import { createHash } from "node:crypto"

export const hashBookingRequest = (
  fixtureId: string,
  category: string,
  seats: string[],
) =>
  createHash("sha256")
    .update(JSON.stringify([fixtureId, category, [...seats].sort()]))
    .digest("hex")
