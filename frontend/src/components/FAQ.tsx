import { Link } from "react-router-dom"

const questions = [
  {
    question: "Where can I find upcoming matches?",
    answer:
      "The Fixtures page lists scheduled matches, kickoff times, venues, and real-time reservation eligibility.",
  },
  {
    question: "How do I reserve seats?",
    answer:
      "Select Reserve seats beside an eligible fixture. Sign in, choose a seating tier and up to six available seats, review your reservation summary, and confirm.",
  },
  {
    question: "What does each seat cost?",
    answer:
      "Prices vary by seating tier: Pitch-side is $0.10, Lower tier is $0.08, and Upper tier is $0.05 per seat.",
  },
  {
    question: "When do reservations close?",
    answer:
      "Reservations remain open until 72 hours before kickoff. Ticket sales close within 72 hours of the match.",
  },
  {
    question: "Are seats held while I review my selection?",
    answer:
      "Yes. Once selected while connected to live availability, seats are held temporarily for up to five minutes until you confirm or deselect them.",
  },
  {
    question: "How is payment handled?",
    answer:
      "Reservations settle in USD through the Safepay Sandbox checkout flow (test environment only; no real-money transactions occur).",
  },
  {
    question: "Can I cancel a confirmed reservation?",
    answer:
      "Yes. Open any reservation from your Reservation history to cancel before kickoff and release those seats back to availability.",
  },
  {
    question: "Do I need an account?",
    answer:
      "You can browse fixtures without signing in. A guest account is required to reserve seats; administrator access is subject to approval.",
  },
]

export default function FAQ() {
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-8 lg:px-12 lg:py-16">
      <header className="max-w-3xl border-b border-border-subtle pb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-champagne">
          Guest services · Frequently asked questions
        </p>
        <h1 className="mt-4 font-display text-4xl font-semibold text-beige sm:text-5xl">
          Clear answers, before kickoff.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-text-muted sm:text-base">
          The essentials on fixtures, seat holds, pricing, and managing your
          reservations.
        </p>
      </header>

      <section
        className="mt-8 space-y-3"
        aria-label="Frequently asked questions"
      >
        {questions.map(({ question, answer }, index) => (
          <details
            key={question}
            className="luxury-card group overflow-hidden px-5 sm:px-6"
          >
            <summary className="flex cursor-pointer list-none items-center gap-4 py-5 marker:hidden sm:gap-6">
              <span className="w-7 shrink-0 text-xs font-semibold tracking-[0.14em] text-champagne">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="flex flex-1 items-center justify-between gap-5 font-display text-base font-semibold text-beige sm:text-lg">
                {question}
                <span
                  className="text-xl font-normal text-champagne transition-transform duration-200 group-open:rotate-45"
                  aria-hidden="true"
                >
                  +
                </span>
              </span>
            </summary>
            <p className="border-t border-border-subtle pb-5 pl-11 pr-6 pt-4 text-sm leading-7 text-text-secondary sm:pl-13">
              {answer}
            </p>
          </details>
        ))}
      </section>

      <div className="luxury-card mt-10 flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center sm:p-7">
        <div>
          <p className="text-sm font-semibold text-beige">
            Ready to choose your match?
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Inspect available fixtures and claim your preferred seats.
          </p>
        </div>
        <Link to="/fixtures" className="luxury-button luxury-button-primary">
          Browse fixtures <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </div>
  )
}
