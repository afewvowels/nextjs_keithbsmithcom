#!/usr/bin/env node
/**
 * Gives every playable work's page a meta description and an <h1>, from its entry in lib/museum.ts,
 * so search engines (Bing's site scan, Google) have them: those pages are crawled through the
 * ▶ Play links. Patches public/games/<id>/index.html and, where a game is built from a template,
 * games-src/<id>/src/template.html, so a rebuild keeps them.
 *
 *   node scripts/game-pages.mjs           add or update them (safe to run again any time)
 *   node scripts/game-pages.mjs --check   only report; exits 1 if a page is missing either
 *
 * The description is the start of the work's label (about 155 characters, whole sentences where
 * they fit). The <h1> is the work's title, kept off screen (visible to search engines and screen
 * readers, not drawn over the game); a page with its own <h1> keeps it. Needs Node 22.18 or newer,
 * which reads lib/museum.ts directly.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WORKS } from "../lib/museum.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Whole sentences up to about 155 characters, or the first sentence cut at a word with an ellipsis */
function describe(text) {
  const t = text.replace(/\s+/g, " ").trim();
  const sentences = t.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [t];
  let out = "";
  for (const s of sentences) {
    if ((out + s).trim().length > 158) break;
    out += s;
  }
  out = out.trim();
  if (!out) out = t.length > 155 ? t.slice(0, t.lastIndexOf(" ", 152)).replace(/[,;:]$/, "") + "…" : t;
  return out;
}

const H1_STYLE = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";

let changed = 0, missing = 0;
const seen = new Set();
for (const w of Object.values(WORKS)) {
  const m = w.play?.src.match(/^\/games\/([^/?#]+)\//);
  if (!m || seen.has(m[1])) continue;
  seen.add(m[1]);
  const id = m[1];
  const description = describe(w.label?.[0] ?? w.tag ?? w.title);
  const files = [join(ROOT, "public/games", id, "index.html"), join(ROOT, "games-src", id, "src/template.html")].filter(existsSync);
  for (const file of files) {
    const before = readFileSync(file, "utf8");
    const eol = before.includes("\r\n") ? "\r\n" : "\n";
    let html = before;
    const meta = `<meta name="description" content="${esc(description)}">`;
    if (/<meta[^>]*name=["']description["'][^>]*>/i.test(html)) html = html.replace(/<meta[^>]*name=["']description["'][^>]*>/i, meta);
    else html = html.replace(/<\/title>/i, `</title>${eol}${meta}`);
    if (/<h1[\s>][^]*?<\/h1>/i.test(html)) {
      /* keep the page's own heading; refresh ours if it's the one we added */
      html = html.replace(/<h1 data-museum[^>]*>[^<]*<\/h1>/i, `<h1 data-museum style="${H1_STYLE}">${esc(w.title)}</h1>`);
    } else html = html.replace(/<body([^>]*)>/i, `<body$1>${eol}<h1 data-museum style="${H1_STYLE}">${esc(w.title)}</h1>`);
    const ok = /<meta[^>]*name=["']description["']/i.test(html) && /<h1[\s>]/i.test(html);
    const rel = file.slice(ROOT.length + 1).replace(/\\/g, "/");
    if (check) {
      const had = /<meta[^>]*name=["']description["']/i.test(before) && /<h1[\s>]/i.test(before);
      if (!had) {
        missing++;
        console.log(`missing: ${rel}`);
      }
      continue;
    }
    if (!ok) {
      missing++;
      console.log(`couldn't patch (no <title> or <body>?): ${rel}`);
    }
    if (html !== before) {
      writeFileSync(file, html);
      changed++;
      console.log(`updated: ${rel}`);
    }
  }
}
if (check) {
  console.log(missing ? `${missing} page(s) need: node scripts/game-pages.mjs` : `all ${seen.size} game pages have a description and an h1`);
  process.exit(missing ? 1 : 0);
}
console.log(`${changed} file(s) updated, ${seen.size} games${missing ? `, ${missing} couldn't be patched` : ""}`);
process.exit(missing ? 1 : 0);
