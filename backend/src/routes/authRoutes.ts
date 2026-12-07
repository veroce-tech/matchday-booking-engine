import { Router } from "express"
import {
  changePassword,
  completeAdminApproval,
  getMe,
  logIn,
  logOut,
  requestPasswordReset,
  completePasswordReset,
  reviewAdminApproval,
  signUp,
  updateProfile,
} from "../controllers/authController.js"
import {
  deleteFixture,
  getFixtures,
  newFixture,
  updateFixture,
} from "../controllers/fixtureController.js"
import { authenticate, requireAdmin } from "../middleware/authentication.js"
import {
  createBooking,
  cancelBooking,
  getBookingDetails,
  getBookingHistory,
  getFixtureSeats,
} from "../controllers/bookingController.js"
import {
  apiRateLimit,
  accountRateLimit,
  bookingRateLimit,
  fixtureMutationRateLimit,
  passwordResetCompleteRateLimit,
  passwordResetRequestRateLimit,
} from "../middleware/rateLimit.js"

const router = Router()

router.use(apiRateLimit)
router.post("/signup", accountRateLimit, signUp)
router.post("/login", accountRateLimit, logIn)
router.post("/logout", logOut)
router.post(
  "/password-reset/request",
  passwordResetRequestRateLimit,
  requestPasswordReset,
)
router.post(
  "/password-reset/:token",
  passwordResetCompleteRateLimit,
  completePasswordReset,
)
router.patch("/password", accountRateLimit, authenticate, changePassword)
router.get("/me", authenticate, getMe)
router.get("/verify-admin/:token", reviewAdminApproval)
router.post("/verify-admin/:token", accountRateLimit, completeAdminApproval)
router.patch("/profile", accountRateLimit, authenticate, updateProfile)
router.post(
  "/fixture",
  fixtureMutationRateLimit,
  authenticate,
  requireAdmin,
  newFixture,
)
router.put(
  "/fixture/:id",
  fixtureMutationRateLimit,
  authenticate,
  requireAdmin,
  updateFixture,
)
router.delete(
  "/fixture/:id",
  fixtureMutationRateLimit,
  authenticate,
  requireAdmin,
  deleteFixture,
)
router.get("/get_fixtures", getFixtures)
router.get("/fixture/:fixtureId/seats", getFixtureSeats)
router.get("/booking/history", authenticate, getBookingHistory)
router.post("/booking", bookingRateLimit, authenticate, createBooking)
router.get("/booking/:bookingId", authenticate, getBookingDetails)
router.delete(
  "/booking/:bookingId",
  bookingRateLimit,
  authenticate,
  cancelBooking,
)

export default router
