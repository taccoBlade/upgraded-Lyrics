import Link from 'next/link';

export const metadata = { title: 'Privacy Policy — GATEKEEP.' };

export default function PrivacyPage() {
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
            Privacy Policy
          </h1>
          <p className="text-xs font-mono text-neutral-400">Last updated: November 25, 2026</p>
        </header>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            1. Client-First Music Companion
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            GATEKEEP. is a browser-based music visualizer supporting both the inbuilt Hi-Fi catalog
            (Monochrome) and optional Spotify Connect integration. We do not operate a remote user
            database or store your Spotify credentials, playlists, or listening history on our servers.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            2. What Stays in Your Browser
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            Your entered display name, optional Spotify Client ID, OAuth tokens, lyric sync offset,
            and playback preferences are stored locally in your browser&apos;s storage so the app
            remembers your setup between visits. You can clear this data at any time via browser
            settings or by disconnecting Spotify.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            3. Display Name &amp; Session Notifications
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            When you enter a display name on the welcome screen or connect Spotify, GATEKEEP. sends a
            lightweight live session notice (your chosen name, selected mode, active theme, device
            type, and approximate city/region) to the site operator&apos;s private Telegram notification
            channel so the creator knows who is visiting. No passwords, emails, or audio files are
            ever transmitted or logged.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            4. Third-Party Streams &amp; Lyrics
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            Audio streams and metadata are fetched directly from their respective providers (Spotify
            or Monochrome), and synchronized lyrics are queried on-the-fly from public lyric APIs
            (LRCLIB, Kugou, Netease). Each third-party service is subject to its own privacy policy.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-white uppercase tracking-wider font-mono">
            5. Disconnect &amp; Revoke Access
          </h2>
          <p className="text-sm text-neutral-300 leading-relaxed">
            Use the Disconnect control in GATEKEEP. to immediately wipe Spotify tokens and playback
            state from this browser. You can also revoke app access anytime from your Spotify
            account&apos;s connected apps page.
          </p>
        </section>

        <footer className="pt-6 border-t border-white/10 flex items-center justify-between text-xs font-mono text-neutral-500">
          <Link href="/terms" className="hover:text-neutral-300 transition-colors">
            Terms of Service
          </Link>
          <span>GATEKEEP. // EST. 2026</span>
        </footer>
      </article>
    </main>
  );
}
