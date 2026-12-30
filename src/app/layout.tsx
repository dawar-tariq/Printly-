import type { Metadata, Viewport } from 'next';
import { MaintenanceGuard } from '@/components/MaintenanceGuard';
import { siteOrigin } from '@/lib/site-origin';
import './globals.css';
import { SeasonalSnow } from '@/components/SeasonalSnow';

const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
const metadataBase = origin ? new URL(origin) : undefined;

export const metadata: Metadata = {
  metadataBase,
  title: 'Printly — Less waiting. More doing.',
  description: 'A simpler way to order from your local print shop. Scan, upload, pay the shop directly and follow your order—right from your browser.',
  applicationName: 'Printly',
  ...(process.env.PRINTLY_ISOLATED_TEST === '1' ? { robots: { index: false, follow: false } } : {}),
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'Printly — Less waiting. More doing.',
    description: 'A simpler way to order from your local print shop, and thoughtful tools for the shops behind it all.',
    siteName: 'Printly',
    type: 'website',
    ...(origin ? { images: [{ url: '/brand/printly-share.png', width: 1200, height: 630, alt: 'Printly — Print anything. Skip the queue.' }] } : {}),
  },
  twitter: { card: 'summary_large_image', ...(origin ? { images: ['/brand/printly-share.png'] } : {}) },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#c2410c' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        {process.env.PRINTLY_ISOLATED_TEST === '1' && <div role="status" className="sticky top-0 z-[100] bg-amber-300 px-4 py-2 text-center text-xs font-extrabold text-amber-950">ISOLATED TEST SITE · Synthetic data only. Do not use real shop accounts, files or payments.</div>}
        <MaintenanceGuard>{children}</MaintenanceGuard>
        {process.env.PRINTLY_SEASONAL_SNOW === '1' && <SeasonalSnow />}
      </body>
    </html>
  );
}
