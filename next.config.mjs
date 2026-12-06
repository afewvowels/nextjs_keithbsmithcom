/* The day the site is built, in New York: rotating galleries (lib/museum.ts, `rotate`) hang by it.
   Fixed at build time so the server's HTML and the browser agree. Set MUSEUM_DAY=YYYY-MM-DD to build
   another day (npm test pins it; see scripts/test.mjs). A daily rebuild moves it on
   (.github/workflows/daily-rotation.yml). */
const day =
  process.env.MUSEUM_DAY ||
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { MUSEUM_DAY: day },
};

export default nextConfig;
