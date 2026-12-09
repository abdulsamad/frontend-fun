import { css } from 'styled-components';

// Hover styles only for devices that really hover, so a tap on a touch
// screen does not leave a control stuck in its hover state.
export const canHover = '@media (hover: hover) and (pointer: fine)';

// Larger hit targets for touch.
export const coarsePointer = '@media (pointer: coarse)';

// Quick press feedback for discrete buttons. Rows, tabs, and menu items
// skip it: they are pressed often and scaling them would feel busy.
export const pressFeedback = css`
  transition: transform 100ms var(--ease-out);

  &:active:not(:disabled) {
    transform: scale(0.97);
  }
`;
