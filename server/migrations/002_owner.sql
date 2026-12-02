-- Owner mod menu: new report categories (ESP, Invisibility) and saved custom weapons.
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_category_check;
ALTER TABLE reports ADD CONSTRAINT reports_category_check
  CHECK (category IN ('glitches','mean','harassment','inappropriate','esp','invisibility'));

CREATE TABLE IF NOT EXISTS owner_weapons (
  id          SERIAL PRIMARY KEY,
  player_id   INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 24),
  spec        JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_weapons_player_idx ON owner_weapons (player_id, created_at);
