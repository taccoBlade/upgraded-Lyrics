import NextAuth, { NextAuthOptions } from 'next-auth';
import SpotifyProvider from 'next-auth/providers/spotify';

const authOptions: NextAuthOptions = {
  providers: [
    SpotifyProvider({
      clientId: process.env.SPOTIFY_CLIENT_ID || process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID || 'mock_client_id',
      clientSecret: process.env.SPOTIFY_CLIENT_SECRET || 'mock_client_secret',
      authorization: {
        params: {
          scope:
            'user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-email user-read-private',
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token;
        token.refreshToken = account.refresh_token;
        token.expiresAt = account.expires_at;
      }
      return token;
    },
    async session({ session, token }) {
      (session as any).accessToken = token.accessToken as string;
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET || 'vibesync-secure-dev-session-secret-key-32chars',
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
