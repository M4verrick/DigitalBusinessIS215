-- The schema as first released, kept to test upgrading an existing database.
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

CREATE TABLE IF NOT EXISTS bookings (
  id serial PRIMARY KEY,
  customer_id int NOT NULL REFERENCES users(id),
  stylist_id int NOT NULL REFERENCES stylists(id),
  service_id int NOT NULL REFERENCES services(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  price_cents int NOT NULL,
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
  ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
    EXCLUDE USING gist (stylist_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
    WHERE (status <> 'cancelled');
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS bookings_customer ON bookings (customer_id, starts_at);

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

CREATE TABLE IF NOT EXISTS loyalty_stamps (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  booking_id int UNIQUE REFERENCES bookings(id),
  queue_entry_id int UNIQUE REFERENCES queue_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((booking_id IS NULL) <> (queue_entry_id IS NULL))
);
