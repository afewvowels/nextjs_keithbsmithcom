"use client";

import { useEffect, useState } from "react";

const KEY = "museum:phone-note";

/**
 * A note for phone visitors, like a cookie banner but with nothing to accept: the museum is a 3D
 * building on a laptop or desktop, and a phone gets the guidebook (the flat list). It slides up
 * a moment after the page loads, only where the phone layout shows (CSS), and once dismissed it
 * stays away, remembered in localStorage (no cookies). Not shown in desktop's List view.
 */
export default function PhoneNote() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "seen") return;
    } catch {
      /* storage blocked: show it, and it can't remember being closed */
    }
    const t = window.setTimeout(() => setShown(true), 1200);
    return () => window.clearTimeout(t);
  }, []);

  if (!shown) return null;
  const close = () => {
    setShown(false);
    try {
      localStorage.setItem(KEY, "seen");
    } catch {
      /* not remembered; it'll show again next visit */
    }
  };
  return (
    <aside className="phone-note" aria-label="About visiting on a phone">
      <p>
        <strong>This museum is a building.</strong> On a laptop or desktop each gallery is a room you can look around,
        with works on the walls you can click and play. On a phone you get the guidebook: every work, as a list.
      </p>
      <button type="button" className="phone-note-ok" onClick={close}>
        Got it
      </button>
    </aside>
  );
}
