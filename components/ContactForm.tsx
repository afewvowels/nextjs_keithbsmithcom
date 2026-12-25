"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

/** What the API's error codes mean to a visitor (app/api/contact/route.ts) */
const PROBLEMS: Record<string, string> = {
  empty: "Write a message first.",
  long: "That's a little long. Keep the message under 4,000 characters.",
  busy: "Lots of messages from here just now. Try again in a few minutes.",
  offline: "The contact form isn't connected yet. Please try again later.",
  failed: "It didn't go through. Please try again in a moment.",
};
const MAX = 4000;

/**
 * The contact form. With JavaScript it sends in place and says so; without, it posts to the API,
 * which sends the visitor back to /about?sent=1 (or ?error=...), and the page passes that in.
 * Spam: a hidden "website" field people never fill in, and the time the form was shown, so a
 * reply sent faster than a person could type is quietly dropped.
 */
export default function ContactForm({ sent = false, error }: { sent?: boolean; error?: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">(sent ? "sent" : "idle");
  const [problem, setProblem] = useState(error ? (PROBLEMS[error] ?? PROBLEMS.failed) : "");
  const [length, setLength] = useState(0);
  const shown = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (shown.current) shown.current.value = String(Date.now());
  }, [state]);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (!String(data.get("message") ?? "").trim()) {
      setProblem(PROBLEMS.empty);
      return;
    }
    setState("sending");
    setProblem("");
    try {
      const res = await fetch(form.action, { method: "POST", body: data, headers: { Accept: "application/json" } });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        form.reset();
        setLength(0);
        setState("sent");
      } else {
        setState("idle");
        setProblem(PROBLEMS[body.error ?? ""] ?? PROBLEMS.failed);
      }
    } catch {
      setState("idle");
      setProblem(PROBLEMS.failed);
    }
    status.current?.focus();
  }

  return (
    <form className="contact" action="/api/contact" method="post" onSubmit={send} noValidate>
      <label>
        <span>Your name</span>
        <input name="name" autoComplete="name" maxLength={100} />
      </label>
      <label>
        <span>How to reach you <em>(email or anything, optional)</em></span>
        <input name="reply" autoComplete="email" maxLength={200} />
      </label>
      <label>
        <span>Message</span>
        <textarea
          name="message" rows={7} required maxLength={MAX}
          onChange={(e) => setLength(e.currentTarget.value.length)}
          aria-describedby="contact-count"
        />
      </label>
      {/* for robots only: people never see or fill this in */}
      <label className="contact-trap" aria-hidden="true">
        Leave this empty <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <input ref={shown} type="hidden" name="t" defaultValue="" />
      <div className="contact-foot">
        <button type="submit" className="send-btn" disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : "Send"}
        </button>
        <span id="contact-count" className="contact-count">
          {length > MAX - 400 ? `${MAX - length} characters left` : ""}
        </span>
      </div>
      <p ref={status} tabIndex={-1} className={problem ? "contact-status bad" : "contact-status"} role="status" aria-live="polite">
        {problem || (state === "sent" ? "Sent. Thank you! Keith will see it shortly." : "")}
      </p>
    </form>
  );
}
