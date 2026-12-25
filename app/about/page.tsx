import type { Metadata } from "next";
import Link from "next/link";
import ContactForm from "@/components/ContactForm";

export const metadata: Metadata = {
  title: "About & contact",
  description:
    "Keith B. Smith, who made the things in this museum: trained AI agents, Factorio mods, 3D work, browser games and websites. Send him a message.",
};

/**
 * /about: the museum's office. Who made all this, how it's made, and a contact form that
 * forwards messages to Keith on Telegram (app/api/contact/route.ts). On the floor plan as
 * "The office" (components/FloorPlan.tsx).
 */
export default async function About({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  /* without JavaScript the form posts straight to the API, which sends the visitor back here */
  const { sent, error } = await searchParams;
  return (
    <div className="page">
      <header className="site-header about-head">
        <Link href="/" className="wordmark">
          Keith B. Smith
        </Link>
        <Link href="/" className="hbtn">
          Back to the galleries
        </Link>
      </header>
      <main className="about">
        <section className="about-intro" aria-labelledby="about-title">
          <div className="about-text">
            <p className="eyebrow">The office · About the collection</p>
            <h1 id="about-title">Keith B. Smith</h1>
            <p className="about-lede">
              Everything in this museum was made by Keith B. Smith: agents trained at home, Factorio mods, 3D
              work, browser games and websites. Most of it is small on purpose, an idea built in a day or two.
            </p>
            <p>
              These days he builds with AI as the crew and himself as the art director. He picks the idea, makes the
              calls on how it should look and behave, and keeps at it until it feels right, while the models do
              the digging through documentation and forum posts that used to wear his patience thin before a project
              was done. The trained agents learn on a small farm of mini PCs and old towers in his house.
            </p>
            <p>
              He studied studio art and art history at Colgate, where he made video art and took film and media
              courses. He spent two and a half years at Blausen Medical in Houston, lighting and animating 3D medical
              animations in 3ds Max. In New York he did social media work for Discovery Channel at VaynerMedia, and he
              spent a few years designing social media ads. He also studied computer science at Youngstown State. C++
              was his first language, and he still likes the curly brackets.
            </p>
            <p>
              The museum itself is a line drawing you can stand inside: each gallery is a room built in CSS, the works
              on the walls change from day to day, and the ones not on view wait in the archive behind each
              room&rsquo;s back door. Its{" "}
              <a href="https://github.com/afewvowels/nextjs_keithbsmithcom" rel="noopener">
                code is on GitHub
              </a>
              , with{" "}
              <a href="https://github.com/afewvowels" rel="noopener">
                the rest of his projects
              </a>
              .
            </p>
          </div>

          {/* the front desk, with a bell to ring */}
          <svg className="about-desk" viewBox="0 0 420 420" role="img" aria-label="A museum front desk with a service bell on it">
            <defs>
              <radialGradient id="desk-spot" cx="50%" cy="45%" r="50%">
                <stop offset="0%" stopColor="#fffdf5" stopOpacity="1" />
                <stop offset="100%" stopColor="#fffdf5" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="desk-shadow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#3c3428" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#3c3428" stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse cx="210" cy="190" rx="200" ry="170" fill="url(#desk-spot)" />
            <path d="M0 372 H420" className="nf-line" />
            <ellipse cx="215" cy="372" rx="175" ry="14" fill="url(#desk-shadow)" />
            {/* desk top, then the bell standing on it, then the front and side */}
            <path d="M58 212 L96 192 L372 192 L334 212 Z" className="nf-top" />
            <ellipse cx="214" cy="202" rx="20" ry="3.5" fill="url(#desk-shadow)" />
            <path d="M194 201 Q196 176 214 174 Q232 176 234 201 Z" className="desk-bell" />
            <path d="M190 201 H238" className="nf-line" />
            <path d="M214 174 V168" className="nf-line" />
            <circle cx="214" cy="166" r="3" className="desk-bell" />
            {/* a stack of cards beside it */}
            <path d="M262 199 L270 194 L300 194 L292 199 Z" className="nf-top" />
            <path d="M262 199 V202 H292 V199" className="nf-line" />
            <path d="M334 212 L372 192 L372 352 L334 372 Z" className="nf-side" />
            <rect x="58" y="212" width="276" height="160" className="nf-front" />
            {/* its sign */}
            <rect x="136" y="252" width="120" height="44" className="desk-sign" />
            <text x="196" y="270" textAnchor="middle" className="desk-sign-t">
              INFORMATION
            </text>
            <text x="196" y="286" textAnchor="middle" className="desk-sign-s">
              Please ring
            </text>
          </svg>
        </section>

        <section className="about-contact" id="contact" aria-labelledby="contact-title">
          <div className="about-card">
            <p className="eyebrow">The office · Leave a note</p>
            <h2 id="contact-title">Contact</h2>
            <p className="about-note">
              Questions about a work, an idea, a bug you found, or just hello. Your message goes straight to Keith.
              Leave an email or another way to reach you if you&rsquo;d like an answer.
            </p>
            <ContactForm sent={sent === "1"} error={error} />
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <p>Admission free. Open daily.</p>
      </footer>
    </div>
  );
}
