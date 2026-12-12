/**
 * The notice that pops up on the website and in the app (12 Dec 2026: the
 * Phase 2 exam moved from 13 December to 3 January).
 *
 * One text, read by both: the website's popup (src/components/ExamNotice.tsx)
 * and the app's, which fetches it from /api/m/v1/notice. So a change of words
 * here reaches every phone without an app update.
 *
 * `id` decides "already seen" on the website; change it when the notice changes.
 * Set EXAM_NOTICE to null to take the popup down everywhere.
 */
export type ExamNotice = {
  id: string;
  label: string;
  title: string;
  date: string;
  body: string;
};

export const EXAM_NOTICE: ExamNotice | null = {
  id: "set-phase2-3-jan-2027",
  label: "Important notice",
  title: "SET 2026 Phase 2 exam rescheduled",
  date: "Sunday, 3 January 2027",
  body: "The Phase 2 exam will not be held on 13 December 2026. It will now be held on Sunday, 3 January 2027.",
};
