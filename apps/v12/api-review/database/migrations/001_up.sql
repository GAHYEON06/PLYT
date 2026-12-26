BEGIN;
CREATE SCHEMA plyt;
SET LOCAL search_path = plyt, pg_catalog;

-- 계정과 관계
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL CHECK (btrim(email) <> ''),
 password_hash text NOT NULL,
 display_name text NOT NULL CHECK (btrim(display_name) <> ''),
 avatar_key text, bio text, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX email_ci ON users(lower(btrim(email)));
CREATE TABLE sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users,
 expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX session_owner ON sessions(user_id);
CREATE TABLE friendships (
 requester uuid REFERENCES users, recipient uuid REFERENCES users,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','declined','cancelled')),
 requested_at timestamptz NOT NULL DEFAULT now(), responded_at timestamptz,
 PRIMARY KEY(requester,recipient), CHECK(requester<>recipient)
);
CREATE UNIQUE INDEX friend_pair ON friendships(least(requester,recipient),greatest(requester,recipient));
CREATE TABLE follows (
 follower uuid REFERENCES users, target uuid REFERENCES users,
 PRIMARY KEY(follower,target), CHECK(follower<>target)
);
CREATE TABLE blocks (
 blocker uuid REFERENCES users, target uuid REFERENCES users,
 PRIMARY KEY(blocker,target), CHECK(blocker<>target)
);

-- 방과 메시지
CREATE TABLE rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES users,
 kind text NOT NULL CHECK(kind IN ('dm','group')), title text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE members (
 room_id uuid REFERENCES rooms, user_id uuid REFERENCES users,
 joined_at timestamptz NOT NULL DEFAULT now(), left_at timestamptz, banned boolean NOT NULL DEFAULT false,
 PRIMARY KEY(room_id,user_id)
);
ALTER TABLE rooms ADD FOREIGN KEY(id,owner_id) REFERENCES members DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE invites (
 token_hash text PRIMARY KEY, room_id uuid NOT NULL, issuer uuid NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz,
 use_limit integer NOT NULL CHECK(use_limit>0), used integer NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND use_limit),
 FOREIGN KEY(room_id,issuer) REFERENCES members
);
CREATE TABLE messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, room_id uuid NOT NULL, sender uuid NOT NULL,
 client_id uuid NOT NULL, body text NOT NULL CHECK(btrim(body)<>''), sent_at timestamptz NOT NULL DEFAULT now(),
 deleted_at timestamptz, FOREIGN KEY(room_id,sender) REFERENCES members,
 UNIQUE(room_id,sender,client_id), UNIQUE(room_id,id)
);
CREATE TABLE read_marks (
 room_id uuid, user_id uuid, message_id bigint NOT NULL, PRIMARY KEY(room_id,user_id),
 FOREIGN KEY(room_id,user_id) REFERENCES members, FOREIGN KEY(room_id,message_id) REFERENCES messages(room_id,id)
);

