#!/usr/bin/env node
/**
 * Connects the About page's contact form to Keith's Telegram (app/api/contact/route.ts).
 *
 * 1. In Telegram, message @BotFather, send /newbot, pick a name and a username ending in "bot".
 *    It replies with a token like 123456789:AAH...  Keep it secret.
 * 2. Open your new bot in Telegram, press Start, and send it any message (so it knows your chat).
 * 3. From the repo, in PowerShell:
 *      node scripts/telegram.mjs <token>
 *    It checks the token, finds your chat, and saves both to .env.local (which git ignores).
 * 4. Send yourself a test:
 *      node scripts/telegram.mjs test
 * 5. For the live site, add the same two settings in Vercel: the project, then Settings, then
 *    Environment Variables, TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (Production), then redeploy.
 *    Or, with the Vercel CLI:  vercel env add TELEGRAM_BOT_TOKEN production  (and the same for the chat id)
 *
 * Needs Node 18 or newer (for fetch). Reads and writes the repo's .env.local, wherever it's run from.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ENV = join(dirname(fileURLToPath(import.meta.url)), "..", ".env.local");
const [, , first, second] = process.argv;

function readEnv() {
  if (!existsSync(ENV)) return {};
  return Object.fromEntries(
    readFileSync(ENV, "utf8")
      .split(/\r?\n/)
      .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
}

/** Sets KEY=value lines in .env.local, keeping everything else in it */
function writeEnv(values) {
  const lines = existsSync(ENV) ? readFileSync(ENV, "utf8").split(/\r?\n/) : [];
  for (const [key, value] of Object.entries(values)) {
    const i = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (i >= 0) lines[i] = `${key}=${value}`;
    else lines.splice(lines.length && lines[lines.length - 1] === "" ? lines.length - 1 : lines.length, 0, `${key}=${value}`);
  }
  writeFileSync(ENV, lines.join("\n").replace(/\n*$/, "\n"));
}

async function api(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`${method}: ${data.description ?? res.status}`);
  return data.result;
}

const fail = (msg) => {
  console.error(`\n${msg}\n`);
  process.exit(1);
};

const env = { ...readEnv(), ...process.env };

if (first === "test") {
  const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHAT_ID;
  if (!token) fail(`No TELEGRAM_BOT_TOKEN in ${ENV} yet. Run: node scripts/telegram.mjs <token>`);
  if (!chat)
    fail(`The token is saved, but there's no TELEGRAM_CHAT_ID in ${ENV} yet. Open your bot in Telegram, press Start,
send it any message, then run:  node scripts/telegram.mjs`);
  await api(token, "sendMessage", {
    chat_id: chat,
    text: "📬 keithbsmith.com\nFrom: the setup script\n\nThe contact form is connected. Messages from the About page will arrive here.",
  }).catch((e) => fail(`Couldn't send: ${e.message}`));
  console.log("\nSent. Check Telegram.\n");
  process.exit(0);
}

const token = first || env.TELEGRAM_BOT_TOKEN;
if (!token) fail("Usage: node scripts/telegram.mjs <bot token from @BotFather>   (or: node scripts/telegram.mjs test)");
if (!/^\d+:[\w-]{30,}$/.test(token)) fail("That doesn't look like a bot token. It should look like 123456789:AAH... from @BotFather.");

const me = await api(token, "getMe").catch((e) => fail(`Telegram didn't accept that token (${e.message}).`));
console.log(`\nBot: @${me.username} (${me.first_name})`);
/* keep the token now, so a run that finds no chat yet doesn't have to be given it again */
writeEnv({ TELEGRAM_BOT_TOKEN: token });
console.log(`Token saved to ${ENV}`);

let chat = second;
if (!chat) {
  const updates = await api(token, "getUpdates", { limit: 100 }).catch((e) => fail(e.message));
  const chats = new Map();
  for (const u of updates) {
    const c = (u.message ?? u.edited_message ?? u.my_chat_member)?.chat;
    if (c) chats.set(c.id, c);
  }
  const people = [...chats.values()].filter((c) => c.type === "private");
  if (!people.length)
    fail(`No messages to @${me.username} yet. Open https://t.me/${me.username} in Telegram, press Start, send it anything,
then run this again (the token is saved, so just:  node scripts/telegram.mjs).`);
  if (people.length > 1) {
    console.log("\nMore than one person has messaged the bot. Pick yours and run:");
    for (const c of people) console.log(`  node scripts/telegram.mjs ${token.slice(0, 6)}... ${c.id}   (${[c.first_name, c.last_name].filter(Boolean).join(" ")}${c.username ? " @" + c.username : ""})`);
    console.log(`(with your full token in place of ${token.slice(0, 6)}...)\n`);
    process.exit(1);
  }
  chat = String(people[0].id);
  const p = people[0];
  console.log(`Your chat: ${chat} (${[p.first_name, p.last_name].filter(Boolean).join(" ")}${p.username ? " @" + p.username : ""})`);
}

writeEnv({ TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat });
console.log(`
Chat saved to ${ENV} too. Next:
  node scripts/telegram.mjs test        sends you a test message
Then add the same two settings in Vercel (project → Settings → Environment Variables), and redeploy:
  TELEGRAM_BOT_TOKEN = (your token)
  TELEGRAM_CHAT_ID   = ${chat}
`);
