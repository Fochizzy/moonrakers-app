# Moonrakers app

Expo (React Native) app at the root, Next.js dashboard in `apps/dashboard`.

## Basics

- Node 24 is required (`package.json` engines). In cloud sessions run
  `export PATH=/opt/node24/bin:$PATH` first; the default node is older.
- Checks: `npm run -s typecheck`, `npm run -s lint:all`,
  `node scripts/run-all-tests.cjs [filter]` (source guard tests), and
  `npx vitest run` inside `apps/dashboard`.
- Colors come from `theme/colors.ts` only. A lint rule rejects hex literals in
  `app/` and `components/`; add a token instead. Player colors are
  `palette.player`, shared by the app, charts and dashboard.

## Building and releasing (Android)

Releases are built on EAS and submitted to Google Play with the service
account key stored on EAS (Credentials → Android → com.fochizzy.moonrakers).
The submit profiles in `eas.json` have no `serviceAccountKeyPath` on purpose.

**Production is not open yet.** Google Play has not granted Production access
(it needs 12 testers opted in to the closed test for 14 unbroken days), so a
production submit fails with "Precondition check failed". Ship to the
`alpha` (Closed testing) and `internal` tracks. When access is granted, switch
`release:android` back to `--auto-submit-with-profile production` and update
`docs/play-store-autopublish.md`.

### Auth in cloud sessions

The Expo access token is a network secret on the cloud environment for
`api.expo.dev`; no environment variable holds it. EAS CLI still requires
`EXPO_TOKEN` to be set, so pass a placeholder and the proxy swaps in the real
token:

```bash
EXPO_TOKEN=proxy-injected npx eas-cli whoami
```

If that answers "bearer token format is invalid", the saved token is missing
or malformed. Ask the user for a new one with the credential form (host
`api.expo.dev`); it is created at expo.dev → Account settings → Access tokens.
Never ask for it in chat.

### Release steps

1. Release from the branch the user names (normally `master`), with a clean
   working tree.
2. Full build and submit to alpha, bumping the patch version:

   ```bash
   EXPO_TOKEN=proxy-injected npm run release:android
   ```

   Then commit and push the `package.json` / `package-lock.json` version bump.
   EAS increments the Android version code itself (`appVersionSource: remote`).
3. Or step by step:

   ```bash
   EXPO_TOKEN=proxy-injected npx eas-cli build -p android --profile production --non-interactive --no-wait
   ```

   ```bash
   EXPO_TOKEN=proxy-injected npx eas-cli submit -p android --profile alpha --id <build-id> --non-interactive
   ```

   Repeat the submit with `--profile internal` to reach internal testers too.
   Watch a build with `eas-cli build:view <build-id> --json`; Android builds
   take about 25 minutes.

Files that are gitignored or listed in `.git/info/exclude` are not uploaded,
but move any untracked local-only files out of the tree before building to be
safe.

`runtimeVersion` follows the app version, so over-the-air updates
(`npm run update:production`) only reach installs of the same version.
