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
  getFixtureHistory,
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
  cancelPendingCheckout,
  completeLocalSandboxPayment,
  verifySafepayPayment,
} from "../controllers/paymentController.js"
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
router.get("/fixture/history", authenticate, requireAdmin, getFixtureHistory)
router.get("/fixture/:fixtureId/seats", getFixtureSeats)
router.get("/booking/history", authenticate, getBookingHistory)
router.post("/booking", bookingRateLimit, authenticate, createBooking)
router.get("/payment/verify", authenticate, verifySafepayPayment)
router.post(
  "/payment/cancel",
  bookingRateLimit,
  authenticate,
  cancelPendingCheckout,
)
router.post(
  "/payment/sandbox-complete",
  bookingRateLimit,
  authenticate,
  completeLocalSandboxPayment,
)
router.get("/booking/:bookingId", authenticate, getBookingDetails)
router.delete(
  "/booking/:bookingId",
  bookingRateLimit,
  authenticate,
  cancelBooking,
)

export default router
