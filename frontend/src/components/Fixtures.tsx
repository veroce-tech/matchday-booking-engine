import { useAuth } from "../context/AuthContext"
import FixturesVariable from "./ui/Fixtures.Variable"

export default function Fixtures() {
  const { fixtures, loadingFixtures } = useAuth()

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      {loadingFixtures ? (
        <div className="luxury-card flex items-center gap-3 p-6 text-sm text-text-muted" role="status">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-champagne" />
          Loading the fixture schedule...
        </div>
      ) : fixtures === null ? (
        <div className="luxury-card p-8 text-sm text-champagne" role="status">
          Fixture details are temporarily unavailable. Please try again shortly.
        </div>
      ) : (
        <FixturesVariable fixtures={fixtures} />
      )}
    </div>
  )
}
