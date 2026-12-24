import { useEffect, useRef, useState } from "react"
import { NavLink, useLocation } from "react-router-dom"
import accountLogo from "../assets/account_symbol.svg"
import logo from "../assets/football_logo.svg"
import { useAuth } from "../context/AuthContext"
import ConfirmDialog from "./ConfirmDialog"

const navItems = [
  { to: "/dashboard", label: "Discover" },
  { to: "/fixtures", label: "Fixtures" },
  { to: "/booking/form", label: "Reserve" },
  { to: "/guideline", label: "Experience" },
  { to: "/faq", label: "Guest services" },
] as const

export default function NavBar() {
  const { user, loading, logout } = useAuth()
  const location = useLocation()
  const [logoutError, setLogoutError] = useState("")
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [openMenuRoute, setOpenMenuRoute] = useState<string | null>(null)
  const headerRef = useRef<HTMLElement>(null)

  const currentRoute = `${location.pathname}${location.search}`
  const menuOpen = openMenuRoute === currentRoute

  useEffect(() => {
    if (!menuOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (
        headerRef.current &&
        event.target instanceof Node &&
        !headerRef.current.contains(event.target)
      ) {
        setOpenMenuRoute(null)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuRoute(null)
    }

    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [menuOpen])

  const handleLogout = async () => {
    setLogoutError("")
    setSigningOut(true)
    try {
      await logout()
      setShowSignOutConfirm(false)
      setOpenMenuRoute(null)
    } catch (error) {
      console.error("Sign-out failed:", error)
      setLogoutError("We could not sign you out. Please try again.")
    } finally {
      setSigningOut(false)
    }
  }

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `relative shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium tracking-[0.02em] transition-all sm:text-sm ${
      isActive
        ? "bg-champagne/14 text-beige shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-champagne)_38%,transparent)]"
        : "text-muted hover:bg-surface/80 hover:text-beige"
    }`

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-border-subtle bg-background/85 px-4 shadow-[0_12px_36px_rgb(0_0_0_/22%)] backdrop-blur-xl sm:px-6 lg:px-10"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2 py-2.5 lg:flex-row lg:items-center lg:justify-between lg:py-3">
        <div className="flex items-center justify-between gap-4">
          <NavLink to="/dashboard" className="flex w-fit items-center gap-3">
            <span className="luxury-brand-mark flex h-10 w-10 items-center justify-center rounded-xl border border-champagne/40 bg-surface shadow-[inset_0_1px_0_rgb(242_235_221_/6%)]">
              <img src={logo} alt="" className="h-5 w-auto" />
            </span>
            <span>
              <span className="block whitespace-nowrap font-display text-sm font-semibold tracking-[0.1em] text-beige">
                VELOCE PITCH
              </span>
              <span className="block text-[0.6rem] uppercase tracking-[0.2em] text-muted">
                Matchday reservations
              </span>
            </span>
          </NavLink>

          <div className="flex items-center gap-2 lg:hidden">
            <AccountControl
              user={user}
              loading={loading}
              menuOpen={menuOpen}
              onToggleMenu={() =>
                setOpenMenuRoute((current) =>
                  current === currentRoute ? null : currentRoute,
                )
              }
              onCloseMenu={() => setOpenMenuRoute(null)}
              logoutError={logoutError}
              onRequestSignOut={() => {
                setLogoutError("")
                setShowSignOutConfirm(true)
              }}
            />
          </div>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border-subtle bg-surface/55 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} className={navClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden lg:flex lg:items-center lg:justify-end">
          <AccountControl
            user={user}
            loading={loading}
            menuOpen={menuOpen}
            onToggleMenu={() =>
              setOpenMenuRoute((current) =>
                current === currentRoute ? null : currentRoute,
              )
            }
            onCloseMenu={() => setOpenMenuRoute(null)}
            logoutError={logoutError}
            onRequestSignOut={() => {
              setLogoutError("")
              setShowSignOutConfirm(true)
            }}
          />
        </div>
      </div>

      <ConfirmDialog
        isOpen={showSignOutConfirm}
        prompt="Would you like to sign out of your account?"
        confirmLabel="Sign out"
        cancelLabel="Cancel"
        onCancel={() => {
          if (!signingOut) setShowSignOutConfirm(false)
        }}
        onConfirm={handleLogout}
        confirming={signingOut}
      />
    </header>
  )
}

interface AccountControlProps {
  user: ReturnType<typeof useAuth>["user"]
  loading: boolean
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  logoutError: string
  onRequestSignOut: () => void
}

function AccountControl({
  user,
  loading,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  logoutError,
  onRequestSignOut,
}: AccountControlProps) {
  if (loading) {
    return (
      <span
        aria-label="Loading account status"
        className="h-9 w-28 animate-pulse rounded-full border border-border-subtle bg-surface"
      />
    )
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <NavLink
          to="/login"
          className="luxury-button luxury-button-primary luxury-button-compact"
        >
          <img
            src={accountLogo}
            alt=""
            className="h-3.5 w-3.5 brightness-0 opacity-75"
          />
          <span>Sign in</span>
        </NavLink>
      </div>
    )
  }

  const displayName =
    user.username.length > 14 ? `${user.username.slice(0, 12)}…` : user.username

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-label={`Account options for ${user.username}`}
        onClick={onToggleMenu}
        className="luxury-button luxury-button-secondary luxury-button-compact gap-2 px-3"
      >
        <img src={accountLogo} alt="" className="h-4 w-4 opacity-80" />
        <span className="max-w-28 truncate text-xs font-medium text-beige">
          {displayName}
        </span>
        <span
          aria-hidden="true"
          className={`text-[0.65rem] text-champagne transition-transform duration-200 ${
            menuOpen ? "rotate-180" : ""
          }`}
        >
          ▾
        </span>
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border-strong bg-surface p-1.5 shadow-[0_24px_64px_rgb(0_0_0_/55%)]"
        >
          <div className="border-b border-border-subtle px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-beige">
              {user.username}
            </p>
            <p className="mt-0.5 truncate text-[0.68rem] text-text-muted">
              {user.email}
            </p>
            <span className="mt-2 inline-flex rounded-full border border-champagne/30 bg-champagne/10 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-champagne">
              {user.role === "admin" ? "Administrator" : "Guest"}
            </span>
          </div>

          <div className="mt-1 space-y-0.5">
            <NavLink
              role="menuitem"
              to="/profile"
              onClick={onCloseMenu}
              className="block rounded-xl px-3 py-2 text-sm text-beige transition-colors hover:bg-surface-elevated"
            >
              Profile &amp; security
            </NavLink>
            <NavLink
              role="menuitem"
              to="/history"
              onClick={onCloseMenu}
              className="block rounded-xl px-3 py-2 text-sm text-beige transition-colors hover:bg-surface-elevated"
            >
              Reservation history
            </NavLink>
            {user.role === "admin" && (
              <>
                <NavLink
                  role="menuitem"
                  to="/admin/fixtures"
                  onClick={onCloseMenu}
                  className="block rounded-xl px-3 py-2 text-sm text-champagne transition-colors hover:bg-surface-elevated"
                >
                  Manage fixtures
                </NavLink>
                <NavLink
                  role="menuitem"
                  to="/fixture-history"
                  onClick={onCloseMenu}
                  className="block rounded-xl px-3 py-2 text-sm text-champagne transition-colors hover:bg-surface-elevated"
                >
                  Fixture history
                </NavLink>
              </>
            )}
          </div>

          <div className="mt-1 border-t border-border-subtle pt-1">
            <button
              role="menuitem"
              type="button"
              onClick={onRequestSignOut}
              className="block w-full rounded-xl px-3 py-2 text-left text-sm text-text-secondary transition-colors hover:bg-surface-elevated hover:text-beige"
            >
              Sign out
            </button>
          </div>

          {logoutError && (
            <p role="alert" className="px-3 py-2 text-xs text-error">
              {logoutError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
