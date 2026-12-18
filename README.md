# Mirrorline

Customers can compare hair colours, book a free slot or join a walk-in queue. The stylist sees the exact shade and strength on the appointment sheet. The photo stays on the customer’s device.

Mirrorline began as an IS215 university project. The app uses Expo, a Hono API on Node 24 and PostgreSQL 17. All outlets, customers and staff are fictional.

[Run locally](#set-it-up) · [How bookings work](docs/under-the-hood.md) · [Tests](#tests)

![Comparing shades on the drawn model, booking plum for 10:45, and the front desk seeing the plum swatch on that appointment](docs/images/colour-to-desk.gif)

## Try it on

The Style tab opens on a drawn model. Drag across her to compare her natural brown with a shade, or tap through all eight. The recolouring is the app's own `tintHair()` (`src/lib/tint.ts`), which keeps each strand's light and shadow.

On your own photo, Google's MediaPipe hair segmenter finds the hair inside the browser and the same function recolours it. **Book this colour** carries the shade, its strength and a colour service into the booking. The browser test records every request while it previews a picture and books the shade. It checks three things: the only outside request is the model file, no request sends data except sign-in and the booking, and the booking body holds just the shade's name, hex value and strength.

## Book it

Pick an outlet, a service and a day, and each stylist's free quarter hours appear: their shift minus their bookings. A shade from the preview, or a style and budget from the style finder, goes with the booking. Stylists within budget come first. A shade stays only on a colour service; switching to a trim drops it, and the API refuses that pairing.

Not booking? The Walk-in tab shows each outlet's current wait. The estimate gives each person to the first stylist who can still finish them before their shift ends. Anyone who couldn't be seen today is told so, and the queue refuses a service that nobody can finish before closing. The estimate does not yet look ahead to a stylist's next appointment; the desk cannot seat someone who would run into it.

## The front desk's day

![The Lantern Walk day sheet at 09:00: Ren's and Jules's appointments in time order, Ava's plum colour at 10:45, Ben's free trim ready to use, and two walk-ins waiting for Jules](docs/images/day-sheet.png)

Each stylist working today gets a column, in time order, showing who is free and until when. The desk seats a walk-in with a named stylist. A visit can be marked done once it has started, which adds a loyalty stamp. Eight stamps pay for one express trim at the outlet the customer is visiting that day, and that visit's price drops to $0.

## Why two people can't have one chair

Appointments, reschedules and seated walk-ins are all rows in one table. A PostgreSQL exclusion constraint on stylist and time range guards that table (`server/src/schema.sql`), so two requests for the same chair cannot both succeed, however close together they arrive. The API tests send twelve requests for one slot at once and get one 201 and eleven 409s. They also cover booking over a walk-in, giving one stylist two walk-ins, and seating with a single database connection.

## Set it up

You need Node 24, npm and Docker.

```sh
test -f .env || cp .env.example .env  # set POSTGRES_PASSWORD before starting Docker
npm ci
npm ci --prefix server
docker compose up -d --build  # PostgreSQL and the API on http://localhost:8092
npm run web                   # the app on http://localhost:8093
```

Open [Mirrorline](http://localhost:8093) and choose **Ava, a customer**. In **Style**, compare colours on the illustrated model, then choose **Try a colour** and select **Plum**. Choose a salon and an available appointment. Sign in as the Lantern Walk front desk in a separate browser session to see a booking at that outlet.

The sign-in screen has one-tap accounts for Ava, a customer, and the Lantern Walk front desk. Every demo password is `salon-demo-1`. Ben (`ben@example.test`) has a full loyalty card and an express trim at Lantern Walk. A database from an earlier version upgrades itself when the API starts.

The portfolio demo uses a simulated Tuesday morning. For a fresh database, set `SALON_CLOCK=2030-01-08T09:00:00+08:00` in `.env` before starting the API. Jules’s 10:45 slot is available in the seeded example at Lantern Walk.

**Resetting an existing demo deletes its appointments, customers and other data.** Only run these commands on a disposable database. To return to the real clock, remove the setting and repeat the reset without the variable.

```sh
SALON_CLOCK=2030-01-08T09:00:00+08:00 docker compose up -d api
SALON_CLOCK=2030-01-08T09:00:00+08:00 npm run seed
```

On a phone, `npm start` opens the project in Expo Go; the commented lines in `.env.example` cover the network settings. The studio, its staff and its prices are made up.

The iOS and Android builds compile but have not been run on a device, and on them the colour preview opens the web app. All outlets share one time zone (UTC+8). There are no payments, notifications, password reset or login rate limits. `npm audit` reports moderate advisories in `minimatch`, which comes in through Expo's build tools. Notes for changing the code: [docs/under-the-hood.md](docs/under-the-hood.md).


## Tests

Run the checks from the project root. The two browser journeys need Google Chrome and the local stack. The test harness temporarily switches the API to the test database and restores the normal service afterwards.

```sh
npm run typecheck   # Expo app and API
npm test            # style rules and colour blending, 12 tests
npm run test:api    # 44 API and database tests in the container; wipes only the salon_test database
npm run test:e2e    # 2 journeys in headless Chrome; needs the stack and `npm run web` running
```
