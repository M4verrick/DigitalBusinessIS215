// The API's idea of "now". SALON_CLOCK pins it to a fixed instant, which the
// end-to-end test uses (and which lets you demo a busy weekday morning at night).
export function now(): Date {
  return process.env.SALON_CLOCK ? new Date(process.env.SALON_CLOCK) : new Date();
}
