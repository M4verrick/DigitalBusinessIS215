import { Platform } from 'react-native';

// A salon mirror: cool porcelain and silver, deep ink, and one accent taken from
// a plum hair colour, used for actions and selection.
export const colors = {
  porcelain: '#ECEEF1', // page
  surface: '#F7F8FA', // raised panels
  inset: '#E0E3E9', // inputs, controls at rest
  silver: '#AEB4C2', // mirror frame lines on ink
  ink: '#14162A',
  inkSoft: '#454A5E',
  muted: '#5C6175',
  line: 'rgba(20, 22, 42, 0.12)',
  plum: '#6E2B5E',
  plumTint: '#F0E4ED',
  ok: '#2B6A55',
  okTint: '#DCEBE4',
  danger: '#A0283A',
  dangerTint: '#F7DFE3',
};

export const fonts = {
  // Futura's geometric shapes for names, times and prices; the system face for everything else.
  display: Platform.select({
    ios: 'Futura',
    android: 'sans-serif-medium',
    default: 'Futura, "Futura PT", "Century Gothic", "Avenir Next", "Segoe UI", sans-serif',
  }),
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 6, md: 10, arch: 200 };

export const WIDE = 900; // at or above this width the tab bar moves to the side
