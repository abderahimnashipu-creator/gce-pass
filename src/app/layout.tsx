import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import GlobalPresenceTracker from '@/components/GlobalPresenceTracker';
import FloatingSupportButton from '@/components/FloatingSupportButton';
import StudyHelper from '@/components/StudyHelper';
import './globals.css';

export const metadata: Metadata = {
  title: 'GCE Pass Cameroon — Past Questions & Verified Answers',
  description:
    'Cameroon GCE O-Level, TVEE Intermediate & A-Level Past Questions with verified static solutions and Paper 1 MCQ simulator.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GCE Pass',
  },
};

export const viewport: Viewport = {
  themeColor: '#020617',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-950 text-slate-100 min-h-screen antialiased">
        <GlobalPresenceTracker />
        {children}
        <StudyHelper />
        <FloatingSupportButton />
        <Script id="register-sw" strategy="afterInteractive">
          {`
            if ('serviceWorker' in navigator) {
              window.addEventListener('load', function() {
                navigator.serviceWorker.register('/sw.js').catch(function() {});
              });
            }
          `}
        </Script>
      </body>
    </html>
  );
}
