"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { EXAM_NOTICE } from "@/lib/exam-notice";

/**
 * The exam-date popup (src/lib/exam-notice.ts). Once per browser session: it
 * comes back when the page is opened again another day, not on every click.
 *
 * Plain inline styles, so it looks the same on the website and in the web app
 * (/app), whose stylesheets are separate.
 */
export default function ExamNotice() {
  const [open, setOpen] = useState(false);
  const key = EXAM_NOTICE ? `exam_notice_${EXAM_NOTICE.id}` : "";

  useEffect(() => {
    if (!EXAM_NOTICE) return;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      /* no sessionStorage — show it anyway */
    }
    const t = setTimeout(() => setOpen(true), 400);
    return () => clearTimeout(t);
  }, [key]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !EXAM_NOTICE) return null;

  const close = () => {
    setOpen(false);
    try {
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={EXAM_NOTICE.title}
      onClick={close}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "rgba(0,0,0,0.72)",
        boxSizing: "border-box",
        whiteSpace: "normal",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 460,
          boxSizing: "border-box",
          background: "#FDFBF7",
          borderRadius: 16,
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
          border: "3px solid #C9A24B",
          fontFamily: "inherit",
        }}
      >
        <div
          style={{
            background: "#7B1E2B",
            color: "#FDFBF7",
            padding: "12px 18px",
            fontSize: 13,
            fontWeight: 800,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            textAlign: "center",
          }}
        >
          {EXAM_NOTICE.label}
        </div>
        <div style={{ padding: "22px 22px 18px", textAlign: "center", color: "#3D0A10" }}>
          <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25 }}>{EXAM_NOTICE.title}</div>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 18, color: "#7B1E2B" }}>
            New date
          </div>
          <div
            style={{
              marginTop: 6,
              padding: "12px 10px",
              background: "#FAF1DC",
              border: "2px solid #C9A24B",
              borderRadius: 12,
              fontSize: 26,
              fontWeight: 900,
              color: "#7B1E2B",
              lineHeight: 1.2,
            }}
          >
            {EXAM_NOTICE.date}
          </div>
          <p style={{ marginTop: 16, fontSize: 16, lineHeight: 1.5, fontWeight: 600 }}>{EXAM_NOTICE.body}</p>
          <button
            onClick={close}
            style={{
              marginTop: 18,
              width: "100%",
              padding: "13px 0",
              background: "#7B1E2B",
              color: "#FDFBF7",
              border: "none",
              borderRadius: 10,
              fontSize: 16,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            OK, got it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
