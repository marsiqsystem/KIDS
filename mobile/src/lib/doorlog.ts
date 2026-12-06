import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import { getRandomBytes } from "expo-crypto";
import { API_URL } from "@/lib/api";
import { deviceId } from "@/lib/session";

/**
 * Where students get stuck on the way in (6 Dec 2026).
 *
 * `step("claim.check", "unknown")` notes one step on a door screen. Codes
 * only - never anything the child typed; the server refuses anything that is
 * not a short code (/api/m/v1/door/step). Fire and forget: no await at the
 * call site, no error ever reaches the screen, and a phone with no signal
 * simply loses the row.
 */

/** New each time the app starts: one try at getting in. */
const ATTEMPT = Array.from(getRandomBytes(8), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16);

const APP = (() => {
  const v = `${Constants.expoConfig?.version ?? "?"}(${Application.nativeBuildVersion ?? "?"})`;
  const u = Updates.updateId && !Updates.isEmbeddedLaunch ? ` u${Updates.updateId.slice(0, 6)}` : "";
  return `${v}${u}`.slice(0, 40);
})();

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9_.:-]/g, "_").slice(0, 48);

export function step(name: string, detail?: string | null): void {
  void (async () => {
    try {
      await fetch(`${API_URL}/api/m/v1/door/step`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          device: await deviceId(),
          attempt: ATTEMPT,
          step: clean(name),
          detail: detail ? clean(detail) : null,
          app: APP,
        }),
      });
    } catch {
      // Lost. A log must never be the thing that breaks the way in.
    }
  })();
}
