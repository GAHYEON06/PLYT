BEGIN;
SET LOCAL search_path=plyt,pg_catalog;
CREATE FUNCTION pg_temp.reject(q text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 EXECUTE q;
 RAISE EXCEPTION 'unexpected success: %',q;
EXCEPTION WHEN OTHERS THEN
 IF SQLSTATE <> expected THEN RAISE; END IF;
END $$;
INSERT INTO users(email,password_hash,display_name) VALUES ('a@example.invalid','test','A') RETURNING id AS a \gset
INSERT INTO users(email,password_hash,display_name) VALUES ('b@example.invalid','test','B') RETURNING id AS b \gset
INSERT INTO rooms(owner_id,kind) VALUES (:'a','group') RETURNING id AS r \gset
INSERT INTO members(room_id,user_id) VALUES (:'r',:'a'),(:'r',:'b');
SET CONSTRAINTS ALL IMMEDIATE;
INSERT INTO streams(room_id,host_id) VALUES (:'r',:'a') RETURNING id AS s \gset
INSERT INTO viewers(stream_id,room_id,user_id) VALUES (:'s',:'r',:'b');
INSERT INTO edits(stream_id,editor,anchor_ms,expires_at) VALUES (:'s',:'b',180000,now()+interval '5 min') RETURNING id AS e \gset
INSERT INTO segments VALUES (:'s',145000,165000,'demo',now());
INSERT INTO holds VALUES (:'e',:'s',145000);
SELECT pg_temp.reject('DELETE FROM segments','23503');
INSERT INTO clips(edit_id,stream_id,request_id,start_ms,end_ms) VALUES (:'e',:'s',gen_random_uuid(),145000,165000) RETURNING id AS c \gset
INSERT INTO clip_jobs(clip_id) VALUES (:'c');
UPDATE clips SET start_ms=60000,end_ms=180000;
SELECT pg_temp.reject('UPDATE clips SET start_ms=59999','23514');
SELECT pg_temp.reject('UPDATE clips SET end_ms=180001','23514');
SELECT pg_temp.reject('INSERT INTO clips(edit_id,stream_id,request_id,start_ms,end_ms) SELECT edit_id,stream_id,request_id,start_ms,end_ms FROM clips','23505');
SELECT pg_temp.reject(format('INSERT INTO shares VALUES (''bad'',%L,%L,%L,now())',:'c',:'s',:'b'),'23503');
INSERT INTO shares VALUES ('ok',:'c',:'s',:'a',now()+interval '1 hour');
INSERT INTO posts(clip_id,stream_id,author) VALUES (:'c',:'s',:'b');
SELECT pg_temp.reject('UPDATE posts SET visibility=''public''','23514');
UPDATE posts SET visibility='public', approved_by=:'a';
UPDATE edits SET expires_at=now()-interval '1 second';
SELECT pg_temp.reject('UPDATE clips SET start_ms=61000','23514');
ROLLBACK;
