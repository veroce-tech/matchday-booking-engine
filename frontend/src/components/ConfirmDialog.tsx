import { useEffect, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"

interface ConfirmDialogProps {
  isOpen: boolean
  prompt: ReactNode
  confirmLabel: string
  cancelLabel?: string
  onCancel: () => void
  onConfirm: () => void | Promise<void>
  confirming?: boolean
  confirmDisabled?: boolean
}

export default function ConfirmDialog({
  isOpen,
  prompt,
  confirmLabel,
  cancelLabel = "Cancel",
  onCancel,
  onConfirm,
  confirming = false,
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const onCancelRef = useRef(onCancel)
  const confirmingRef = useRef(confirming)

  useEffect(() => {
    onCancelRef.current = onCancel
    confirmingRef.current = confirming
  }, [confirming, onCancel])

  useEffect(() => {
    if (!isOpen) return
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    cancelButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !confirmingRef.current) {
        onCancelRef.current()
        return
      }

      if (event.key !== "Tab") return

      const dialog = dialogRef.current
      if (!dialog) return
      const focusableElements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      const firstElement = focusableElements[0]
      const lastElement = focusableElements[focusableElements.length - 1]

      if (!firstElement || !lastElement) {
        event.preventDefault()
        dialog.focus()
      } else if (
        event.shiftKey &&
        (document.activeElement === firstElement ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault()
        lastElement.focus()
      } else if (
        !event.shiftKey &&
        (document.activeElement === lastElement ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = originalOverflow
      document.removeEventListener("keydown", handleKeyDown)
      if (previouslyFocused?.isConnected) previouslyFocused.focus()
    }
  }, [isOpen])

  if (!isOpen) {
    return null
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        className="absolute inset-0 z-40 bg-black/70 backdrop-blur-sm"
        onClick={confirming ? undefined : onCancel}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmation-prompt"
        ref={dialogRef}
        tabIndex={-1}
        className="luxury-card relative z-50 w-full max-w-md border-border-strong p-6 sm:p-7"
      >
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-champagne">
          Confirm action
        </p>
        <p
          id="confirmation-prompt"
          className="mt-3 text-sm leading-7 text-beige"
        >
          {prompt}
        </p>
        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            ref={cancelButtonRef}
            onClick={onCancel}
            disabled={confirming}
            className="luxury-button luxury-button-secondary px-5 py-2.5"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={confirming || confirmDisabled}
            className="luxury-button luxury-button-primary px-5 py-2.5"
          >
            {confirming ? "Please wait..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
