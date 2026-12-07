import { useAuth } from "../context/AuthContext"
import FixturesVariable from "./ui/Fixtures.Variable"

export default function Fixtures() {
  const { fixtures, loadingFixtures } = useAuth()

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      {loadingFixtures ? (
        <p className="py-8 text-sm text-text-muted" role="status">
          Loading the fixture schedule...
        </p>
      ) : fixtures === null ? (
        <p className="py-8 text-sm text-text-muted" role="status">
          Fixture details are temporarily unavailable. Please try again shortly.
        </p>
      ) : (
        <FixturesVariable fixtures={fixtures} />
      )}
    </div>
  )
}
