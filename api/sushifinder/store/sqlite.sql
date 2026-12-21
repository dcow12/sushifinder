CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurants (
    id     TEXT PRIMARY KEY,
    name   TEXT NOT NULL,
    kind   TEXT NOT NULL,
    lat    REAL NOT NULL,
    lng    REAL NOT NULL,
    -- The visitor who imported it. Empty for the bundled samples.
    owner  TEXT,
    source TEXT
);

-- Bounding boxes for distance search. Rows follow restaurants.rowid.
CREATE VIRTUAL TABLE IF NOT EXISTS restaurant_boxes USING rtree(id, south, north, west, east);

CREATE TABLE IF NOT EXISTS menu_items (
    id            TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    cut           TEXT NOT NULL,
    name          TEXT NOT NULL,
    style         TEXT NOT NULL,
    price         REAL NOT NULL CHECK (price > 0),
    pieces        INTEGER NOT NULL CHECK (pieces > 0),
    menu_text     TEXT NOT NULL,
    last_verified TEXT NOT NULL,
    first_seen    TEXT NOT NULL,
    seasonal      INTEGER NOT NULL DEFAULT 0,
    preparation   TEXT,
    ingredients   TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS menu_items_cut ON menu_items (cut);

-- One row per cut each time a menu was checked, also when the cut was missing.
CREATE TABLE IF NOT EXISTS sightings (
    id            TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    cut           TEXT NOT NULL,
    seen_on       TEXT NOT NULL,
    on_menu       INTEGER NOT NULL,
    per_piece     REAL,
    menu_text     TEXT,
    item_id       TEXT REFERENCES menu_items(id) ON DELETE CASCADE,
    UNIQUE (restaurant_id, cut, seen_on)
);
CREATE INDEX IF NOT EXISTS sightings_cut ON sightings (cut);

CREATE TABLE IF NOT EXISTS ayce_tiers (
    id                 TEXT PRIMARY KEY,
    restaurant_id      TEXT NOT NULL REFERENCES restaurants(id),
    name               TEXT NOT NULL,
    price              REAL NOT NULL CHECK (price > 0),
    time_limit_minutes INTEGER NOT NULL,
    includes           TEXT NOT NULL,
    excludes           TEXT NOT NULL,
    rules              TEXT NOT NULL,
    styles             TEXT NOT NULL,
    menu_text          TEXT NOT NULL,
    last_verified      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
    id            TEXT PRIMARY KEY,
    visitor       TEXT NOT NULL,
    query         TEXT NOT NULL,
    params        TEXT NOT NULL,
    seasonal_only INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL,
    -- Set when the visitor removes it. It can be brought back for a day.
    removed_at    TEXT
);
CREATE INDEX IF NOT EXISTS alerts_visitor ON alerts (visitor);

-- One row per alert and menu line, so nothing is announced twice.
CREATE TABLE IF NOT EXISTS alert_matches (
    id         TEXT PRIMARY KEY,
    alert_id   TEXT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    item_id    TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    read_at    TEXT,
    UNIQUE (alert_id, item_id)
);

-- Menus a visitor brought in, with the photo or text they came from.
CREATE TABLE IF NOT EXISTS imports (
    id            TEXT PRIMARY KEY,
    visitor       TEXT NOT NULL,
    kind          TEXT NOT NULL,
    label         TEXT NOT NULL,
    url           TEXT,
    content       BLOB,
    draft         TEXT,
    restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
    created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS imports_visitor ON imports (visitor);

CREATE TABLE IF NOT EXISTS jobs (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    status      TEXT NOT NULL,
    result      TEXT,
    error       TEXT,
    created_at  TEXT NOT NULL,
    finished_at TEXT
);

-- Unit vectors stored as float32. Compared in memory, see store/sqlite.py.
CREATE TABLE IF NOT EXISTS cut_embeddings (
    cut       TEXT NOT NULL,
    model     TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    vector    BLOB NOT NULL,
    PRIMARY KEY (cut, model)
);

-- Real restaurants, filled from data/real by sushifinder.real. Never mixed with the samples.
-- Everything a page shows is in data. The columns are there to search by.
CREATE TABLE IF NOT EXISTS places (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    lat          REAL NOT NULL,
    lng          REAL NOT NULL,
    state        TEXT NOT NULL,
    county       TEXT NOT NULL,
    level        TEXT NOT NULL,
    status       TEXT NOT NULL,
    kind         TEXT,
    menu_status  TEXT NOT NULL,
    menu_read_on TEXT,
    menu_note    TEXT,
    data         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS places_spot ON places (lat, lng);
CREATE INDEX IF NOT EXISTS places_county ON places (county);

CREATE TABLE IF NOT EXISTS place_lines (
    id     TEXT PRIMARY KEY,
    place  TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    cut    TEXT NOT NULL,
    style  TEXT NOT NULL,
    price  REAL,
    pieces INTEGER,
    data   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS place_lines_cut ON place_lines (cut);
CREATE INDEX IF NOT EXISTS place_lines_place ON place_lines (place);

CREATE TABLE IF NOT EXISTS place_packages (
    id    TEXT PRIMARY KEY,
    place TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    price REAL NOT NULL,
    data  TEXT NOT NULL
);

-- One row for each day a price was read. Days without a row were not checked.
CREATE TABLE IF NOT EXISTS place_prices (
    line    TEXT NOT NULL,
    place   TEXT NOT NULL,
    seen_on TEXT NOT NULL,
    price   REAL NOT NULL,
    pieces  INTEGER,
    PRIMARY KEY (line, seen_on)
);
CREATE INDEX IF NOT EXISTS place_prices_place ON place_prices (place);

-- What visitors send in about real restaurants. Hidden until a person approves it.
CREATE TABLE IF NOT EXISTS submissions (
    id         TEXT PRIMARY KEY,
    visitor    TEXT NOT NULL,
    kind       TEXT NOT NULL,
    place      TEXT,
    details    TEXT NOT NULL,
    status     TEXT NOT NULL,
    created_at TEXT NOT NULL,
    decided_at TEXT
);
CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status, place);

-- What a person decided about things the import was not sure of.
CREATE TABLE IF NOT EXISTS review_decisions (
    item       TEXT PRIMARY KEY,
    decision   TEXT NOT NULL,
    decided_at TEXT NOT NULL
);

-- Calls to outside services, by day.
CREATE TABLE IF NOT EXISTS api_usage (
    day      TEXT NOT NULL,
    service  TEXT NOT NULL,
    calls    INTEGER NOT NULL,
    failed   INTEGER NOT NULL,
    cost_usd REAL NOT NULL,
    PRIMARY KEY (day, service)
);

-- Alerts on real menus.
CREATE TABLE IF NOT EXISTS watches (
    id         TEXT PRIMARY KEY,
    visitor    TEXT NOT NULL,
    query      TEXT NOT NULL,
    params     TEXT NOT NULL,
    created_at TEXT NOT NULL,
    removed_at TEXT
);
CREATE INDEX IF NOT EXISTS watches_visitor ON watches (visitor);

-- Dishes a watch knows. Without a reason it was there from the start and is no news.
CREATE TABLE IF NOT EXISTS watch_lines (
    watch    TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    line     TEXT NOT NULL,
    place    TEXT NOT NULL,
    price    REAL,
    before   REAL,
    reason   TEXT,
    found_at TEXT NOT NULL,
    read_at  TEXT,
    PRIMARY KEY (watch, line)
);
