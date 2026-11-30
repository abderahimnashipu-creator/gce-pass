'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(true);
  const [platformTip, setPlatformTip] = useState<'ios' | 'inapp' | 'browser' | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (standalone) {
      setIsInstalled(true);
      return;
    }

    setIsInstalled(false);

    const ua = window.navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isInApp = /fban|fbav|instagram|whatsapp|wv|micromessenger/.test(ua);

    if (isIOS) setPlatformTip('ios');
    else if (isInApp) setPlatformTip('inapp');
    else setPlatformTip('browser');

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowHelp(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);
    if (isInstalled) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowHelp(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/30 active:scale-95'
            : 'inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-2.5 text-sm font-extrabold text-emerald-950 shadow-md transition hover:brightness-105 active:scale-95'
        }
      >
        <span>📲</span>
        <span>Install App</span>
      </button>

      {showHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-emerald-700 bg-emerald-950 p-5 text-left text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-amber-300">📲 Install GCE Pass App</h3>
            {platformTip === 'ios' ? (
              <p className="mt-2 text-sm leading-relaxed text-emerald-100">
                1. Tap the <strong>Share</strong> icon (square with arrow) at the bottom of Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
            ) : platformTip === 'inapp' ? (
              <p className="mt-2 text-sm leading-relaxed text-emerald-100">
                You are inside an in-app browser (like WhatsApp).
                <br />
                1. Tap <strong>⋮</strong> (top-right corner) → <strong>Open in Chrome</strong>.
                <br />
                2. Tap <strong>📲 Install App</strong> to save it to your Home Screen.
              </p>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-emerald-100">
                1. Tap your browser menu (<strong>⋮</strong> at top-right).
                <br />
                2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> (best in Google Chrome).
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="mt-4 w-full rounded-xl bg-amber-400 py-2 text-sm font-extrabold text-emerald-950"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
    }
            
