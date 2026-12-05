'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(true);
  const [isIOS, setIsIOS] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    const savedInstalled = localStorage.getItem('gce_pwa_installed') === '1';

    if (standalone || savedInstalled) {
      localStorage.setItem('gce_pwa_installed', '1');
      setIsInstalled(true);
      return;
    }

    if ('getInstalledRelatedApps' in navigator) {
      (navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> })
        .getInstalledRelatedApps?.()
        .then((apps) => {
          if (apps && apps.length > 0) {
            localStorage.setItem('gce_pwa_installed', '1');
            setIsInstalled(true);
          }
        })
        .catch(() => {});
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const isAndroid = /android/.test(ua);
    const isNonChromeAndroid = /phoenix|phx\/|opera mini|opr\/|ucbrowser|fban|fbav|instagram|whatsapp|wv|micromessenger/.test(ua);

    if (isAndroid && isNonChromeAndroid) {
      const target = `${window.location.host}${window.location.pathname}${window.location.search}`;
      const fallback = encodeURIComponent(window.location.href);
      window.location.replace(`intent://${target}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`);
      return;
    }

    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsInstalled(false);
        let autoPrompted = false;
    const triggerPrompt = async (promptEvent: BeforeInstallPromptEvent) => {
      if (autoPrompted) return;
      autoPrompted = true;
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          localStorage.setItem('gce_pwa_installed', '1');
          setIsInstalled(true);
          setDeferredPrompt(null);
        }
      } catch {
        autoPrompted = false;
      }
    };

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      setDeferredPrompt(promptEvent);
      triggerPrompt(promptEvent);
      const onFirstTap = () => {
        triggerPrompt(promptEvent);
        window.removeEventListener('pointerdown', onFirstTap);
      };
      window.addEventListener('pointerdown', onFirstTap, { once: true });
    };

    const handleAppInstalled = () => {
      localStorage.setItem('gce_pwa_installed', '1');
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
        localStorage.setItem('gce_pwa_installed', '1');
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIOS) {
      setShowHelp(true);
      return;
    }
    const target = `${window.location.host}${window.location.pathname}${window.location.search}`;
    window.location.href = `intent://${target}#Intent;scheme=https;package=com.android.chrome;end`;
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={() => setShowHelp(false)}>
          <div className="w-full max-w-sm rounded-2xl border border-emerald-700 bg-emerald-950 p-5 text-left text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-extrabold text-amber-300">📲 Install GCE Pass App</h3>
            <p className="mt-2 text-sm leading-relaxed text-emerald-100">
              1. Tap the <strong>Share</strong> icon at the bottom of Safari.<br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button type="button" onClick={() => setShowHelp(false)} className="mt-4 w-full rounded-xl bg-amber-400 py-2 text-sm font-extrabold text-emerald-950">
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
            }
