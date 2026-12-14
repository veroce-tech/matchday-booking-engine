import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom"
import AdminLogIn from "./components/AdminLogIn"
import AdminSignUp from "./components/AdminSignUp"
import BookingDetails from "./components/BookingDetails"
import BookingForm from "./components/BookingForm"
import BookingHistory from "./components/BookingHistory"
import Dashboard from "./components/Dashboard"
import FAQ from "./components/FAQ"
import Fixtures from "./components/Fixtures"
import FixtureHistory from "./components/FixtureHistory"
import Guideline from "./components/Guideline"
import LogIn from "./components/LogIn"
import ManageFixtures from "./components/ManageFixtures"
import NavBar from "./components/NavBar"
import PasswordReset from "./components/PasswordReset"
import PaymentCancel from "./components/PaymentCancel"
import PaymentSuccess from "./components/PaymentSuccess"
import Profile from "./components/Profile"
import SafepayCheckout from "./components/SafepayCheckout"
import SignUp from "./components/SignUp"
import UserLogIn from "./components/UserLogIn"
import UserSignUp from "./components/UserSignUp"
import { useAuth, type User } from "./context/AuthContext"

function Layout() {
  const { user } = useAuth()
  return (
    <div className="flex min-h-screen w-full flex-col text-text-primary">
      <NavBar />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-border-subtle bg-surface/40 px-5 py-10 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
            <div className="max-w-md">
              <p className="font-display text-sm font-semibold tracking-[0.12em] text-beige">
                VELOCE PITCH
              </p>
              <p className="mt-2 text-xs leading-6 text-text-muted">
                Curated stadium seating, real-time seat holds, and transparent
                USD pricing from $0.05 to $0.10 per seat via Safepay Sandbox
                checkout.
              </p>
            </div>
            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-text-muted"
            >
              <NavLink
                to="/dashboard"
                className="transition-colors hover:text-champagne"
              >
                Discover
              </NavLink>
              <NavLink
                to="/fixtures"
                className="transition-colors hover:text-champagne"
              >
                Fixtures
              </NavLink>
              {user?.role === "admin" && (
                <NavLink
                  to="/fixture-history"
                  className="transition-colors hover:text-champagne"
                >
                  Fixture history
                </NavLink>
              )}
              <NavLink
                to="/booking/form"
                className="transition-colors hover:text-champagne"
              >
                Reserve seats
              </NavLink>
              <NavLink
                to="/guideline"
                className="transition-colors hover:text-champagne"
              >
                The experience
              </NavLink>
              <NavLink
                to="/faq"
                className="transition-colors hover:text-champagne"
              >
                Guest services
              </NavLink>
            </nav>
          </div>
          <div className="mt-8 flex flex-col justify-between gap-3 border-t border-border-subtle pt-5 text-[0.7rem] uppercase tracking-[0.16em] text-text-muted/80 sm:flex-row sm:items-center">
            <p>Veloce Pitch · Matchday Booking Engine</p>
            <p>Reservations close 72 hours before kickoff</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

function RequireUser({ role }: { role?: User["role"] }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12">
        <div
          className="luxury-card flex items-center gap-3 p-6 text-sm text-text-muted"
          role="status"
        >
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
          Confirming your account session...
        </div>
      </div>
    )
  }
  if (!user) {
    const from = `${location.pathname}${location.search}`
    return <Navigate to="/login" state={{ from }} replace />
  }
  if (role && user.role !== role) {
    return <Navigate to="/dashboard" replace />
  }

  return <Outlet />
}

function App() {
  return (
    <div className="min-h-screen bg-background">
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Navigate to="dashboard" />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="signup" element={<SignUp />}>
            <Route path="admin_signup" element={<AdminSignUp />} />
            <Route path="user_signup" element={<UserSignUp />} />
          </Route>
          <Route path="login" element={<LogIn />}>
            <Route path="admin_login" element={<AdminLogIn />} />
            <Route path="user_login" element={<UserLogIn />} />
          </Route>
          <Route path="fixtures" element={<Fixtures />} />
          <Route path="guideline" element={<Guideline />} />
          <Route path="faq" element={<FAQ />} />
          <Route path="forgot-password" element={<PasswordReset />} />
          <Route path="reset-password/:token" element={<PasswordReset />} />
          <Route element={<RequireUser />}>
            <Route path="profile" element={<Profile />} />
            <Route path="booking/form" element={<BookingForm />} />
            <Route path="checkout/safepay" element={<SafepayCheckout />} />
            <Route path="history" element={<BookingHistory />} />
            <Route path="history/:bookingId" element={<BookingDetails />} />
            <Route path="payment/success" element={<PaymentSuccess />} />
          </Route>
          <Route element={<RequireUser role="admin" />}>
            <Route path="admin/fixtures" element={<ManageFixtures />} />
            <Route path="fixture-history" element={<FixtureHistory />} />
          </Route>
          <Route path="payment/cancel" element={<PaymentCancel />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </div>
  )
}

export default App
