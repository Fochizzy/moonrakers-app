-- Defense in depth: only the owner can reach these tables, and every function that
-- uses them runs as the owner. No policies means no other role can read or write rows.
-- online_review_turns is not created by this repository, so it may be absent locally.
alter table if exists private.guest_passcode_failures enable row level security;
alter table if exists private.player_passcode_failures enable row level security;
alter table if exists private.online_review_turns enable row level security;
alter table if exists private.group_member_authorizations enable row level security;
