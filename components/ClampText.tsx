"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A label's paragraphs, folded to about five lines with a "Read more" button that opens the rest
 * (the phone and list views; CSS sets the height in .clamp). The button appears only when the
 * text is actually longer than that, measured after layout and again whenever the width changes.
 * The full text is always in the page, for search engines and screen readers.
 */
export default function ClampText({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (!el.classList.contains("open")) setLong(el.scrollHeight > el.clientHeight + 2);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <>
      <div ref={ref} className={`clamp${open ? " open" : ""}${long ? " long" : ""}`}>
        {children}
      </div>
      {long && (
        <button type="button" className="read-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Read less" : "Read more"}
        </button>
      )}
    </>
  );
}
