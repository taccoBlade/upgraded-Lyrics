'use client';

import React, { useState, useEffect } from 'react';
import { Download, Check, Share, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallPromptButtonProps {
  className?: string;
  variant?: 'footer' | 'pill';
}

export function InstallPromptButton({ className = '', variant = 'footer' }: InstallPromptButtonProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosModal, setShowIosModal] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    // Check if already in standalone mode
    if (typeof window !== 'undefined') {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as any).standalone === true;
      if (isStandalone) {
        setIsInstalled(true);
      }

      // Detect iOS
      const ua = window.navigator.userAgent.toLowerCase();
      const isAppleMobile = /iphone|ipad|ipod/.test(ua);
      setIsIos(isAppleMobile);

      // Listen for Chrome / Android beforeinstallprompt
      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      };

      const handleAppInstalled = () => {
        setIsInstalled(true);
        setDeferredPrompt(null);
      };

      window.addEventListener('beforeinstallprompt', handleBeforeInstall);
      window.addEventListener('appinstalled', handleAppInstalled);

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
        window.removeEventListener('appinstalled', handleAppInstalled);
      };
    }
  }, []);

  const handleInstallClick = async () => {
    triggerHaptic('light');

    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }

    if (isIos) {
      setShowIosModal(true);
      return;
    }

    // Fallback: If desktop browser or already installed
    if (isInstalled) {
      alert('GATEKEEP is already installed as an app on your device!');
    } else {
      alert('To install on Desktop: click the Install icon (⤓) in the right side of your browser address bar.');
    }
  };

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={`group inline-flex items-center gap-1.5 transition-all cursor-pointer ${
          variant === 'pill'
            ? 'px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-white/20 text-neutral-300 hover:text-white text-[10px] font-mono tracking-wider'
            : 'text-neutral-400 hover:text-white text-[9px] font-mono tracking-widest uppercase transition-all drop-shadow-[0_0_8px_rgba(255,255,255,0.22)] hover:drop-shadow-[0_0_14px_rgba(255,255,255,0.6)]'
        } ${className}`}
        title="Install GATEKEEP on your device"
        aria-label="Install GATEKEEP on your device"
      >
        <Download size={variant === 'pill' ? 11 : 10} className="text-neutral-400 group-hover:text-white transition-colors" />
        <span>Install App</span>
      </button>

      {/* iOS Install Instruction Modal */}
      {showIosModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-xs bg-[#0F0F12] border border-white/15 rounded-2xl p-5 text-neutral-200 shadow-2xl text-center">
            <button
              onClick={() => setShowIosModal(false)}
              className="absolute top-3 right-3 p-1 rounded-full text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10"
              aria-label="Close"
            >
              <X size={14} />
            </button>

            <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center mx-auto mb-3">
              <Share size={18} className="text-white" />
            </div>

            <h3 className="text-sm font-bold text-white mb-2 font-mono">INSTALL ON IPHONE / IPAD</h3>
            <p className="text-xs text-neutral-400 leading-relaxed mb-4">
              1. Tap the <span className="text-white font-semibold">Share button ( <Share size={11} className="inline mb-0.5" /> )</span> in Safari’s bottom bar.
              <br />
              2. Scroll down and tap <span className="text-white font-semibold">“Add to Home Screen”</span>.
            </p>

            <button
              onClick={() => setShowIosModal(false)}
              className="w-full py-2 rounded-xl bg-white text-black font-semibold text-xs cursor-pointer hover:bg-neutral-200 transition"
            >
              GOT IT
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default InstallPromptButton;
