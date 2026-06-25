import type { KeyboardEvent } from "react";

/**
 * Makes a non-button element carrying `role="button"` keyboard-operable:
 * activates on Enter/Space, but only when the element itself holds focus, so
 * nested links/buttons keep their own behavior (their key events bubble up but
 * are ignored here because `event.target` is the descendant, not the card).
 */
export function activateOnKey(onActivate: () => void) {
  return (event: KeyboardEvent): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      onActivate();
    }
  };
}
