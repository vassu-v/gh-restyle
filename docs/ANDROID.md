# Android APK

GitHub Actions builds an installable APK of the app (`.github/workflows/android.yml`). No Expo account needed.

| When | Where the APK goes |
|---|---|
| Any push to a branch that changes the app (or its packages / this workflow) | the run's **Artifacts** (a test APK; kept 30 days) |
| Push to `main` that changes the same | the run's Artifacts (the main APK) |
| A release is published | attached to that release |
| **Actions → Android APK → Run workflow** | the run's Artifacts |

## Which APK

Each build makes one APK per phone type, with native code compressed, so downloads stay small:
- `gitling-<version>-<commit>.apk`: almost every Android phone (64-bit ARM). Use this one.
- `gitling-<version>-<commit>-older-phones.apk`: older 32-bit phones, if the first won't install.

- `gitling-<version>-<commit>-x86_64.apk`: emulators and x86 Chromebooks (it's the one the emulator test runs).

## Install a test APK

1. Open the repo's **Actions** tab → **Android APK** → the run for your branch.
2. Download the APK under **Artifacts** (it's zipped), unzip it on your phone and open it.
3. Allow installing from that app when Android asks.

## Make a release with an APK

1. On GitHub: **Releases → Draft a new release**, pick or create a tag (e.g. `v0.4.0`), publish.
2. In about 15–25 minutes the APK appears under the release's **Assets**.

## Signing (do this once, before the first real release)

Without signing secrets the APK is signed with a test key: it installs fine, but a later APK signed with a
real key can't update over it (you'd uninstall first). **Uninstalling deletes everything the app keeps on
the phone, including authenticator accounts**: save an encrypted backup (Authenticator → encrypted backup) and
keep GitHub's recovery codes before you uninstall. To sign with your own key:

1. On your computer:
   `keytool -genkeypair -v -keystore gitling.keystore -alias gitling -keyalg RSA -keysize 2048 -validity 10000`
2. Keep `gitling.keystore` and its passwords safe (a password manager). Losing it means users must reinstall.
3. In the repo: **Settings → Secrets and variables → Actions → New repository secret**, add:
   - `ANDROID_KEYSTORE_BASE64`: the file as base64 (Linux `base64 -w0 gitling.keystore`; macOS
     `base64 -i gitling.keystore | tr -d '\n'`; on Windows
     `[Convert]::ToBase64String([IO.File]::ReadAllBytes("gitling.keystore"))`)
   - `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`gitling`), `ANDROID_KEY_PASSWORD`

Releases fail on purpose without the signing secrets, so a release never ships with the test key. Only tags
made after this workflow is on `main` get an APK. Each build's version code is the run number, and a release
`v1.2.3` gets version name `1.2.3`.

Sign-in: the APK gets the same GitHub sign-in settings as the web app. One-tap sign-in returns to
`gitling://auth/callback`, which the Worker allows once it's deployed with the current `wrangler.toml`; until
then, sign in by pasting a token.

The native app is early: the web app (PWA) is the tested one. See `docs/STATUS.md`.
