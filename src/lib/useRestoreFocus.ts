import { useEffect, useRef } from "react";

/**
 * Remembers which element opened a dialog and restores focus to it when the
 * dialog unmounts. Radix restores focus to its trigger automatically, but these
 * dialogs are opened from sibling components and have no `DialogTrigger`.
 */
export function useRestoreFocus() {
  const openerRef = useRef<HTMLElement | null>(null);

  if (
    openerRef.current === null &&
    typeof document !== "undefined" &&
    document.activeElement instanceof HTMLElement
  ) {
    openerRef.current = document.activeElement;
  }

  useEffect(() => {
    const opener = openerRef.current;

    return () => {
      // Wait for the dialog portal to unmount before moving focus back.
      window.setTimeout(() => {
        if (opener && document.contains(opener)) {
          opener.focus();
        }
      }, 0);
    };
  }, []);
}
