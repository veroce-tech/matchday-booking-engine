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
  getBookingHistory,
  getFixtureSeats,
} from "../controllers/bookingController.js"

const router = Router()

router.post("/signup", signUp)
router.post("/login", logIn)
router.post("/logout", logOut)
router.post("/password-reset/request", requestPasswordReset)
router.post("/password-reset/:token", completePasswordReset)
router.patch("/password", authenticate, changePassword)
router.get("/me", authenticate, getMe)
router.get("/verify-admin/:token", reviewAdminApproval)
router.post("/verify-admin/:token", completeAdminApproval)
router.patch("/profile", authenticate, updateProfile)
router.post("/fixture", authenticate, requireAdmin, newFixture)
router.put("/fixture/:id", authenticate, requireAdmin, updateFixture)
router.delete("/fixture/:id", authenticate, requireAdmin, deleteFixture)
router.get("/get_fixtures", getFixtures)
router.get("/fixture/:fixtureId/seats", getFixtureSeats)
router.get("/booking/history", authenticate, getBookingHistory)
router.post("/booking", authenticate, createBooking)

export default router
