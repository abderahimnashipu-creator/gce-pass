'use client';

import React from 'react';
import { MessageCircle } from 'lucide-react';

export default function FloatingSupportButton() {
  const supportPhone = '237675557752';
  const message = encodeURIComponent(
    'Hello GCE Pass Support, I need help with my account / subscription.'
  );

  return (
    <a
      href={`https://wa.me{supportPhone}?text=${message}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Contact GCE Pass Support on WhatsApp"
      className="fixed bottom-4 right-4 z-[60] flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white px-3.5 py-2.5 text-xs font-bold shadow-lg shadow-emerald-950/60 border border-emerald-400/40 transition"
    >
      <MessageCircle className="w-4 h-4 shrink-0" />
      <span>Help / Support</span>
    </a>
  );
    }
