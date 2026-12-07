import { Navigate, NavLink, Outlet, Route, Routes } from "react-router-dom"
import AdminLogIn from "./components/AdminLogIn"
import AdminSignUp from "./components/AdminSignUp"
import BookingForm from "./components/BookingForm"
import BookingHistory from "./components/BookingHistory"
import BookingDetails from "./components/BookingDetails"
import Dashboard from "./components/Dashboard"
import FAQ from "./components/FAQ"
import Fixtures from "./components/Fixtures"
import Guideline from "./components/Guideline"
import LogIn from "./components/LogIn"
import ManageFixtures from "./components/ManageFixtures"
import NavBar from "./components/NavBar"
import Profile from "./components/Profile"
import SignUp from "./components/SignUp"
import UserLogIn from "./components/UserLogIn"
import UserSignUp from "./components/UserSignUp"
import { useAuth, type User } from "./context/AuthContext"
import PaymentSuccess from "./components/PaymentSuccess"
import PaymentCancel from "./components/PaymentCancel"
import PasswordReset from "./components/PasswordReset"

function Layout() {
  return (
    <div className="flex min-h-screen w-full flex-col text-text-primary">
      <NavBar />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-border-subtle bg-surface/25 px-5 py-6 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 text-xs text-text-muted sm:flex-row sm:items-center">
          <p className="font-display text-sm font-semibold tracking-[0.08em] text-beige">
            VELOCE PITCH{" "}
            <span className="font-sans font-normal text-text-muted">
              · Matchday reservations
            </span>
          </p>
          <nav aria-label="Footer navigation" className="flex gap-5">
            <NavLink
              to="/fixtures"
              className="transition-colors hover:text-champagne"
            >
              Fixtures
            </NavLink>
            <NavLink
              to="/booking/form"
              className="transition-colors hover:text-champagne"
            >
              Booking
            </NavLink>
            <NavLink
              to="/faq"
              className="transition-colors hover:text-champagne"
            >
              Guest services
            </NavLink>
          </nav>
        </div>
      </footer>
    </div>
  )
}

function RequireUser({ role }: { role?: User["role"] }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <p
        className="mx-auto max-w-7xl px-5 py-12 text-sm text-text-muted"
        role="status"
      >
        Confirming your account...
      </p>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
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
            <Route path="history" element={<BookingHistory />} />
            <Route path="history/:bookingId" element={<BookingDetails />} />
            <Route path="payment/success" element={<PaymentSuccess />} />
          </Route>
          <Route element={<RequireUser role="admin" />}>
            <Route path="admin/fixtures" element={<ManageFixtures />} />
          </Route>
          <Route path="payment/cancel" element={<PaymentCancel />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </div>
  )
}

export default App
