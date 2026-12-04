# Moonraker's Analytics on the web

The same Expo app that runs on Android can run in a modern browser. Both clients use the same screens, sign-in and Supabase project. Phones are the main target. The site adapts to the notch and keyboard and can be added to the home screen. On a laptop or desktop it shows a centered, phone-width column.

This is separate from the analytics dashboard at www.moonrakersapp.org (`apps/dashboard`), which is its own Next.js app.

## How it's built and hosted

| Piece | Where | What it does |
| --- | --- | --- |
| Browser build | `npm run web:build` (`scripts/build-web.mjs`) | Runs `expo export --platform web` into `dist-web/` as a single-page app (one `index.html`, one hashed JS bundle, hashed assets), then writes `dist-web/version.json` with the bundle path, app version, commit and build time. |
| Page shell | `public/index.html` | Mobile viewport and safe areas, an iOS-only guard against zooming into form fields, dynamic viewport height, no pull-to-refresh, and a splash screen with a retry while the bundle loads. |
| Home-screen install | `public/manifest.webmanifest`, `public/icons/` | Name, colors and icons used by "Add to Home Screen" and "Install app". |
| Hosting | `wrangler.jsonc` (repo root) | An assets-only Cloudflare Worker named `moonrakers-app`. Cloudflare serves the files directly, with no Worker code running per request. Any path without a file (a deep link such as `/player-profile/abc`, or a reload) gets `index.html`, and Expo Router takes over in the browser. |
| Headers | `public/_headers` | Hashed bundles and assets are cached for a year; `index.html` and `version.json` are always fresh. Security headers apply everywhere, and the workers.dev fallback URL is kept out of search results. |
| Deploys | `.github/workflows/verify.yml` | A verified push to the selected app release branch publishes the same commit to Cloudflare and checks the public version. |

After the first deploy, the site will be available at `app.moonrakersapp.org` and at `moonrakers-app.<account-subdomain>.workers.dev`. Find `<account-subdomain>` on **Workers & Pages** in the Cloudflare dashboard.

## How updates reach the website

1. Commit app changes to the production release branch and push them. GitHub's `WEB_PRODUCTION_BRANCH` repository variable selects that branch. It currently points to `claude/exciting-rubin-w6goeq`.
2. `verify` runs typecheck, lint and the test suite. Pull requests run the checks before merge.
3. After a successful release-branch push, `deploy-web` builds the exact commit and uploads a Worker version. Deployments run one at a time. Before activating a version, the workflow checks that the commit is still at the branch tip. After activation it checks the commit in the public `version.json`.
4. Tabs that are already open notice the new build:
   - when do they check? 15 seconds after the page loads, every 10 minutes while the tab is visible, and when the user comes back to the tab;
   - what does the user see? A small banner reading "A new version is ready", with **Update** (reloads the page) and dismiss;
   - when does it apply by itself? Only if the tab sat in the background for at least 10 minutes and the user comes back to a read-only screen (history, stats, profiles and the like) while nothing is being typed. It never reloads during a game, game setup or any form.

The production Android commands use the same source commit as the site. For an over-the-air update, run `npm run update:production`. For a Play Store release, run `npm run release:patch` if a new app version is needed, include the version change in the release commit, then run `npm run release:android` after GitHub deploys it. The production commands check that the checkout is clean and the site is serving its commit before calling EAS. GitHub deploys the website automatically. Android publishing still runs when you invoke an EAS release command. Games, players, groups and synced game drafts are shared through Supabase.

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

### 3. Configure automatic deployment from the app release branch

1. Configure the `web-production` environment under **GitHub → Settings → Environments**. Restrict deployments to the exact production release branch. Set the `CLOUDFLARE_API_TOKEN` environment secret and the `CLOUDFLARE_ACCOUNT_ID` environment variable. The job uses the credential only to upload and activate Worker versions. An Editor token scoped to `moonrakers-app` is sufficient for routine version deploys after attaching the Custom Domain. [Cloudflare Worker permissions](https://developers.cloudflare.com/workers/authorization/workers/) · [GitHub environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
2. Under **GitHub → Settings → Secrets and variables → Actions → Variables**, set `WEB_PRODUCTION_BRANCH` to that branch name. The branch must also be listed under `push.branches` in `verify.yml`. To move production to `master` or another branch, update the trigger list if needed, update the environment's branch rule and repository variable, and push the next release to the selected branch.
3. Follow the release run under **Actions → verify**. If a deployment fails, fix the underlying issue and re-run the job for the current release commit. The public site's `version.json` shows which commit is active.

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
