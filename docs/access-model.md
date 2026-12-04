# Who can see what

Moonraker's Analytics is for groups of friends who play together. Signing up
is open, so "signed in" must not mean "can read everything".

## The rule

A signed-in player can see:

- their own profile;
- guest profiles they created;
- players who share a group with them;
- players they have played, or recorded, a finished game with.

A **group** is visible to its creator, its members, and anyone who played in or
recorded a finished game filed in it.

A **game** (with its participants and turns) is visible to its host, its
participants, and anyone who can see the group it was filed in.

Signed-out visitors see nothing except the public preview, which uses
made-up data.

Finding a new player to add to a game is the one deliberate exception: the
player-name search returns an exact match (id and name only) so a host can
add someone they have not played with yet. Adding them still needs that
player's passcode or an approved group.

## Where it is enforced

The rule is written once, in the `authz` schema
(`supabase/migrations/20261204000100_moonrakers_access_helpers.sql`):

| Helper | Use |
| --- | --- |
| `authz.visible_profile_ids()`, `authz.visible_group_ids()`, `authz.visible_game_ids()` | RLS policies: `using (id in (select authz.visible_profile_ids()))` |
| `authz.can_view_profile(id)`, `authz.can_view_group(id)`, `authz.can_view_game(id)` | checks inside functions |
| `authz.assert_can_view_profile(id)` | first line of any read RPC that takes a target player; raises SQLSTATE 42501 |

Every table policy and every `SECURITY DEFINER` read function uses these
helpers instead of its own condition. `supabase/tests/` holds the access
matrix that pins the rule down for each table and function, so a migration
that widens access fails CI.

## Writes

Clients never write game tables directly. Finished games are saved through
`save_completed_game`, which checks the host, group membership and each
player's consent (passcode or an approved group); deletes go through
`delete_completed_game`. Profile and group changes go through their RPCs,
which validate names and limits.
