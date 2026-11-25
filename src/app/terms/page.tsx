import Link from 'next/link';

export const metadata = { title: 'Terms of Service — GATEKEEP.' };

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#06070a] px-5 py-12 text-neutral-200 sm:px-8 selection:bg-emerald-500/30">
      <article className="mx-auto max-w-2xl space-y-8 font-sans">
        <header className="space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-[0.2em] text-neutral-400 hover:text-white transition-colors"
          >
            ← Back to Visualizer
          </Link>
          <h1 className="text-4xl font-bold tracking-tight text-white font-mono">
            User Agreement &amp; Terms
          </h1>
          <p className="text-xs font-mono text-neutral-400">Effective Date: November 25, 2026</p>
        </header>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            1. Acceptance of Terms
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            By accessing GATEKEEP. or connecting your Spotify account, you agree to be bound by these
            Terms of Service. If you do not agree to these terms, please do not use the visualizer.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            2. Permitted Use &amp; Companion Nature
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            GATEKEEP. is an independent, client-side music companion designed exclusively for personal,
            non-commercial synchronized lyrics visualization and aesthetic audio appreciation. You may
            not use GATEKEEP. to rip, record, redistribute, or reverse-engineer streaming audio feeds.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            3. Third-Party Integrations (Spotify, Monochrome &amp; Lyrics)
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            GATEKEEP. connects to third-party APIs including Spotify, Monochrome Hi-Fi catalog
            streams, and public lyric providers (LRCLIB, Kugou, Netease). Access to Spotify is
            governed by Spotify&apos;s Terms of Use and requires your own active Spotify account and
            Client ID. GATEKEEP. is not affiliated with, endorsed by, or sponsored by Spotify AB,
            Monochrome, or any record label.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            4. Intellectual Property &amp; Lyric Copyright
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            All track titles, artist names, album art, sound recordings, and musical compositions
            remain the exclusive intellectual property of their respective songwriters, publishers, and
            copyright holders. Lyrics are retrieved dynamically on-the-fly and are never permanently
            stored or sold by GATEKEEP.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            5. Disclaimers &amp; Limitation of Liability
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            GATEKEEP. is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of any
            kind. In no event shall GATEKEEP. or its contributors be liable for any indirect, incidental,
            or consequential damages arising from the use of this service.
          </p>
        </section>

        <footer className="pt-6 border-t border-white/10 flex items-center justify-between text-xs font-mono text-neutral-500">
          <Link href="/privacy" className="hover:text-neutral-300 transition-colors">
            Privacy Policy
          </Link>
          <span>GATEKEEP. // EST. 2026</span>
        </footer>
      </article>
    </main>
  );
}
