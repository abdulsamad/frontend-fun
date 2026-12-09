import { FC } from 'react';

export type IconName =
  | 'chevron-down'
  | 'close'
  | 'copy'
  | 'delete'
  | 'edit'
  | 'explorer'
  | 'file-add'
  | 'format'
  | 'folder'
  | 'fullscreen'
  | 'fullscreen-exit'
  | 'desktop'
  | 'mobile'
  | 'open'
  | 'package'
  | 'refresh'
  | 'save'
  | 'settings'
  | 'tablet'
  | 'terminal'
  | 'word-wrap';

const paths: Record<IconName, string> = {
  'chevron-down': 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z',
  close: 'M18.3 5.71 16.89 4.29 12 9.17 7.11 4.29 5.7 5.71 10.59 10.59 5.7 15.48 7.11 16.89 12 12 16.89 16.89 18.3 15.48 13.41 10.59z',
  copy: 'M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z',
  delete: 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zm3.5-8h1.5v7H9.5v-7zm3.5 0h1.5v7H13v-7zM15.5 4l-1-1h-5l-1 1H5v2h14V4z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  explorer: 'M4 2h10l6 6v14H4V2zm2 2v16h12V9h-5V4H6zm9 1.5V7h1.5L15 5.5zM2 6h1v17h13v1H2V6z',
  'file-add': 'M13 2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h9v-2H5V4h7v5h5v3h2V8l-6-6zm5 12v3h-3v2h3v3h2v-3h3v-2h-3v-3h-2z',
  format: 'M3 3h18v2H3V3zm4 4h14v2H7V7zm-4 4h18v2H3v-2zm4 4h14v2H7v-2zm-4 4h18v2H3v-2z',
  folder: 'M10 4H2v16h20V6H12l-2-2zm10 14H4V8h16v10z',
  fullscreen: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zm-3-12v2h3v3h2V5h-5z',
  'fullscreen-exit': 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z',
  desktop: 'M3 4h18v12H3V4zm2 2v8h14V6H5zm3 12h8v2H8v-2z',
  mobile: 'M7 2h10v20H7V2zm2 2v14h6V4H9zm2 16h2v1h-2v-1z',
  open: 'M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h15.5a2 2 0 0 0 1.94-1.51L23.5 10A2 2 0 0 0 21.56 7.5H12L10 4zm9.5 14H4l2.13-8.5h15.43L19.5 18z',
  package: 'M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z',
  refresh: 'M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.1A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h8V3l-3.35 3.35z',
  save: 'M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4zm-5 16a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm3-10H5V5h10v4z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.47.41l-.36 2.54a7.4 7.4 0 0 0-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54a7 7 0 0 0 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.47.47 0 0 0-.12-.61l-2.01-1.58zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z',
  tablet: 'M5 2h14v20H5V2zm2 2v15h10V4H7zm4 16h2v1h-2v-1z',
  terminal: 'M4 5.5 9.5 11 4 16.5 5.5 18l7-7-7-7L4 5.5zM12 18h8v2h-8v-2z',
  'word-wrap': 'M3 5h15v2H3V5zm0 4h12a4 4 0 0 1 0 8h-2v2l-3-3 3-3v2h2a2 2 0 1 0 0-4H3V9zm0 6h5v2H3v-2z',
};

interface IconProps {
  name: IconName;
  size?: number;
}

const Icon: FC<IconProps> = ({ name, size = 16 }) => (
  <svg aria-hidden='true' focusable='false' width={size} height={size} viewBox='0 0 24 24'>
    <path fill='currentColor' d={paths[name]} />
  </svg>
);

export default Icon;
