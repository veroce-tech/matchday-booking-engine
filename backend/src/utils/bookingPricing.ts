import type { BookingCategory } from "../models/Booking.js"

export const CATEGORY_PRICES: Record<BookingCategory, number> = {
  "pitch-side": 10,
  "lower-tier": 8,
  "upper-tier": 5,
}
