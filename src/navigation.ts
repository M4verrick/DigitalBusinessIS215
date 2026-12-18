import type { Shade } from './types';

// Route names and their params, shared by App.tsx and the screens.
export type BookParams = {
  outletId?: number;
  serviceId?: number;
  rescheduleId?: number;
  // A time picked elsewhere (the home screen's next free chair).
  date?: string;
  time?: string;
  stylistId?: number;
  // What the customer is coming in for, from the style finder or the colour preview.
  style?: string;
  maxPriceCents?: number;
  shade?: Shade;
};
export type HomeStack = { Home: undefined; Outlet: { outletId: number }; Prices: undefined };
export type StyleStack = { Stylist: undefined; TryOn: undefined };
export type Tabs = {
  HomeTab: undefined;
  Book: BookParams | undefined;
  Queue: { outletId?: number } | undefined;
  StyleTab: { screen?: keyof StyleStack } | undefined;
  Me: undefined;
  Today: undefined;
};
