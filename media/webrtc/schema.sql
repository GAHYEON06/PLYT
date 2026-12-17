CREATE SCHEMA IF NOT EXISTS plyt_media;
CREATE TABLE IF NOT EXISTS plyt_media.rooms (
  id uuid PRIMARY KEY, title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE TABLE IF NOT EXISTS plyt_media.broadcasts (
  id uuid PRIMARY KEY, room_id uuid NOT NULL REFERENCES plyt_media.rooms,
  started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
  state text NOT NULL CHECK (state IN ('starting','live','finished','failed'))
);
CREATE UNIQUE INDEX IF NOT EXISTS single_publisher ON plyt_media.broadcasts(room_id) WHERE ended_at IS NULL;
CREATE TABLE IF NOT EXISTS plyt_media.clips (
  id uuid PRIMARY KEY, broadcast_id uuid NOT NULL REFERENCES plyt_media.broadcasts,
  start_ms bigint NOT NULL CHECK(start_ms>=0), end_ms bigint NOT NULL,
  duration_ms bigint NOT NULL CHECK(duration_ms>0), created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(end_ms>start_ms AND end_ms-start_ms<=120000)
);
CREATE INDEX IF NOT EXISTS clips_by_stream ON plyt_media.clips(broadcast_id);
CREATE INDEX IF NOT EXISTS streams_by_room ON plyt_media.broadcasts(room_id);
