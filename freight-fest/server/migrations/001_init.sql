-- FREIGHT FEST initial schema

-- Players. IDs are assigned by the server inside a locked transaction as MAX(id)+1,
-- so the very first successful registration is always ID 0. IDs can never change.
CREATE TABLE players (
  id              INTEGER PRIMARY KEY CHECK (id >= 0),
  username        TEXT NOT NULL,
  username_lower  TEXT NOT NULL UNIQUE,
  display_name    TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  level           INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  xp              BIGINT NOT NULL DEFAULT 0 CHECK (xp >= 0),
  coins           BIGINT NOT NULL DEFAULT 250 CHECK (coins >= 0),
  equipped        JSONB NOT NULL DEFAULT '{}'::jsonb,
  title           TEXT NOT NULL DEFAULT 'Newcomer',
  banned_until    TIMESTAMPTZ,
  ban_reason      TEXT,
  muted_until     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX players_level_idx ON players (level DESC, xp DESC);

CREATE FUNCTION ff_players_immutable_id() RETURNS trigger AS $$
BEGIN
  IF NEW.id <> OLD.id THEN RAISE EXCEPTION 'player id is permanent'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER players_immutable_id BEFORE UPDATE OF id ON players
  FOR EACH ROW EXECUTE FUNCTION ff_players_immutable_id();

-- Staff roles. No row = normal PLAYER. Only player 0 can ever hold OWNER, and player 0
-- can never hold anything else. Enforced by the database, not just the app.
CREATE TABLE staff_roles (
  player_id   INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('OWNER','ADMIN','MODERATOR','STAFF')),
  granted_by  INTEGER REFERENCES players(id),
  granted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT owner_only_player_zero CHECK (role <> 'OWNER' OR player_id = 0),
  CONSTRAINT player_zero_always_owner CHECK (player_id <> 0 OR role = 'OWNER')
);

CREATE FUNCTION ff_grant_owner() RETURNS trigger AS $$
BEGIN
  IF NEW.id = 0 THEN
    INSERT INTO staff_roles (player_id, role) VALUES (0, 'OWNER')
      ON CONFLICT (player_id) DO UPDATE SET role = 'OWNER';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER players_grant_owner AFTER INSERT ON players
  FOR EACH ROW EXECUTE FUNCTION ff_grant_owner();

CREATE FUNCTION ff_protect_owner() RETURNS trigger AS $$
BEGIN
  IF OLD.player_id = 0 THEN RAISE EXCEPTION 'the owner role cannot be removed'; END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER staff_roles_protect_owner BEFORE DELETE ON staff_roles
  FOR EACH ROW EXECUTE FUNCTION ff_protect_owner();

-- Cosmetics / item catalog (seeded from shared/catalog.js on every boot)
CREATE TABLE items (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  slot       TEXT NOT NULL,
  price      INTEGER NOT NULL CHECK (price >= 0),
  shop       BOOLEAN NOT NULL,
  min_role   TEXT,
  rarity     TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE inventory (
  player_id   INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  item_id     TEXT NOT NULL REFERENCES items(id),
  source      TEXT NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, item_id)
);

CREATE TABLE purchases (
  id         BIGSERIAL PRIMARY KEY,
  player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  item_id    TEXT NOT NULL REFERENCES items(id),
  price      INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE coin_transactions (
  id            BIGSERIAL PRIMARY KEY,
  player_id     INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  delta         BIGINT NOT NULL,
  balance_after BIGINT NOT NULL,
  reason        TEXT NOT NULL,
  actor_id      INTEGER REFERENCES players(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX coin_tx_player_idx ON coin_transactions (player_id, created_at DESC);

-- Friends: one row per direction. Pending requests have status 'pending' in the requester row.
CREATE TABLE friendships (
  player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  friend_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status     TEXT NOT NULL CHECK (status IN ('pending','accepted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, friend_id),
  CHECK (player_id <> friend_id)
);

CREATE TABLE reports (
  id           BIGSERIAL PRIMARY KEY,
  reporter_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  target_id    INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  category     TEXT NOT NULL CHECK (category IN ('glitches','mean','harassment','inappropriate')),
  explanation  TEXT NOT NULL DEFAULT '' CHECK (length(explanation) <= 300),
  room_code    TEXT,
  report_day   DATE NOT NULL DEFAULT CURRENT_DATE,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed')),
  reviewed_by  INTEGER REFERENCES players(id),
  reviewed_at  TIMESTAMPTZ,
  action_taken TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reporter_id <> target_id)
);
-- Anti-spam: one report per reporter per target per day.
CREATE UNIQUE INDEX reports_once_per_day ON reports (reporter_id, target_id, report_day);
CREATE INDEX reports_status_idx ON reports (status, created_at DESC);

CREATE TABLE player_achievements (
  player_id      INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  unlocked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, achievement_id)
);

-- Progression: discovered zones, collectibles, notes, drawings, secrets
CREATE TABLE player_discoveries (
  player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  key        TEXT NOT NULL,
  found_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, kind, key)
);

CREATE TABLE daily_progress (
  player_id    INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  day          TEXT NOT NULL,
  challenge_id TEXT NOT NULL,
  progress     INTEGER NOT NULL DEFAULT 0,
  completed    BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (player_id, day, challenge_id)
);

CREATE TABLE player_stats (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,
  value     BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, key)
);

CREATE TABLE staff_logs (
  id         BIGSERIAL PRIMARY KEY,
  actor_id   INTEGER REFERENCES players(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  target_id  INTEGER REFERENCES players(id) ON DELETE SET NULL,
  details    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX staff_logs_time_idx ON staff_logs (created_at DESC);

CREATE TABLE activity_logs (
  id         BIGSERIAL PRIMARY KEY,
  kind       TEXT NOT NULL,
  player_id  INTEGER REFERENCES players(id) ON DELETE SET NULL,
  room_code  TEXT,
  details    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_logs_time_idx ON activity_logs (created_at DESC);

CREATE TABLE game_settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by INTEGER REFERENCES players(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login sessions (connect-pg-simple), so logins survive server restarts.
CREATE TABLE user_sessions (
  sid    VARCHAR NOT NULL PRIMARY KEY,
  sess   JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX user_sessions_expire_idx ON user_sessions (expire);
