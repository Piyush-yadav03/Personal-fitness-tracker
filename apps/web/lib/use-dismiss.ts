"use client";

import { useEffect } from "react";

/**
 * Closes a transient surface — an overflow menu, a popover — the way people
 * expect it to close: Escape, or a press anywhere outside it.
 *
 * `active` keeps the listeners off the document while nothing is open, and
 * `scope` is the selector for "inside" (the wrapper, so pressing the trigger
 * again is left to the trigger's own toggle rather than being treated as an
 * outside press).
 */
export function useDismiss(active: boolean, onDismiss: () => void, scope: string) {
  useEffect(() => {
    if (!active) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest(scope)) onDismiss();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onDismiss();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active, onDismiss, scope]);
}
