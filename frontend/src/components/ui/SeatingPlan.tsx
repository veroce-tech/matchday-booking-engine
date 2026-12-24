interface SeatingPlanProps {
  selectedSeats: string[]
  occupiedSeats: string[]
  lockedSeats: string[]
  pendingSeats: string[]
  disabled?: boolean
  onSeatToggle: (seat: string) => void
  onClearSelection?: () => void
  maxSeats: number
}

const ROWS = ["A", "B", "C", "D", "E"] as const
const COLUMNS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export default function SeatingPlan({
  selectedSeats,
  occupiedSeats,
  lockedSeats,
  pendingSeats,
  disabled = false,
  onSeatToggle,
  onClearSelection,
  maxSeats,
}: SeatingPlanProps) {
  const isAtLimit = selectedSeats.length >= maxSeats

  return (
    <section
      aria-labelledby="seat-map-heading"
      className="luxury-card p-4 sm:p-7"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-champagne">
            Stadium seating map
          </p>
          <h2
            id="seat-map-heading"
            className="mt-1.5 font-display text-xl font-semibold tracking-normal text-beige"
          >
            Select your seats
          </h2>
          <p className="mt-1 text-xs text-text-muted sm:text-sm">
            Rows A–E · Select up to {maxSeats} seats per match.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="rounded-full border border-champagne/30 bg-champagne/10 px-3 py-1 text-xs font-medium tabular-nums text-champagne">
            {selectedSeats.length} / {maxSeats} selected
          </span>
          {selectedSeats.length > 0 && onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="text-xs font-medium text-text-muted underline-offset-4 transition-colors hover:text-beige hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="mt-7 flex flex-col items-center">
        <div className="h-1.5 w-4/5 max-w-md rounded-full bg-linear-to-r from-transparent via-champagne/75 to-transparent" />
        <p className="mb-6 mt-2 text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-text-muted">
          Pitch touchline · Field view
        </p>
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="mx-auto min-w-[19rem] max-w-lg space-y-2.5"
          role="group"
          aria-label="Available seats"
        >
        {ROWS.map((row) => (
          <div key={row} className="grid grid-cols-[1.5rem_1fr] items-center gap-2 sm:gap-3">
            <span
              aria-hidden="true"
              className="text-center text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-text-muted"
            >
              {row}
            </span>
            <div className="grid grid-cols-8 gap-1.5 sm:gap-2.5">
              {COLUMNS.map((col) => {
                const id = `${row}${col}`
                const occupied = occupiedSeats.includes(id)
                const locked = lockedSeats.includes(id)
                const pending = pendingSeats.includes(id)
                const isSelected = selectedSeats.includes(id)
                const unavailable = occupied || locked

                const statusLabel = occupied
                  ? "occupied"
                  : locked
                    ? "held by another guest"
                    : pending
                      ? "being held"
                      : isSelected
                        ? "selected"
                        : "available"

                const buttonTone = occupied
                  ? "border-border-subtle bg-surface-hover/50 text-text-disabled opacity-40"
                  : locked
                    ? "border-champagne/40 bg-surface-hover text-text-muted opacity-65"
                    : disabled
                      ? "border-border bg-surface text-text-muted opacity-45"
                      : pending
                        ? "animate-pulse border-champagne/50 bg-surface-elevated text-champagne opacity-75"
                        : isSelected
                          ? "border-champagne bg-champagne font-semibold text-background shadow-[0_0_18px_rgb(214_193_155_/28%)]"
                          : "border-border bg-background/70 text-text-secondary hover:border-champagne/75 hover:bg-surface-hover hover:text-beige"

                return (
                  <button
                    key={id}
                    type="button"
                    disabled={
                      disabled ||
                      unavailable ||
                      pending ||
                      (!isSelected && isAtLimit)
                    }
                    aria-label={`Seat ${id}, ${statusLabel}`}
                    aria-pressed={isSelected}
                    onClick={() => onSeatToggle(id)}
                    className={`seat-control relative aspect-square rounded-md border text-[0.62rem] tabular-nums sm:rounded-lg sm:text-xs disabled:cursor-not-allowed ${buttonTone}`}
                  >
                    <span aria-hidden="true">{id}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        </div>
      </div>

      <div
        className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 border-t border-border-subtle pt-5 text-xs text-text-muted"
        aria-label="Seat legend"
      >
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded border border-border bg-background/70" />
          Available
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded border border-champagne bg-champagne" />
          Selected
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded border border-border-subtle bg-surface-hover/50 opacity-45" />
          Occupied
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded border border-champagne/40 bg-surface-hover opacity-65" />
          Held by another guest
        </span>
      </div>
    </section>
  )
}
