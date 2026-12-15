'use client';

import { Wifi, WifiOff, RefreshCw, CheckCircle2, Edit3, Cpu } from 'lucide-react';

export function ConnectionBadge({
  status,
}: {
  status: 'connected' | 'reconnecting' | 'offline' | 'paused';
}) {
  const styles = {
    connected: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    reconnecting: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    offline: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    paused: 'border-slate-500/40 bg-slate-500/10 text-slate-300',
  }[status];

  const label = {
    connected: 'Live Connected',
    reconnecting: 'Reconnecting',
    offline: 'Offline',
    paused: 'Paused',
  }[status];

  const Icon =
    status === 'connected' ? Wifi : status === 'reconnecting' ? RefreshCw : WifiOff;

  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${styles}`}
    >
      <Icon
        className={`h-3.5 w-3.5 ${status === 'reconnecting' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

export function SourceBadge({ source }: { source: 'VERIFIED' | 'MANUAL' | 'SIMULATED' | string }) {
  const normalized = source.toUpperCase();
  if (normalized === 'VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Verified
      </span>
    );
  }
  if (normalized === 'SIMULATED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-semibold text-cyan-300">
        <Cpu className="h-3 w-3" aria-hidden="true" />
        Simulation
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
      <Edit3 className="h-3 w-3" aria-hidden="true" />
      Manual
    </span>
  );
}