-- 방송과 클립
CREATE TABLE streams (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL, host_id uuid NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz CHECK(ended_at>=started_at),
 recording text NOT NULL DEFAULT 'off' CHECK(recording IN ('off','on','failed','stopped')),
 retention_ms integer NOT NULL DEFAULT 120000 CHECK(retention_ms IN (120000,300000)),
 allow_effects boolean NOT NULL DEFAULT false, FOREIGN KEY(room_id,host_id) REFERENCES members,
 UNIQUE(id,room_id), UNIQUE(id,host_id)
);
CREATE INDEX room_history ON streams(room_id,started_at DESC);
CREATE TABLE viewers (
 stream_id uuid, room_id uuid NOT NULL, user_id uuid, joined_at timestamptz NOT NULL DEFAULT now(), left_at timestamptz,
 PRIMARY KEY(stream_id,user_id), FOREIGN KEY(stream_id,room_id) REFERENCES streams(id,room_id),
 FOREIGN KEY(room_id,user_id) REFERENCES members
);
CREATE TABLE segments (
 stream_id uuid REFERENCES streams, start_ms bigint CHECK(start_ms>=0), end_ms bigint NOT NULL CHECK(end_ms>start_ms),
 object_key text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, PRIMARY KEY(stream_id,start_ms)
);
CREATE INDEX segment_expiry ON segments(expires_at);
CREATE TABLE edits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stream_id uuid NOT NULL, editor uuid NOT NULL,
 anchor_ms bigint NOT NULL CHECK(anchor_ms>=0), window_ms integer NOT NULL DEFAULT 120000 CHECK(window_ms IN (120000,300000)),
 expires_at timestamptz NOT NULL, FOREIGN KEY(stream_id,editor) REFERENCES viewers,
 UNIQUE(id,stream_id)
);
CREATE TABLE holds (
 edit_id uuid, stream_id uuid NOT NULL, start_ms bigint, PRIMARY KEY(edit_id,start_ms),
 FOREIGN KEY(edit_id,stream_id) REFERENCES edits(id,stream_id) ON DELETE CASCADE,
 FOREIGN KEY(stream_id,start_ms) REFERENCES segments
);
CREATE TABLE clips (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), edit_id uuid NOT NULL, stream_id uuid NOT NULL,
 request_id uuid NOT NULL, start_ms bigint NOT NULL CHECK(start_ms>=0), end_ms bigint NOT NULL CHECK(end_ms>start_ms),
 video_key text, thumbnail_key text, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 FOREIGN KEY(edit_id,stream_id) REFERENCES edits(id,stream_id), UNIQUE(edit_id,request_id), UNIQUE(id,stream_id)
);
CREATE FUNCTION check_clip() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,plyt AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM edits e JOIN streams s ON s.id=e.stream_id
   WHERE e.id=NEW.edit_id AND e.stream_id=NEW.stream_id AND e.expires_at>clock_timestamp()
   AND e.window_ms<=s.retention_ms AND NEW.start_ms>=e.anchor_ms-e.window_ms AND NEW.end_ms<=e.anchor_ms)
 THEN RAISE EXCEPTION 'invalid or expired clip window' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clip_window BEFORE INSERT OR UPDATE OF edit_id,stream_id,start_ms,end_ms ON clips
 FOR EACH ROW EXECUTE FUNCTION check_clip();
CREATE TABLE clip_jobs (
 clip_id uuid PRIMARY KEY REFERENCES clips, state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','ready','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0), last_error text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE shares (
 token_hash text PRIMARY KEY, clip_id uuid NOT NULL, stream_id uuid NOT NULL, approved_by uuid NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz,
 FOREIGN KEY(clip_id,stream_id) REFERENCES clips(id,stream_id), FOREIGN KEY(stream_id,approved_by) REFERENCES streams(id,host_id)
);

-- 참여와 커뮤니티
CREATE TABLE interactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stream_id uuid NOT NULL, actor uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('draw','effect','cheer')), payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, displayed_at timestamptz,
 FOREIGN KEY(stream_id,actor) REFERENCES viewers
);
CREATE TABLE missions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stream_id uuid NOT NULL, proposer uuid NOT NULL, description text NOT NULL,
 success_effect text, failure_effect text, state text NOT NULL DEFAULT 'proposed'
 CHECK(state IN ('proposed','accepted','declined','cancelled','won','lost')),
 judged_by uuid REFERENCES users, judged_at timestamptz, FOREIGN KEY(stream_id,proposer) REFERENCES viewers,
 CHECK((state IN ('won','lost')) = (judged_by IS NOT NULL AND judged_at IS NOT NULL))
);
CREATE TABLE posts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clip_id uuid NOT NULL, stream_id uuid NOT NULL,
 author uuid NOT NULL, caption text, visibility text NOT NULL DEFAULT 'room' CHECK(visibility IN ('room','public')),
 approved_by uuid, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 FOREIGN KEY(clip_id,stream_id) REFERENCES clips(id,stream_id),
 FOREIGN KEY(stream_id,author) REFERENCES viewers, FOREIGN KEY(stream_id,approved_by) REFERENCES streams(id,host_id),
 CHECK(visibility='room' OR approved_by IS NOT NULL)
);
CREATE INDEX feed ON posts(created_at DESC,id) WHERE deleted_at IS NULL;
CREATE TABLE comments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), post_id uuid NOT NULL REFERENCES posts, author uuid NOT NULL REFERENCES users,
 body text NOT NULL CHECK(btrim(body)<>''), created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX comment_thread ON comments(post_id,created_at);
CREATE TABLE likes (
 post_id uuid REFERENCES posts, user_id uuid REFERENCES users, PRIMARY KEY(post_id,user_id)
);
CREATE TABLE reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter uuid NOT NULL REFERENCES users,
 post_id uuid REFERENCES posts, comment_id uuid REFERENCES comments, reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, CHECK(num_nonnulls(post_id,comment_id)=1)
);
CREATE TABLE notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recipient uuid NOT NULL REFERENCES users,
 kind text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
);
CREATE INDEX inbox ON notifications(recipient,id DESC) WHERE read_at IS NULL;
COMMIT;
