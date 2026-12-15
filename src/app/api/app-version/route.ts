import android from '@/components/pwa/android-release';

export const dynamic = 'force-static';

export function GET() {
  return Response.json({ build: process.env.NEXT_PUBLIC_GATEKEEP_BUILD, android });
}
