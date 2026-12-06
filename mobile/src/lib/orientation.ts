/**
 * The app is upright everywhere except a live class, where a student may turn
 * the phone sideways to see the board bigger (asked for 6 Dec 2026).
 *
 * app.json says "default" (any way up) from build 15; this file locks every
 * screen back to upright at start and lets the class screen alone turn.
 *
 * ⚠️ Builds 14 and older do not contain the native half of
 * expo-screen-orientation, yet they take the same over-the-air updates
 * (runtimeVersion follows the app version, 2.0.0). Importing the module
 * there throws at load. So it is required inside a try, and every call is a
 * no-op where it is missing: those phones stay upright, as their own
 * app.json already says.
 */

type SO = typeof import("expo-screen-orientation");

let so: SO | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  so = require("expo-screen-orientation") as SO;
} catch {
  so = null;
}

/** Upright. Called once at start, and again when a class screen closes. */
export function lockUpright(): void {
  so?.lockAsync(so.OrientationLock.PORTRAIT_UP).catch(() => {});
}

/** Any way up, following the phone. The live class only. */
export function allowRotation(): void {
  so?.unlockAsync().catch(() => {});
}
