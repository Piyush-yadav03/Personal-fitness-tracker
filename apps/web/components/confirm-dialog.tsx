"use client";

import { useEffect, useId, useRef } from "react";

import { Button } from "@/components/primitives";

/**
 * The one place a destructive action is confirmed.
 *
 * Replaces the `window.confirm()` calls the app used to scatter around, which
 * were inconsistent (the most destructive action, rebuilding the plan, had none
 * at all), unstyleable, and read as a browser warning rather than as part of the
 * app.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  return (
    <div className="overlay-backdrop" onClick={onCancel}>
      {/* Clicking the panel must not reach the backdrop's dismiss handler. */}
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <h2 id={titleId}>{title}</h2>
        <p>{body}</p>
        <div className="modal-actions">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button ref={confirmRef} variant="danger" disabled={pending} onClick={onConfirm}>{pending ? "Working…" : confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}
