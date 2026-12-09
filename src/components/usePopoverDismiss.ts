import { RefObject, useEffect } from 'react';

// Closes a <details> popover on a pointer press outside it, or on Escape.
// Escape returns focus to the summary when focus was inside the popover.
const usePopoverDismiss = (ref: RefObject<HTMLDetailsElement | null>) => {
  useEffect(() => {
    const closeOnOutsidePress = (event: PointerEvent) => {
      const details = ref.current;
      if (details?.open && !details.contains(event.target as Node)) details.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      const details = ref.current;
      if (event.key !== 'Escape' || !details?.open) return;
      const hadFocus = details.contains(document.activeElement);
      details.open = false;
      if (hadFocus) details.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [ref]);
};

export default usePopoverDismiss;
