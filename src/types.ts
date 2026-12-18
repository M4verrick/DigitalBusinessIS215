// Shapes returned by the API.
export type User = { id: number; email: string; name: string; role: 'customer' | 'staff'; outletId: number | null };
export type Outlet = { id: number; name: string; address: string; area: string; stylistCount: number };
export type OutletDetail = Outlet & {
  stylists: { id: number; name: string; level: 'stylist' | 'senior' }[];
  hours: { weekday: number; open: string; close: string }[];
};
export type Service = { id: number; name: string; category: string; durationMin: number; priceCents: number; seniorPriceCents: number };
export type Availability = {
  date: string;
  stylists: { id: number; name: string; level: string; working: boolean; priceCents: number; slots: string[] }[];
};
export type NextFree = { outlet: { id: number; name: string }; date: string; time: string; stylist: { id: number; name: string }; priceCents: number };
// A colour picked in the preview: only these three values ever leave the device.
export type Shade = { name: string; hex: string; strength: number };
export type Booking = {
  id: number;
  status: 'booked' | 'cancelled' | 'completed';
  date: string;
  time: string;
  endTime: string;
  startsAt: string;
  endsAt: string;
  priceCents: number;
  style: string | null;
  shade: Shade | null;
  outlet: { id: number; name: string };
  stylist: { id: number; name: string };
  service: { id: number; name: string };
  customerName?: string;
  customerId?: number;
  rewardsAvailable?: number;
};
export type Opening = { date: string; time: string } | null; // when a closed outlet next opens; null while it is open
export type OutletQueue = { waiting: number; inChair: number; stylistsAvailable: number; opensAt: Opening; estimatedWaitMin: number | null };
export type MyQueue = {
  entry: null | {
    id: number;
    status: 'waiting' | 'serving';
    outlet: { id: number; name: string };
    serviceName: string;
    stylistName: string | null;
    position: number;
    estimatedWaitMin: number | null;
  };
};
export type Loyalty = { stamps: number; cardSize: number; onCard: number; rewardsEarned: number; rewardsUsed: number; rewardsAvailable: number };
export type QueueEntry = {
  id: number;
  name: string;
  serviceName: string;
  status: string;
  customerId: number | null;
  position: number | null;
  estimatedWaitMin: number | null;
  stylist: { id: number; name: string } | null;
  bookingId: number | null; // the chair-time row once seated
  priceCents: number | null;
  startTime: string | null;
  endTime: string | null;
  rewardsAvailable: number;
};
export type StaffToday = {
  outlet: { id: number; name: string };
  date: string;
  now: string;
  stylists: { id: number; name: string; level: string; shift: { start: string; end: string } | null }[];
  bookings: Booking[];
  queue: {
    open: boolean;
    opensAt: Opening;
    freeStylists: { id: number; name: string; nextAt: string | null }[];
    serving: QueueEntry[];
    waiting: QueueEntry[];
  };
};
