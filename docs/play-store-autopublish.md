# Play Store autopublish (Google service account key)

`npm run release:android` already ends in
`eas build … --auto-submit-with-profile alpha --non-interactive`, so the
only missing piece for hands-off publishing is a **Google Play service account
JSON key**.

> **Why alpha, not production (Dec 2026).** The app has no Production access on
> Google Play yet: personal developer accounts need 12 testers opted in to a
> closed test for 14 unbroken days before Google unlocks it. Until then every
> production submission fails with "Precondition check failed", so releases go
> to the Closed testing (alpha) track. Once Production access is granted, switch
> the script back to `--auto-submit-with-profile production`. The key is also
> stored on EAS (Credentials → Android → com.fochizzy.moonrakers), so
> submissions work without the local `credentials/` file. It has to be created inside your own Google account — nobody else
can mint it for you — but it is a five-minute, one-time job.

Facts you need while clicking through:

| Thing | Value |
| --- | --- |
| Play app | Moonraker's Analytics |
| Android package | `com.fochizzy.moonrakers` |
| Play developer account | Fochizzy — ID `<PLAY_DEVELOPER_ID>` (Play Console → Settings → Developer account) |
| EAS account / project | `fochizzy` / `moonrakers-app` |
| gcloud (Windows default) | `%LOCALAPPDATA%\Google\Cloud SDK\google-cloud-sdk\bin` |

## 1. Find the API access page

Google keeps moving this one. As of Aug 2026 the old
`/console/u/0/developers/<devId>/api-access` URL redirects to the app list, and
it is not under **Settings** or the top of **Developer account** — look for
**Settings → Developer account → API access**, or reach the service account
list through **Users and permissions**.

Linking a Google Cloud project is no longer required just to use the Play
Developer API. What matters is step 3: the service account has to appear under
**Users and permissions** with release rights on the app.

## 2. Create the service account and its key

Google Cloud Console → **IAM & Admin → Service Accounts → Create service
account**:

- Name: `eas-submit` (anything works)
- Skip the "Grant this service account access to project" step — no Cloud IAM
  roles are needed. Play permissions are granted separately in step 3.
- Create, then open the account → **Keys → Add key → Create new key → JSON**.

The browser downloads a file like `moonrakers-abc123.json`. **That download is
the JSON.** Keep it — Google will not show the private key again.

Or do the same thing from the terminal with the Cloud SDK, which is scriptable
and writes the key straight to the gitignored path:

```bash
gcloud auth login
```

```bash
gcloud config set project PROJECT_ID && gcloud services enable androidpublisher.googleapis.com && gcloud iam service-accounts create eas-submit --display-name "EAS Play submissions"
```

```bash
gcloud iam service-accounts keys create credentials/play-service-account.json --iam-account eas-submit@PROJECT_ID.iam.gserviceaccount.com
```

### What exists today (set up 2026-08-16 — this is all done)

- Cloud project `<CLOUD_PROJECT_ID>` (number `<CLOUD_PROJECT_NUMBER>`), `androidpublisher.googleapis.com` enabled
- Service account **`eas-submit@<CLOUD_PROJECT_ID>.iam.gserviceaccount.com`**
- Key written to `%USERPROFILE%\.secrets\moonrakers-play-service-account.json`
  (canonical copy, outside every git repo)
- Same key uploaded to EAS (Credentials → Android → com.fochizzy.moonrakers →
  Google Service Account Key for Play Store Submissions, Dec 2026). The submit
  profiles in `eas.json` carry no `serviceAccountKeyPath`, so every
  `eas submit` uses the EAS-stored key from any machine. `scripts/play/play.mjs`
  still reads a local copy at `credentials/play-service-account.json`
- Invited under Play **Users and permissions**, scoped to Moonraker's Analytics
  only, with view app information + all three release permissions (production,
  testing tracks, manage tester lists)
- Verified end to end: the service account opened a Play edit and discarded it,
  which proves auth without publishing anything. Repeat that check any time
  with `edits.insert` followed by `edits.delete`.

To rotate or add a key later:

```bash
gcloud iam service-accounts keys create credentials/play-service-account.json --iam-account eas-submit@<CLOUD_PROJECT_ID>.iam.gserviceaccount.com --project <CLOUD_PROJECT_ID>
```

## 3. Grant it Play permissions

Play Console → **Users and permissions → Invite new users**. Paste the service
account's email (`eas-submit@<project>.iam.gserviceaccount.com`), restrict it to
Moonraker's Analytics, and give it at minimum:

- View app information and download bulk reports
- Manage testing track releases
- Manage testing tracks and edit tester lists
- Manage production releases *(only if you ever want `track: "production"`)*

Invite, then wait a minute or two — permissions take a moment to propagate.

## 4. Hand the key to EAS

Preferred, because the key then lives on Expo's servers and never sits in the
repo or in a machine backup:

```bash
eas credentials --platform android
```

Pick the `production` build profile → **Google Service Account** → *Manage your
Google Service Account Key for Play Store Submissions* → **Set up a new key** →
give it the path to the downloaded JSON. After that, `eas submit` authenticates
non-interactively from any machine, including CI.

Alternative, if you would rather keep the key on disk: drop it somewhere outside
the repo (or at `credentials/play-service-account.json`, which `.gitignore`
already covers) and add the path to the submit profile in `eas.json`:

```json
"submit": {
  "production": {
    "android": {
      "track": "internal",
      "serviceAccountKeyPath": "./credentials/play-service-account.json"
    }
  }
}
```

## 5. Ship

```bash
npm run release:android
```

Bumps the patch version, builds the AAB on EAS, and submits it to the
**production** track with no prompts. Production submissions go through full
Play review and, once approved, make the app publicly available — the app sat on
Closed testing until this was set. Change `track` in `eas.json` to `internal`,
`alpha` (closed), or `beta` (open) to aim a release at testers instead.

**Production access comes first.** This is a personal developer account, so the
production track refuses every release with "Precondition check failed" until
Play grants production access. That needs a closed test with at least 12
opted-in testers, run for at least 14 days, and then an application under
Dashboard → "Apply for production". The developer answers questions about the
test in that application, so only the account owner can send it. Until then,
submit with `eas submit --profile internal` and promote the build to the closed
test (below).

## 6. Move a build between tracks, or set its release notes

Play accepts each versionCode only once, so a build that is already uploaded
reaches another track by promotion, not by another upload. `eas submit` cannot
do that, and it sends no release notes. `scripts/play/play.mjs` does both
through the same service account key:

```bash
node scripts/play/play.mjs tracks --notes                        # what is on each track
node scripts/play/play.mjs promote alpha 50 "1.0.7"              # dry run
node scripts/play/play.mjs promote production 50 "1.0.7" --commit
node scripts/play/play.mjs promote production 50 "1.0.7" --fraction 0.2 --commit   # staged rollout
node scripts/play/play.mjs notes 50 notes.txt internal alpha --commit
```

Without `--commit`, a run only shows what would change. `promote` copies the
release notes from another track that already holds the build. Release notes
are at most 500 characters.

## Notes

- The Play Developer API cannot create the *first* release for a package. That
  one had to be uploaded by hand — already done for
  `com.fochizzy.moonrakers`, so every later release can go through the API.
- Treat the JSON as a live credential: it can publish to your store listing.
  Don't paste it into chat, a PR, or a shared drive. If it leaks, delete the key
  in Cloud Console → Service Accounts → Keys and create a new one.
- Revoking is symmetric: remove the service account user in Play Console to cut
  off publishing without touching the Cloud project.
