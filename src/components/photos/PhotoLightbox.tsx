"use client";

import { useCallback, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export type LightboxSlide = { id: string; title: string; subtitle?: string };

/**
 * Full-screen photo viewer. Shows the full-resolution original (the `/raw`
 * endpoint kept alongside thumbnails) for the selected gallery photo, with
 * keyboard + button navigation. Rendered in a portal so the fixed overlay isn't
 * trapped by any ancestor stacking context.
 */
export function PhotoLightbox({
  slides,
  index,
  onClose,
  onIndexChange
}: {
  slides: LightboxSlide[];
  index: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}): React.ReactElement | null {
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const slide = slides[index];

  const go = useCallback(
    (delta: number) => onIndexChange((index + delta + slides.length) % slides.length),
    [index, slides.length, onIndexChange]
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
    };
    document.addEventListener("keydown", onKey);
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, go]);

  if (!slide || typeof document === "undefined") return null;

  const round: React.CSSProperties = {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: "50%",
    border: "none",
    background: "rgba(255,255,255,0.14)",
    color: "#fff",
    fontSize: 24,
    lineHeight: 1,
    cursor: "pointer"
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={slide.title}
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(8,11,20,0.93)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}
    >
      <button ref={closeButton} type="button" aria-label="Close" onClick={onClose} style={{ ...round, top: 16, right: 16, width: 40, height: 40, fontSize: 22 }}>
        ×
      </button>

      {slides.length > 1 && (
        <button type="button" aria-label="Previous photo" onClick={(event) => { event.stopPropagation(); go(-1); }} style={{ ...round, left: 12, top: "50%", transform: "translateY(-50%)" }}>
          ‹
        </button>
      )}

      <figure onClick={(event) => event.stopPropagation()} style={{ margin: 0, maxWidth: "min(1100px, 92vw)", maxHeight: "88vh", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private, auth'd full-res bytes; not a candidate for next/image */}
        <img
          key={slide.id}
          src={`/api/photos/${slide.id}/raw`}
          alt={slide.title}
          style={{ maxWidth: "100%", maxHeight: "80vh", objectFit: "contain", borderRadius: 10, boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}
        />
        <figcaption style={{ color: "#fff", textAlign: "center" }}>
          <span style={{ fontWeight: 600 }}>{slide.title}</span>
          {slide.subtitle && <span style={{ opacity: 0.8, marginLeft: 8, fontSize: 13 }}>{slide.subtitle}</span>}
          <span style={{ display: "block", opacity: 0.6, fontSize: 12, marginTop: 2 }}>{index + 1} / {slides.length}</span>
        </figcaption>
      </figure>

      {slides.length > 1 && (
        <button type="button" aria-label="Next photo" onClick={(event) => { event.stopPropagation(); go(1); }} style={{ ...round, right: 12, top: "50%", transform: "translateY(-50%)" }}>
          ›
        </button>
      )}
    </div>,
    document.body
  );
}
