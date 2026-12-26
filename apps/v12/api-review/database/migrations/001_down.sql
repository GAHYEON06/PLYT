BEGIN;
SET LOCAL search_path=plyt,pg_catalog;
DROP TABLE plyt.notifications, plyt.reports, plyt.likes, plyt.comments, plyt.posts, plyt.missions, plyt.interactions, plyt.shares, plyt.clip_jobs, plyt.clips, plyt.holds, plyt.edits, plyt.segments, plyt.viewers, plyt.streams, plyt.read_marks, plyt.messages, plyt.invites, plyt.members, plyt.rooms, plyt.blocks, plyt.follows, plyt.friendships, plyt.sessions, plyt.users;
DROP FUNCTION plyt.check_clip();
DROP SCHEMA plyt;
COMMIT;
