import fs from 'node:fs';
import path from 'node:path';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: { '/api/owner/creative': ['./src/owner/cinema.mjs', './src/owner/generated/*.mjs'] },
  env: { NEXT_PUBLIC_GATEKEEP_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || 'local' },
  async headers() {
    const security = [
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'X-Frame-Options',value:'DENY'},
      {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
      {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
      {key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'self'; object-src 'none'"},
      {key:'Content-Security-Policy-Report-Only',value:"default-src 'self'; script-src 'self' https://sdk.scdn.co https://www.youtube.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https: wss:; font-src 'self' https://fonts.gstatic.com; worker-src 'self' blob:; frame-src https://sdk.scdn.co https://accounts.spotify.com https://www.youtube.com"},
    ];
    if(process.env.VERCEL_ENV==='production') security.push({key:'Strict-Transport-Security',value:'max-age=31536000'});
    const sensitive=[{key:'Cache-Control',value:'private, no-store'},{key:'Referrer-Policy',value:'no-referrer'}];
    const androidDownload = {
      source: '/downloads/:file.apk',
      headers: [
        { key: 'Content-Type', value: 'application/vnd.android.package-archive' },
        { key: 'Content-Disposition', value: 'attachment' },
      ],
    };
    return [androidDownload,{source:'/:path*',headers:security},{source:'/api/((?!vault/stream|vault/artwork).*)',headers:sensitive},{source:'/account/:path*',headers:sensitive},{source:'/callback',headers:sensitive}];
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: 'upgraded-lyrics.vercel.app',
          },
        ],
        destination: 'https://gatekeep.saumya.space/:path*',
        permanent: false,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.scdn.co',
      },
      {
        protocol: 'https',
        hostname: 'mosaic.scdn.co',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'wrapped-images.spotifycdn.com',
      },
    ],
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.plugins.push({
        apply(compiler) {
          compiler.hooks.afterEmit.tap('EnsurePagesManifestAndDirectories', () => {
            try {
              const serverDir = compiler.outputPath;
              const pagesDir = path.resolve(serverDir, 'pages');
              const exportDir = path.resolve(serverDir, '..', 'export');

              if (!fs.existsSync(pagesDir)) {
                fs.mkdirSync(pagesDir, { recursive: true });
              }
              if (!fs.existsSync(exportDir)) {
                fs.mkdirSync(exportDir, { recursive: true });
              }

              const manifestPath = path.resolve(serverDir, 'pages-manifest.json');
              if (!fs.existsSync(manifestPath)) {
                fs.writeFileSync(manifestPath, JSON.stringify({}, null, 2), 'utf-8');
              }

              const export500 = path.resolve(exportDir, '500.html');
              if (!fs.existsSync(export500)) {
                fs.writeFileSync(export500, '<!DOCTYPE html><html><body>500 Internal Error</body></html>', 'utf-8');
              }
            } catch {
              // Ignore filesystem race conditions
            }
          });
        },
      });
    }
    return config;
  },
};

export default async function configure(phase) {
  if (phase === 'phase-development-server' || phase === 'phase-production-build') {
    const { buildOwnerThemes } = await import('./scripts/build-owner-themes.mjs');
    await buildOwnerThemes();
  }
  return nextConfig;
}
