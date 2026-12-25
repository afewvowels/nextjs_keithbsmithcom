import { NextResponse } from "next/server";

/**
 * POST /api/contact: the About page's contact form. Sends the message to Keith on Telegram
 * through his bot. Needs two environment variables (in .env.local, and in Vercel's project
 * settings for the live site); scripts/telegram.mjs finds and checks them:
 *   TELEGRAM_BOT_TOKEN  the bot's token, from @BotFather
 *   TELEGRAM_CHAT_ID    the chat the bot writes to (Keith's own chat with it)
 * Without them it answers "offline" and nothing is sent.
 *
 * From the form's script (Accept: application/json) it answers { ok } or { ok: false, error };
 * from a plain form post (no JavaScript) it sends the visitor back to /about?sent=1 or ?error=...
 * Error codes: empty, long, busy, offline, failed (components/ContactForm.tsx words them).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITS = { name: 100, reply: 200, message: 4000 };
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 5;
const recent = new Map<string, number[]>();

/** At most PER_WINDOW messages per address per 10 minutes (per server instance: a speed bump, not a wall) */
function tooMany(ip: string) {
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= PER_WINDOW) return true;
  times.push(now);
  recent.set(ip, times);
  if (recent.size > 5000) recent.clear();
  return false;
}

export async function POST(req: Request) {
  const json = (req.headers.get("accept") ?? "").includes("application/json");
  const reply = (status: number, error?: string) =>
    json
      ? NextResponse.json(error ? { ok: false, error } : { ok: true }, { status })
      : NextResponse.redirect(new URL(error ? `/about?error=${error}#contact` : "/about?sent=1#contact", req.url), 303);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return reply(400, "empty");
  }
  const field = (k: string) => String(form.get(k) ?? "").trim();

  /* robots: the hidden field filled in, or sent within 3 s of the form appearing.
     They're told it worked, so they don't try again. */
  const shown = Number(field("t"));
  if (field("website") || (shown > 0 && Date.now() - shown < 3000)) return reply(200);

  const name = field("name"), contact = field("reply"), message = field("message");
  if (!message) return reply(400, "empty");
  if (name.length > LIMITS.name || contact.length > LIMITS.reply || message.length > LIMITS.message) return reply(400, "long");

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (tooMany(ip)) return reply(429, "busy");

  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return reply(503, "offline");

  const where = [req.headers.get("x-vercel-ip-city"), req.headers.get("x-vercel-ip-country")]
    .filter(Boolean)
    .map((s) => decodeURIComponent(s!))
    .join(", ");
  const head = ["📬 keithbsmith.com", `From: ${name || "(no name)"}`, `Reply to: ${contact || "(none given)"}`];
  if (where) head.push(`Where: ${where}`);
  const text = `${head.join("\n")}\n\n${message}`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      /* plain text: nothing a visitor types is read as formatting or turned into a link preview */
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error("contact: Telegram said", res.status, await res.text().catch(() => ""));
      return reply(502, "failed");
    }
  } catch (err) {
    console.error("contact: couldn't reach Telegram", err);
    return reply(502, "failed");
  }
  return reply(200);
}
