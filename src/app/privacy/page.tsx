import Link from 'next/link';

export const metadata = { title: 'Privacy — GATEKEEP.' };

export default function PrivacyPage() {
  return <main className="min-h-screen bg-[#06070a] px-5 py-12 text-neutral-200 sm:px-8">
    <article className="mx-auto max-w-2xl space-y-8">
      <header className="space-y-3"><Link href="/" className="font-mono text-xs uppercase tracking-[0.2em] text-neutral-400 hover:text-white">← GATEKEEP.</Link><h1 className="text-4xl font-semibold tracking-tight text-white">Privacy</h1><p className="text-sm text-neutral-400">Last updated: November 13, 2026</p></header>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-white">Local companion</h2><p>GATEKEEP. is a local-only Spotify companion. It uses your browser to connect to Spotify and display playback information and synced lyrics. We do not operate a remote database for Spotify account data.</p></section>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-white">What stays in your browser</h2><p>Your Spotify connection tokens, optional Spotify client ID, and temporary sign-in artifacts are stored only in browser storage so the app can reconnect while you use it. GATEKEEP. does not send this information to GATEKEEP. servers.</p></section>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-white">No tracking or analytics</h2><p>GATEKEEP. does not use advertising trackers, sell data, or collect analytics about your listening activity.</p></section>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-white">Disconnect</h2><p>Use the Disconnect control in the app to clear Spotify tokens, sign-in artifacts, and Spotify playback state from this browser. You can also revoke GATEKEEP. access from your Spotify account settings.</p></section>
    </article>
  </main>;
}
