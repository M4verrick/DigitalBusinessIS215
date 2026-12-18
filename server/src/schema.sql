-- Applied on every API start. Every statement is idempotent.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS outlets (
  id serial PRIMARY KEY,
  name text NOT NULL,
  address text NOT NULL,
  area text NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('customer', 'staff')),
  -- Staff work at one outlet; customers have none.
  outlet_id int REFERENCES outlets(id),
  CHECK ((role = 'staff') = (outlet_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
  id serial PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL,
  duration_min int NOT NULL CHECK (duration_min > 0 AND duration_min % 15 = 0),
  price_cents int NOT NULL CHECK (price_cents >= 0),
  senior_price_cents int NOT NULL CHECK (senior_price_cents >= price_cents)
);

CREATE TABLE IF NOT EXISTS stylists (
  id serial PRIMARY KEY,
  outlet_id int NOT NULL REFERENCES outlets(id),
  name text NOT NULL,
  level text NOT NULL CHECK (level IN ('stylist', 'senior'))
);

-- One shift per stylist per weekday (0 = Sunday), in minutes after local midnight.
CREATE TABLE IF NOT EXISTS working_hours (
  stylist_id int NOT NULL REFERENCES stylists(id),
  weekday int NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min int NOT NULL CHECK (start_min BETWEEN 0 AND 1440),
  end_min int NOT NULL CHECK (end_min BETWEEN 0 AND 1440 AND end_min > start_min),
  PRIMARY KEY (stylist_id, weekday)
);

CREATE TABLE IF NOT EXISTS queue_entries (
  id serial PRIMARY KEY,
  outlet_id int NOT NULL REFERENCES outlets(id),
  customer_id int REFERENCES users(id),
  name text NOT NULL,
  service_id int NOT NULL REFERENCES services(id),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'serving', 'done', 'left')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz
);

-- A customer can hold one place in one queue at a time.
CREATE UNIQUE INDEX IF NOT EXISTS queue_one_active_per_customer
  ON queue_entries (customer_id) WHERE status IN ('waiting', 'serving');

-- A row is either a customer's appointment or the chair time of a seated walk-in
-- (queue_entry_id set, no customer), so both are covered by the same overlap rule.
CREATE TABLE IF NOT EXISTS bookings (
  id serial PRIMARY KEY,
  customer_id int REFERENCES users(id),
  queue_entry_id int UNIQUE REFERENCES queue_entries(id),
  stylist_id int NOT NULL REFERENCES stylists(id),
  service_id int NOT NULL REFERENCES services(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  price_cents int NOT NULL,
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled', 'completed')),
  -- What the customer asked for: a style from the style finder, a shade from the colour preview.
  style text CHECK (length(style) <= 60),
  shade jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The double-booking rule lives here: no two live bookings for the same stylist
-- may overlap in time. Postgres rejects the second insert or update with 23P01.
DO $$ BEGIN
  ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
    EXCLUDE USING gist (stylist_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
    WHERE (status <> 'cancelled');
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

-- Upgrades a database made by the first release, where every booking had a customer
-- and there were no walk-in chair rows, styles or shades.
ALTER TABLE bookings ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS queue_entry_id int UNIQUE REFERENCES queue_entries(id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS style text CHECK (length(style) <= 60);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS shade jsonb;
DO $$ BEGIN
  ALTER TABLE bookings ADD CONSTRAINT bookings_customer_or_walk_in CHECK ((customer_id IS NULL) <> (queue_entry_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS bookings_customer ON bookings (customer_id, starts_at);

CREATE TABLE IF NOT EXISTS loyalty_stamps (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  booking_id int UNIQUE REFERENCES bookings(id),
  queue_entry_id int UNIQUE REFERENCES queue_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((booking_id IS NULL) <> (queue_entry_id IS NULL))
);

-- Each full card of stamps is worth one free express trim; a row here is one spent on that visit.
CREATE TABLE IF NOT EXISTS loyalty_redemptions (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  outlet_id int NOT NULL REFERENCES outlets(id),
  booking_id int UNIQUE REFERENCES bookings(id),
  used_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE loyalty_redemptions ADD COLUMN IF NOT EXISTS booking_id int UNIQUE REFERENCES bookings(id);
