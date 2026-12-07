import { Link } from "react-router-dom"

const questions = [
  {
    question: "Where can I find upcoming matches?",
    answer:
      "The Fixtures page lists scheduled matches, kickoff times, venues, and current ticket availability.",
  },
  {
    question: "How do I reserve seats?",
    answer:
      "Choose Reserve seats beside an eligible fixture. Sign in, select a seating category and available seats, review your selection, and confirm your reservation.",
  },
  {
    question: "What does each seat cost?",
    answer:
      "Prices vary by seating tier from $0.05 to $0.10 per seat. The price appears beside each tier before you select your seats.",
  },
  {
    question: "When do reservations close?",
    answer:
      "Reservations are available more than 48 hours before kickoff. Ticket sales close within 48 hours of the match.",
  },
  {
    question: "Are seats held while I review my selection?",
    answer:
      "No. Seats remain available until your reservation is confirmed, so another guest may reserve them first.",
  },
  {
    question: "Is payment collected online?",
    answer:
      "No. Confirming a reservation holds your selected seats. Online payment is not available.",
  },
  {
    question: "Do I need an account?",
    answer:
      "You can browse fixtures without signing in. An account is required to reserve seats; administrator access is subject to approval.",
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
          The essentials on fixtures, reservations, and what to expect when you
          book.
        </p>
      </header>

      <section
        className="mt-8 border-y border-border-subtle"
        aria-label="Frequently asked questions"
      >
        {questions.map(({ question, answer }, index) => (
          <details
            key={question}
            className="group border-b border-border-subtle last:border-b-0"
          >
            <summary className="flex cursor-pointer list-none items-center gap-4 py-5 marker:hidden sm:gap-6">
              <span className="w-7 shrink-0 text-xs font-semibold tracking-[0.14em] text-champagne">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="flex flex-1 items-center justify-between gap-5 font-display text-base font-semibold text-beige sm:text-lg">
                {question}
                <span
                  className="text-xl font-normal text-champagne transition-transform group-open:rotate-45"
                  aria-hidden="true"
                >
                  +
                </span>
              </span>
            </summary>
            <p className="pb-6 pl-11 pr-8 text-sm leading-7 text-text-secondary sm:pl-13">
              {answer}
            </p>
          </details>
        ))}
      </section>

      <div className="mt-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <p className="text-sm text-text-muted">Ready to choose your match?</p>
        <Link to="/fixtures" className="luxury-button luxury-button-primary">
          Browse fixtures <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </div>
  )
}
