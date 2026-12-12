import { json } from "@/lib/app/mobile-api";
import { EXAM_NOTICE } from "@/lib/exam-notice";

export const dynamic = "force-dynamic";

/**
 * The popup the app shows when it opens (src/lib/exam-notice.ts). No session
 * needed: it is shown before sign-in too. `notice: null` = no popup.
 */
export async function GET() {
  return json({ ok: true, notice: EXAM_NOTICE });
}
