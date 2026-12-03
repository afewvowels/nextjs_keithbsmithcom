import Link from "next/link";

/**
 * 404: an empty gallery plinth with the error itself standing on top as the
 * sculpture, and a wall label beside it.
 */
export default function NotFound() {
  return (
    <div className="page">
      <header className="site-header">
        <Link href="/" className="wordmark">
          Keith B. Smith
        </Link>
      </header>
      <main>
    <section className="nf" aria-labelledby="nf-title">
      <svg
        className="nf-plinth"
        viewBox="0 0 420 560"
        role="img"
        aria-label="A gallery plinth with the number 404 standing on top like a sculpture"
      >
        <defs>
          <radialGradient id="nf-spot" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stopColor="#fffdf5" stopOpacity="1" />
            <stop offset="100%" stopColor="#fffdf5" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nf-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3c3428" stopOpacity="0.16" />
            <stop offset="60%" stopColor="#3c3428" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#3c3428" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* light from the track above */}
        <ellipse cx="210" cy="200" rx="190" ry="170" fill="url(#nf-spot)" />

        {/* floor line and contact shadow */}
        <path d="M0 512 H420" className="nf-line" />
        <ellipse cx="220" cy="512" rx="125" ry="14" fill="url(#nf-shadow)" />

        {/* plinth top first, so the sculpture can stand on it */}
        <path d="M120 280 L152 262 L310 262 L278 280 Z" className="nf-top" />
        <ellipse cx="215" cy="272" rx="78" ry="5" fill="url(#nf-shadow)" />

        {/* the sculpture: the error itself */}
        <text x="215" y="271" textAnchor="middle" className="nf-code">
          404
        </text>

        {/* plinth side and front */}
        <path d="M278 280 L310 262 L310 494 L278 512 Z" className="nf-side" />
        <rect x="120" y="280" width="158" height="232" className="nf-front" />
      </svg>

      <div className="nf-label">
        <p className="eyebrow">Gallery ?? · Room not found</p>
        <h1 id="nf-title">Page not found</h1>
        <p className="nf-meta">
          Untitled (Missing Room), 2026
          <br />
          Mixed media: a link that leads nowhere
        </p>
        <p>
          The room you were looking for isn&rsquo;t on the floor plan. It may have been moved,
          renamed, or never installed.
        </p>
        <p className="nf-back">
          <Link href="/">Return to the lobby →</Link>
        </p>
      </div>
    </section>
      </main>
      <footer className="site-footer">
        <p>Admission free. Open daily.</p>
      </footer>
    </div>
  );
}
