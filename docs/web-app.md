# Moonraker's Analytics on the web

The same Expo app that runs on Android can run in a modern browser. Both clients use the same screens, sign-in and Supabase project. On phones, the site adapts to the notch and keyboard and can be added to the home screen. On computers, screens use a desktop canvas with side-by-side panels, report filters beside results, and multi-column card lists.

The dashboard opens at [www.moonrakersapp.org](https://www.moonrakersapp.org/). All app screens run on that same website under [/app/](https://www.moonrakersapp.org/app/), where they share the dashboard sign-in. This includes live scoring, online game records, Game Coach, player and group management, and every statistics screen. The standalone browser app also runs at [app.moonrakersapp.org](https://app.moonrakersapp.org/).

The `deploy-web` workflow exports the same verified commit for both addresses. `npm run web:build:website` builds the `/app/` version into `dist-website-app/`. `wrangler.website-app.jsonc` serves those files and nested app routes. The dashboard itself continues to use the manual `deploy-dashboard` workflow.

## How it's built and hosted

| Piece | Where | What it does |
| --- | --- | --- |
| Browser build | `npm run web:build` (`scripts/build-web.mjs`) | Runs `expo export --platform web` into `dist-web/` as a single-page app (one `index.html`, one hashed JS bundle, hashed assets), then writes `dist-web/version.json` with the bundle path, app version, commit and build time. |
| Page shell | `public/index.html` | Mobile viewport and safe areas, an iOS-only guard against zooming into form fields, dynamic viewport height, no pull-to-refresh, and a splash screen with a retry while the bundle loads. |
| Home-screen install | `public/manifest.webmanifest`, `public/icons/` | Name, colors and icons used by "Add to Home Screen" and "Install app". |
| Hosting | `wrangler.jsonc` (repo root) | An assets-only Cloudflare Worker named `moonrakers-app`. Cloudflare serves the files directly, with no Worker code running per request. Any path without a file (a deep link such as `/player-profile/abc`, or a reload) gets `index.html`, and Expo Router takes over in the browser. |
| Headers | `public/_headers` | Hashed bundles and assets are cached for a year; `index.html` and `version.json` are always fresh. Security headers apply everywhere, and the workers.dev fallback URL is kept out of search results. |
| Deploys | `.github/workflows/deploy-web.yml` | Builds the exact commit that passed `verify` on a push to `master` and deploys it if it is still the head of `master`. |

After the first deploy, the site will be available at `app.moonrakersapp.org` and at `moonrakers-app.<account-subdomain>.workers.dev`. Find `<account-subdomain>` on **Workers & Pages** in the Cloudflare dashboard.

## How updates reach the website

1. A change merges to `master`.
2. `verify` runs: typecheck, lint and the test suites.
3. If `verify` passes, `deploy-web` builds the commit it tested. Deployments run one at a time. Right before publishing, the workflow checks that the commit is still the head of `master` and skips the deploy if a newer commit has landed.
4. Tabs that are already open notice the new build:
   - when do they check? 15 seconds after the page loads, every 10 minutes while the tab is visible, and when the user comes back to the tab;
   - what does the user see? A small banner reading "A new version is ready", with **Update** (reloads the page) and dismiss;
   - when does it apply by itself? Only if the tab sat in the background for at least 10 minutes and the user comes back to a read-only screen (history, stats, profiles and the like) while nothing is being typed. It never reloads during a game, game setup or any form.

The website and the Android app update independently. For Android, run `npm run update:production` for an over-the-air update, or ship a new build. Games, players, groups and synced game drafts are shared through Supabase.

## One-time setup

### 1. Allow the web address in Supabase sign-in emails

Email confirmation and password reset return to `/auth/callback` on the site that requested the link. In the Supabase dashboard, go to **Authentication → URL Configuration → Redirect URLs** and add both URLs, including their query strings. [Supabase redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls)

- `https://app.moonrakersapp.org/auth/callback?type=email`
- `https://app.moonrakersapp.org/auth/callback?type=recovery`

If people will use those flows on the workers.dev fallback, add the same two paths and query strings for that hostname as well. Keep the existing redirect entries, including the Android app's `moonrakers://` callback, and retain the current **Site URL**.

### 2. Do the first deploy

The first deploy creates the `moonrakers-app` Worker and adds `app.moonrakersapp.org` as a Custom Domain. The Cloudflare account must own the active `moonrakersapp.org` zone. Check for an existing CNAME at `app.moonrakersapp.org` before attaching the hostname. Cloudflare creates the DNS record and issues the certificate when it attaches the domain. [Cloudflare Custom Domains guide](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

Sign in to Wrangler with an account that can create Workers and configure the Custom Domain. Then run the initial deployment from the repo root. [Cloudflare Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/#wrangler)

```bash
npx wrangler login
```

```bash
npm run web:deploy
```

After deployment, open `https://app.moonrakersapp.org` and check `https://app.moonrakersapp.org/version.json` for the deployed commit.

For a new website installation, build with `npm run web:build:website` and run `npx wrangler deploy --config wrangler.website-app.jsonc` once with an account that can attach the two configured paths to the website Worker. Subsequent releases upload the assets as a new Worker version, send all traffic to that version, and check every app route on the live website.

### 3. Let CI deploy verified updates to master

1. In the Cloudflare dashboard, go to **Manage account → Account API tokens** and select **Create Token**. Choose the **Edit Cloudflare Workers** template and scope it to the deployment account and the `moonrakersapp.org` zone. [Cloudflare GitHub Actions setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#api-token)
2. In GitHub, go to **Settings → Secrets and variables → Actions** and add the following repository secrets:
   - `CLOUDFLARE_API_TOKEN`: the token from step 1;
   - `CLOUDFLARE_ACCOUNT_ID`: the account ID from the Cloudflare dashboard.
3. To deploy by hand, open **Actions → deploy-web → Run workflow**. The selected branch deploys to production.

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
- **Touch feedback** uses Expo's browser haptics on supported devices when selecting, saving and finishing a game.
- **Images:** a few large images have smaller copies (`assets/*.web.png`) that only the web build uses, to save mobile data.
