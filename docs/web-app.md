# Moonraker's Analytics on the web

The same Expo app that runs on Android also runs in any modern browser at **https://app.moonrakersapp.org**. It has the same screens, the same sign-in and the same data, because both clients talk to the same Supabase project. Phones are the main target: the site works in mobile browsers, follows the notch and keyboard, and can be added to the home screen. On a laptop or desktop it shows a centered, phone-width column.

This is separate from the analytics dashboard at www.moonrakersapp.org (`apps/dashboard`), which is its own Next.js app.

## How it's built and hosted

| Piece | Where | What it does |
| --- | --- | --- |
| Browser build | `npm run web:build` (`scripts/build-web.mjs`) | Runs `expo export --platform web` into `dist-web/` as a single-page app (one `index.html`, one hashed JS bundle, hashed assets), then writes `dist-web/version.json` with the bundle path, app version, commit and build time. |
| Page shell | `public/index.html` | Mobile viewport and safe areas, an iOS-only guard against zooming into form fields, dynamic viewport height, no pull-to-refresh, and a splash screen with a retry while the bundle loads. |
| Home-screen install | `public/manifest.webmanifest`, `public/icons/` | Name, colors and icons used by "Add to Home Screen" and "Install app". |
| Hosting | `wrangler.jsonc` (repo root) | An assets-only Cloudflare Worker named `moonrakers-app`. Cloudflare serves the files directly, with no Worker code running per request. Any path without a file (a deep link such as `/player-profile/abc`, or a reload) gets `index.html`, and Expo Router takes over in the browser. |
| Headers | `public/_headers` | Hashed bundles and assets are cached for a year; `index.html` and `version.json` are always fresh. Security headers apply everywhere, and the workers.dev fallback URL is kept out of search results. |
| Deploys | `.github/workflows/deploy-web.yml` | After the `verify` workflow passes on a push to `master`, builds that exact commit and runs `wrangler deploy`. |

The site answers on `app.moonrakersapp.org` and on a fallback URL, `moonrakers-app.<account-subdomain>.workers.dev`, where `<account-subdomain>` is the account's workers.dev subdomain from **Workers & Pages** in the Cloudflare dashboard.

## How updates reach the website

1. A change merges to `master`.
2. `verify` runs: typecheck, lint and the test suites.
3. If `verify` passes, `deploy-web` builds the commit `verify` tested and deploys it. The website runs the new code a few minutes after the merge.
4. Tabs that are already open notice the new build:
   - when do they check? 15 seconds after the page loads, every 10 minutes while the tab is visible, and when the user comes back to the tab;
   - what does the user see? A small banner reading "A new version is ready", with **Update** (reloads the page) and dismiss;
   - when does it apply by itself? Only if the tab sat in the background for at least 10 minutes and the user comes back to a read-only screen (history, stats, profiles and the like) while nothing is being typed. It never reloads during a game, game setup or any form.

The website and the Android app update independently. The website always runs the newest verified `master`. The Android app still updates through EAS: run `npm run update:production` for an over-the-air update, or ship a new build. Data doesn't need syncing: games, players, groups and saved game drafts live in Supabase, so anything recorded on one device shows up on the other.

## One-time setup

### 1. Allow the web address in Supabase sign-in emails

Email confirmation and password-reset links send people back to `/auth/callback` on the site that requested them (password resets add `?type=recovery`). Supabase only redirects to allow-listed URLs. In the Supabase dashboard, go to **Authentication → URL Configuration → Redirect URLs** and add:

- `https://app.moonrakersapp.org/**`
- `https://moonrakers-app.<account-subdomain>.workers.dev/**`, if people will sign up or reset passwords on the fallback URL

Keep the existing entries, including the Android app's `moonrakers://` callback. Don't change the **Site URL**: other clients rely on it.

### 2. Do the first deploy

The first deploy creates the `moonrakers-app` Worker and attaches `app.moonrakersapp.org`. Cloudflare then adds the DNS record and edge certificate itself. The `moonrakersapp.org` zone must be in the same Cloudflare account. Cloudflare refuses a custom domain on a hostname that already has a CNAME record, so `app.moonrakersapp.org` must not have one (today it has no DNS record at all).

The simplest path is to deploy once from your own computer:

```bash
npx wrangler login
```

```bash
npm run web:deploy
```

Creating a Worker and attaching a custom domain need more access than routine deploys. Your own login has that access, so the CI token in the next step can stay narrow.

### 3. Let CI deploy every verified push

1. In the Cloudflare dashboard, go to **Manage account → Account API tokens** and select **Create Token**. Pick the **Edit Cloudflare Workers** template and scope it to this account and the `moonrakersapp.org` zone. Keep the template's **Zone → Workers Routes → Edit** permission: Cloudflare requires it on a zone for any deploy that adds or changes a custom domain there.
2. In GitHub, go to **Settings → Secrets and variables → Actions** and add the following repository secrets:
   - `CLOUDFLARE_API_TOKEN`: the token from step 1;
   - `CLOUDFLARE_ACCOUNT_ID`: the account ID from the Cloudflare dashboard. This one may be left empty if the token covers a single account.
3. From now on, every push to `master` that passes `verify` deploys the site. To redeploy by hand, open **Actions → deploy-web → Run workflow** and pick the branch to deploy. Note that a manual run deploys that branch to production.

Until the token secret exists, `deploy-web` skips itself with a notice instead of failing. GitHub runs `deploy-web` only once the workflow file is on `master`.

If you'd rather use Cloudflare's own CI (Workers Builds) instead of GitHub Actions, connect the repo to the `moonrakers-app` Worker with root directory `/`, build command `npm run web:build`, deploy command `npx wrangler deploy` and production branch `master`. Then delete `.github/workflows/deploy-web.yml`; with both in place, every push deploys twice.

## Working on the web version

```bash
npm run web          # Expo dev server in the browser, with fast refresh
npm run web:build    # production build into dist-web/
npm run web:preview  # production build served by wrangler dev at http://localhost:8787
```

`web:preview` is the closest thing to production. It serves `dist-web/` with the real `_headers` rules and the same single-page-app fallback. The update banner only appears with production builds, because the dev server has no hashed bundle to compare.

Browser-specific code lives in a few places:

- `lib/web/`: the in-app dialog that stands in for `Alert.alert`, the update checker, and the screen wake lock;
- `components/web/`: the dialog host, the update banner and the desktop column;
- `utils/files/textFiles.web.ts`: downloads and file reads;
- `utils/files/shareTextInBrowser.ts`: sharing.

Metro builds `*.web.ts` files only for the browser, and Android keeps the plain `*.ts` file. Tests whose names start with `scripts/web-` cover all of these.

## Differences from the Android app

- **Exports** (backup JSON and the roster CSV) download as files instead of opening the share sheet. On phones they land in Downloads or the Files app. **Import** opens the browser's file picker.
- **Sharing a game result** uses the browser's share sheet where there is one, and otherwise copies the result to the clipboard.
- **Saved logins** come from the browser's password manager. The app's "Remember me" option is hidden on the web, so passwords are never stored in browser storage.
- **Keeping the screen awake** during a game uses the browser's Screen Wake Lock API, which current Chrome, Edge and Safari support. The game screen asks for it again when you come back to the tab.
- **Haptics** do nothing in browsers.
- **Images:** a few large images have smaller copies (`assets/*.web.png`) that only the web build uses, to save mobile data.
