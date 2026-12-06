"use client";

import { setView, type View } from "@/lib/view";

/**
 * Switches between the 3D room and the list view (lib/view.ts). After switching, focus moves to
 * the new view's start, so keyboard and screen-reader users land somewhere sensible: the list's
 * heading, or this button's twin in the room's header.
 */
export default function ViewToggle({ to }: { to: View }) {
  const list = to === "list";
  return (
    <button
      type="button"
      className={list ? "hbtn view-list" : "hbtn view-room"}
      aria-label={list ? "Switch to list view: every work as text and pictures" : "Switch back to the 3D room view"}
      onClick={() => {
        setView(to);
        requestAnimationFrame(() => {
          const target = document.querySelector<HTMLElement>(list ? ".flat h1" : ".museum .view-list");
          if (!target) return;
          if (list) target.tabIndex = -1;
          target.focus();
        });
      }}
    >
      {list ? "List view" : "Room view"}
    </button>
  );
}
