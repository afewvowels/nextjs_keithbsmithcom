import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

/* TeX Gyre Heros: an open-source Helvetica (GUST Font License), trimmed to Latin
   characters and served from the site itself. Exposed to CSS as --font-heros. */
const heros = localFont({
  src: [
    { path: "./fonts/texgyreheros-regular-latin.woff", weight: "400", style: "normal" },
    { path: "./fonts/texgyreheros-italic-latin.woff", weight: "400", style: "italic" },
    { path: "./fonts/texgyreheros-bold-latin.woff", weight: "700", style: "normal" },
    { path: "./fonts/texgyreheros-bolditalic-latin.woff", weight: "700", style: "italic" },
  ],
  variable: "--font-heros",
  display: "swap",
  fallback: ["Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://keithbsmith.com"),
  title: {
    default: "Keith B. Smith",
    template: "%s · Keith B. Smith",
  },
  description:
    "A small museum of things Keith B. Smith has made: Factorio mods, 3D work, and browser games.",
};

export const viewport: Viewport = {
  themeColor: "#f6f4ef",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={heros.variable}>
      <body>{children}</body>
    </html>
  );
}
