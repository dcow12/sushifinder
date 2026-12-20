CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurants (
    id     TEXT PRIMARY KEY,
    name   TEXT NOT NULL,
    kind   TEXT NOT NULL,
    lat    REAL NOT NULL,
    lng    REAL NOT NULL
);

-- Bounding boxes for distance search. Rows follow restaurants.rowid.
CREATE VIRTUAL TABLE IF NOT EXISTS restaurant_boxes USING rtree(id, south, north, west, east);

CREATE TABLE IF NOT EXISTS menu_items (
    id            TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
    cut           TEXT NOT NULL,
    name          TEXT NOT NULL,
    style         TEXT NOT NULL,
    price         REAL NOT NULL CHECK (price > 0),
    pieces        INTEGER NOT NULL CHECK (pieces > 0),
    menu_text     TEXT NOT NULL,
    last_verified TEXT NOT NULL,
    first_seen    TEXT NOT NULL,
    seasonal      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS menu_items_cut ON menu_items (cut);

CREATE TABLE IF NOT EXISTS ayce_tiers (
    id                 TEXT PRIMARY KEY,
    restaurant_id      TEXT NOT NULL REFERENCES restaurants(id),
    name               TEXT NOT NULL,
    price              REAL NOT NULL CHECK (price > 0),
    time_limit_minutes INTEGER NOT NULL,
    includes           TEXT NOT NULL,
    excludes           TEXT NOT NULL,
    styles             TEXT NOT NULL,
    menu_text          TEXT NOT NULL,
    last_verified      TEXT NOT NULL
);

-- Unit vectors stored as float32. Compared in memory, see store/sqlite.py.
CREATE TABLE IF NOT EXISTS cut_embeddings (
    cut       TEXT NOT NULL,
    model     TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    vector    BLOB NOT NULL,
    PRIMARY KEY (cut, model)
);
