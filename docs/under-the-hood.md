# Under the hood

Notes for anyone changing the code. The README covers what the app does.

## Where things live

`App.tsx` holds navigation: customers get Home, Book, Walk-in, Style and Me; staff get Today and Account, with the tab bar moving to the side from 900 px. Screens are in `src/screens` (`TryOnScreen.web.tsx` is the browser colour preview), shared pieces in `src/ui.tsx`, tokens in `src/theme.ts`. Plain logic sits in `src/lib`: the style rules and the colour blend, both with tests, and the drawn model. The API is one file of routes, `server/src/app.ts`; free-slot maths is in `availability.ts` and the wait estimate in `queue.ts`. Node 24 runs the TypeScript directly, so the server has no build step.

## The database

`server/src/schema.sql` runs on every API start and is safe to run again. Its `ALTER` statements upgrade a database made by the first release; `server/test/schema-v1.sql` is that first schema, and a test upgrades it with data in place. `npm run seed` wipes and reseeds, but only the database it is told to (`salon` by default, `salon_test` for the browser test).

Bookings and the chair time of seated walk-ins are rows in one table, so the `bookings_no_overlap` exclusion constraint covers both. Concurrent inserts can fail as a deadlock (40P01) as well as an overlap (23P01); the API answers 409 for either. Seating reads the queue through the transaction's own connection, so a busy pool cannot leave it waiting on itself.

## Waits and closing time

`estimateWaits()` treats each stylist on shift and not in an appointment as a chair that frees up when its walk-in finishes and closes at the end of the shift. Each waiting person goes to the first chair that can still finish them; anyone no chair can fit gets no estimate, and joining is refused for a service nobody can finish before closing.

## Loyalty

A stamp is written in the same transaction that finishes a visit, and a visit can earn only one. A booking can be finished only after it starts. A full card pays for one express trim at the outlet the customer is visiting today: the redemption locks the customer row, records the visit and sets its price to $0.

## In the app

`useApi()` numbers its requests and drops any answer that is not the latest, so switching days quickly never shows the previous day's times. After a booking the free times reload, and times cannot be picked while they do. The app takes "today" from the server's clock (`/api/health`); `SALON_CLOCK` pins that clock for the tests and demos.

The colour preview loads MediaPipe's browser bundle from `public/mediapipe` (copied from `node_modules` on install) as a native module, because Metro cannot bundle its dynamic `import()`. Only the model file comes from Google. The before/after on Style and Home uses the drawn model in `src/lib/portrait.ts`, whose hair mask is drawn alongside it, so it needs no model at all.

Sessions are random tokens stored as SHA-256 hashes, so logout really ends a session and a leaked table cannot be replayed; passwords use Node's scrypt. Someone else's booking answers 404, the same as one that does not exist.
