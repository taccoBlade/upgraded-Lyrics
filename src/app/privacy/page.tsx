import Link from 'next/link';
export const metadata = { title: 'Privacy — GATEKEEP.' };
export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#080808] px-6 py-14 text-neutral-300">
      <article className="mx-auto max-w-xl space-y-7 leading-relaxed">
        <Link href="/" className="text-sm underline">
          Return to player
        </Link>
        <h1 className="text-4xl tracking-tight text-white">Privacy</h1>
        <section>
          <h2 className="mb-2 text-xl text-white">Listening as a guest</h2>
          <p>
            Your guest library stays in this browser. Spotify export files are read on your device.
            Matching sends song and artist names to the catalog provider. Audio, lyrics, artwork and
            fonts come from the services that supply them. Those services receive ordinary network
            requests.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl text-white">Your account</h2>
          <p>
            Where accounts are enabled, Supabase handles email and password authentication or receives identity information from Google. GATEKEEP
            stores your profile and private library, including playlists, likes, recent listening,
            playback position, queue and preferences. The browser stores a session and an offline
            library copy. Guest imports require your confirmation. Spotify Connect uses a separate
            authorization that you can revoke in Spotify. GATEKEEP keeps accounts until deletion is requested, including during periods of inactivity.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl text-white">Owner notifications</h2>
          <p>
            Where configured, a private Telegram bot tells the operator when someone creates an account.
            The notice contains the display name, provider and time. Returning sign-in notices are
            optional. When activity notifications are enabled, the operator also receives your display name, sign-in provider and session duration. The delivery queue retains events for up to 30 days when its scheduled worker
            runs. Delivered messages are subject to the operator’s Telegram retention settings.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl text-white">Your controls</h2>
          <p>
            Open Your account → Settings to export your data, sign out on this device or everywhere, or
            request permanent deletion after signing in again. Signing out removes this account’s
            offline copy. The guest library can be cleared separately in Library. Encrypted backup
            copies expire according to the operator’s retention schedule. A protected deletion record
            containing the account identifier and request time allows the operator to honor deletions
            after a restore.
          </p>
        </section>
      </article>
    </main>
  );
}
