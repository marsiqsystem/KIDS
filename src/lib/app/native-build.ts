/**
 * The native app's build numbers — the store app in mobile/, not the
 * Capacitor APK (that one is src/lib/app/app-build.ts).
 *
 * `android.versionCode` and `ios.buildNumber` in mobile/app.json are the build
 * a phone carries; the phone asks GET /api/m/v1/version and compares.
 *
 *   NATIVE_LATEST  the newest build in the stores. Below it: a quiet card
 *                  saying an update is there, which the child may dismiss.
 *   NATIVE_MINIMUM the oldest build that still works against this server.
 *                  Below it: the app stops at one screen with the store button,
 *                  because a screen that half-works against a changed API is
 *                  worse than a clear "update first".
 *
 * Umar's ruling, 19 Dec 2026: every new build is compulsory. MINIMUM follows
 * LATEST, so raising LATEST stops every older phone at the update screen.
 * Raise it only once the build is live on Play at 100% rollout — a phone
 * that Play does not yet offer the build to would be locked out.
 */
export const NATIVE_LATEST = 16;
export const NATIVE_MINIMUM = NATIVE_LATEST;

/** One line on what the newest build changes, shown on the update card. */
export const NATIVE_NOTES = "A new KIDS EDU UDAAN is on Google Play. It fixes the microphone in live classes. Update — you stay signed in.";

export const STORE = {
  android: "https://play.google.com/store/apps/details?id=org.kidskolkata.set",
  // Not known until the app is listed: Apple issues the id at submission. Until
  // then an iPhone is sent to the website's install page.
  ios: "https://www.kidskolkata.org/app/install",
};
