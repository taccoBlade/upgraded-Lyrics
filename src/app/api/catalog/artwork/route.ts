import { requireAccount } from '@/lib/account/requireAccount';
import { fetchOfficialCoverArt } from '@/lib/officialArtwork';

export async function GET(request: Request) {
  const denied = await requireAccount(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title')?.trim() ?? '';
  const artist = searchParams.get('artist')?.trim() ?? '';
  if (!title || title.length > 220 || artist.length > 220) {
    return Response.json({ error: 'Valid track title required.' }, { status: 400 });
  }

  const artwork = await fetchOfficialCoverArt(title, artist, request.signal);
  return Response.json(
    { artwork },
    {
      headers: {
        'Cache-Control': artwork ? 'private, max-age=3600' : 'private, max-age=300',
      },
    }
  );
}
