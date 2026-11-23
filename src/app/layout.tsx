import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/components/auth/AuthProvider';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { ThemeTypographySync } from '@/components/visualizer/ThemeTypographySync';
import { DynamicAlbumArtWatcher } from '@/components/visualizer/DynamicAlbumArtWatcher';
import { Analytics } from '@vercel/analytics/next';
import { TelemetryTracker } from '@/components/telemetry/TelemetryTracker';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'GATEKEEP. — Synced Lyrics',
  description:
    'A local-first synced lyrics visualizer for your Spotify playback.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GATEKEEP.',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#05050A',
  width: 'device-width',
  initialScale: 1,
};

// Curated Google Fonts collection for 8 distinct visualizer theme typographies
const THEME_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;600;700&family=DM+Mono:ital,wght@0,400;0,500;1,400&family=Plus+Jakarta+Sans:ital,wght@0,400;0,600;0,700;0,800;1,700;1,800&family=Space+Mono:ital,wght@0,400;0,700;1,400&family=Archivo:ital,wght@0,400;0,700;0,900;1,900&family=IBM+Plex+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Fira+Code:wght@400;500;600&family=Rajdhani:wght@500;600;700&family=Roboto+Mono:ital,wght@0,400;0,500;0,700;1,400&family=Manrope:wght@400;600;700;800&family=Geist+Mono:wght@400;500;700&family=Bowlby+One+SC&family=Special+Elite&family=Silkscreen:wght@400;700&family=Courier+Prime:ital,wght@0,400;0,700;1,400&family=IBM+Plex+Sans:ital,wght@0,400;0,600;0,700;1,400&display=swap';

// High-fidelity Noto Sans multilingual fallback fonts for Indic, CJK, Arabic, Thai & Cyrillic
const MULTILINGUAL_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;700&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+Bengali:wght@400;700&family=Noto+Sans+Tamil:wght@400;700&family=Noto+Sans+Telugu:wght@400;700&family=Noto+Sans+Kannada:wght@400;700&family=Noto+Sans+Malayalam:wght@400;700&family=Noto+Sans+Gurmukhi:wght@400;700&family=Noto+Sans+Arabic:wght@400;700&family=Noto+Sans+JP:wght@400;700&family=Noto+Sans+KR:wght@400;700&family=Noto+Sans+SC:wght@400;700&family=Noto+Sans+TC:wght@400;700&family=Noto+Sans+Thai:wght@400;700&display=swap';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={THEME_FONTS_URL} />
        <link rel="stylesheet" href={MULTILINGUAL_FONTS_URL} />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} font-sans bg-[#05050A] text-white antialiased min-h-screen selection:bg-violet-600/30 selection:text-white`}
      >
        <ThemeTypographySync />
        <DynamicAlbumArtWatcher />
        <AuthProvider>
          <ServiceWorkerRegister />
          <TelemetryTracker />
          {children}
          <Analytics />
        </AuthProvider>
      </body>
    </html>
  );
}

