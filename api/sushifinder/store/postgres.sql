CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS meta (
    key   text PRIMARY KEY,
    value text NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurants (
    id     text PRIMARY KEY,
    name   text NOT NULL,
    kind   text NOT NULL,
    lat    double precision NOT NULL,
    lng    double precision NOT NULL,
    -- The visitor who imported it. Empty for the bundled samples.
    owner  text,
    source jsonb,
    spot   geography(Point, 4326) GENERATED ALWAYS AS (ST_MakePoint(lng, lat)::geography) STORED
);
CREATE INDEX IF NOT EXISTS restaurants_spot ON restaurants USING gist (spot);

CREATE TABLE IF NOT EXISTS menu_items (
    id            text PRIMARY KEY,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    cut           text NOT NULL,
    name          text NOT NULL,
    style         text NOT NULL,
    price         double precision NOT NULL CHECK (price > 0),
    pieces        integer NOT NULL CHECK (pieces > 0),
    menu_text     text NOT NULL,
    last_verified date NOT NULL,
    first_seen    timestamptz NOT NULL,
    seasonal      boolean NOT NULL DEFAULT false,
    preparation   text,
    ingredients   jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS menu_items_cut ON menu_items (cut);

-- One row per cut each time a menu was checked, also when the cut was missing.
CREATE TABLE IF NOT EXISTS sightings (
    id            text PRIMARY KEY,
    restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    cut           text NOT NULL,
    seen_on       date NOT NULL,
    on_menu       boolean NOT NULL,
    per_piece     double precision,
    menu_text     text,
    item_id       text REFERENCES menu_items(id) ON DELETE CASCADE,
    UNIQUE (restaurant_id, cut, seen_on)
);
CREATE INDEX IF NOT EXISTS sightings_cut ON sightings (cut);

CREATE TABLE IF NOT EXISTS ayce_tiers (
    id                 text PRIMARY KEY,
    restaurant_id      text NOT NULL REFERENCES restaurants(id),
    name               text NOT NULL,
    price              double precision NOT NULL CHECK (price > 0),
    time_limit_minutes integer NOT NULL,
    includes           jsonb NOT NULL,
    excludes           jsonb NOT NULL,
    rules              jsonb NOT NULL,
    styles             jsonb NOT NULL,
    menu_text          text NOT NULL,
    last_verified      date NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
    id            text PRIMARY KEY,
    visitor       text NOT NULL,
    query         text NOT NULL,
    params        jsonb NOT NULL,
    seasonal_only boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL
);
-- Set when the visitor removes it. It can be brought back for a day.
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS removed_at timestamptz;
CREATE INDEX IF NOT EXISTS alerts_visitor ON alerts (visitor);

-- One row per alert and menu line, so nothing is announced twice.
CREATE TABLE IF NOT EXISTS alert_matches (
    id         text PRIMARY KEY,
    alert_id   text NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    item_id    text NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    read_at    timestamptz,
    UNIQUE (alert_id, item_id)
);

-- Menus a visitor brought in, with the photo or text they came from.
CREATE TABLE IF NOT EXISTS imports (
    id            text PRIMARY KEY,
    visitor       text NOT NULL,
    kind          text NOT NULL,
    label         text NOT NULL,
    url           text,
    content       bytea,
    draft         jsonb,
    restaurant_id text REFERENCES restaurants(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS imports_visitor ON imports (visitor);

CREATE TABLE IF NOT EXISTS jobs (
    id          text PRIMARY KEY,
    name        text NOT NULL,
    status      text NOT NULL,
    result      jsonb,
    error       text,
    created_at  timestamptz NOT NULL,
    finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS cut_embeddings (
    cut       text NOT NULL,
    model     text NOT NULL,
    text_hash text NOT NULL,
    vector    vector(384) NOT NULL,
    PRIMARY KEY (cut, model)
);
CREATE INDEX IF NOT EXISTS cut_embeddings_vector
    ON cut_embeddings USING hnsw (vector vector_ip_ops);

-- Real restaurants, filled from data/real by sushifinder.real. Never mixed with the samples.
-- Everything a page shows is in data. The columns are there to search by.
CREATE TABLE IF NOT EXISTS places (
    id           text PRIMARY KEY,
    name         text NOT NULL,
    lat          double precision NOT NULL,
    lng          double precision NOT NULL,
    state        text NOT NULL,
    county       text NOT NULL,
    level        text NOT NULL,
    status       text NOT NULL,
    kind         text,
    menu_status  text NOT NULL,
    menu_read_on date,
    menu_note    text,
    data         jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS places_spot ON places (lat, lng);
CREATE INDEX IF NOT EXISTS places_county ON places (county);

CREATE TABLE IF NOT EXISTS place_lines (
    id     text PRIMARY KEY,
    place  text NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    cut    text NOT NULL,
    style  text NOT NULL,
    price  double precision,
    pieces integer,
    data   jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS place_lines_cut ON place_lines (cut);
CREATE INDEX IF NOT EXISTS place_lines_place ON place_lines (place);

CREATE TABLE IF NOT EXISTS place_packages (
    id    text PRIMARY KEY,
    place text NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    price double precision NOT NULL,
    data  jsonb NOT NULL
);

-- One row for each day a price was read. Days without a row were not checked.
CREATE TABLE IF NOT EXISTS place_prices (
    line    text NOT NULL,
    place   text NOT NULL,
    seen_on date NOT NULL,
    price   double precision NOT NULL,
    pieces  integer,
    PRIMARY KEY (line, seen_on)
);
CREATE INDEX IF NOT EXISTS place_prices_place ON place_prices (place);

-- What visitors send in about real restaurants. Hidden until a person approves it.
CREATE TABLE IF NOT EXISTS submissions (
    id         text PRIMARY KEY,
    visitor    text NOT NULL,
    kind       text NOT NULL,
    place      text,
    details    jsonb NOT NULL,
    status     text NOT NULL,
    created_at timestamptz NOT NULL,
    decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status, place);

-- What a person decided about things the import was not sure of.
CREATE TABLE IF NOT EXISTS review_decisions (
    item       text PRIMARY KEY,
    decision   text NOT NULL,
    decided_at timestamptz NOT NULL
);

-- Calls to outside services, by day.
CREATE TABLE IF NOT EXISTS api_usage (
    day      date NOT NULL,
    service  text NOT NULL,
    calls    integer NOT NULL,
    failed   integer NOT NULL,
    cost_usd double precision NOT NULL,
    PRIMARY KEY (day, service)
);

-- Alerts on real menus.
CREATE TABLE IF NOT EXISTS watches (
    id         text PRIMARY KEY,
    visitor    text NOT NULL,
    query      text NOT NULL,
    params     jsonb NOT NULL,
    created_at timestamptz NOT NULL,
    removed_at timestamptz
);
CREATE INDEX IF NOT EXISTS watches_visitor ON watches (visitor);

-- Dishes a watch knows. Without a reason it was there from the start and is no news.
CREATE TABLE IF NOT EXISTS watch_lines (
    watch    text NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    line     text NOT NULL,
    place    text NOT NULL,
    price    double precision,
    before   double precision,
    reason   text,
    found_at timestamptz NOT NULL,
    read_at  timestamptz,
    PRIMARY KEY (watch, line)
);
