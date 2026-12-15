'use client';

import { UserRound, Globe, ShieldAlert } from 'lucide-react';
import { formatLakhs } from '@ipl/shared';
import { SourceBadge } from './BroadcastBadges';

export function PlayerCard({
  name,
  nationality,
  role,
  isOverseas,
  capped,
  basePriceLakhs,
  battingStyle,
  bowlingStyle,
  setName,
  status,
}: {
  name: string;
  nationality: string;
  role: string;
  isOverseas: boolean;
  capped: boolean;
  basePriceLakhs: number;
  battingStyle: string | null;
  bowlingStyle: string | null;
  setName?: string;
  status: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-[#252E42] bg-[#11151E] p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {/* Neutral silhouette per IP policy (no unlicensed photos) */}
        <div
          aria-hidden="true"
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-[#252E42] bg-[#181E2B] text-[#94A3B8]"
        >
          <UserRound className="h-10 w-10" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {setName && (
              <span className="rounded bg-[#181E2B] px-2 py-0.5 text-xs font-semibold text-[#00E5FF]">
                {setName}
              </span>
            )}
            <span className="rounded bg-[#181E2B] px-2 py-0.5 text-xs font-medium text-[#94A3B8]">
              {role.replace('_', ' ')}
            </span>
            {isOverseas && (
              <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-300">
                <Globe className="h-3 w-3" aria-hidden="true" />
                Overseas
              </span>
            )}
            <span className="rounded bg-[#181E2B] px-2 py-0.5 text-xs text-[#94A3B8]">
              {capped ? 'Capped' : 'Uncapped'}
            </span>
          </div>

          <h2 className="mt-1.5 truncate font-display text-2xl font-extrabold tracking-wide text-[#F8FAFC] sm:text-3xl">
            {name}
          </h2>
          <p className="text-sm text-[#94A3B8]">
            {nationality}
            {battingStyle ? ` • ${battingStyle}` : ''}
            {bowlingStyle ? ` • ${bowlingStyle}` : ''}
          </p>
        </div>

        <div className="flex flex-row items-center justify-between gap-4 border-t border-[#252E42] pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
          <div className="text-left sm:text-right">
            <div className="text-xs uppercase tracking-wider text-[#94A3B8]">Base Price</div>
            <div className="font-display text-xl font-bold tabular-nums text-[#F8FAFC]">
              {formatLakhs(basePriceLakhs)}
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              status === 'SOLD'
                ? 'bg-emerald-500/20 text-emerald-300'
                : status === 'UNSOLD'
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-cyan-500/20 text-cyan-300'
            }`}
          >
            {status}
          </span>
        </div>
      </div>
    </div>
  );
}

export function BidTicker({
  highBidLakhs,
  basePriceLakhs,
  highBidderCode,
  source,
}: {
  highBidLakhs: number | null;
  basePriceLakhs: number;
  highBidderCode: string | null;
  source: string;
}) {
  return (
    <div
      aria-live="polite"
      className="animate-bid-tick rounded-xl border border-[#00E5FF]/30 bg-[#11151E] p-4"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
          {highBidLakhs !== null ? 'Current High Bid' : 'Opening Base Price'}
        </span>
        <SourceBadge source={source} />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <div className="font-display text-4xl font-extrabold tabular-nums text-[#00E5FF] sm:text-5xl">
          {formatLakhs(highBidLakhs ?? basePriceLakhs)}
        </div>
        {highBidderCode ? (
          <div className="rounded-lg border border-[#252E42] bg-[#181E2B] px-3 py-1.5 font-display text-xl font-bold text-[#F8FAFC]">
            {highBidderCode}
          </div>
        ) : (
          <div className="text-sm text-[#94A3B8]">Awaiting opening bid</div>
        )}
      </div>
    </div>
  );
}

export function PurseMeter({
  remainingLakhs,
  startLakhs,
}: {
  remainingLakhs: number;
  startLakhs: number;
}) {
  const pct = startLakhs > 0 ? Math.max(0, Math.min(100, (remainingLakhs / startLakhs) * 100)) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-[#94A3B8]">
        <span>Remaining Purse</span>
        <span className="font-semibold tabular-nums text-[#F8FAFC]">
          {formatLakhs(remainingLakhs)} / {formatLakhs(startLakhs)}
        </span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#181E2B]">
        <div
          className="h-full rounded-full bg-[#00E5FF] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function SlotGauge({
  label,
  current,
  max,
}: {
  label: string;
  current: number;
  max: number;
}) {
  return (
    <div className="rounded-lg border border-[#252E42] bg-[#181E2B] px-3 py-2">
      <div className="text-xs text-[#94A3B8]">{label}</div>
      <div className="mt-0.5 font-display text-xl font-bold tabular-nums text-[#F8FAFC]">
        {current} <span className="text-sm font-normal text-[#94A3B8]">/ {max}</span>
      </div>
    </div>
  );
}

export function FranchiseChip({
  code,
  primaryColor,
  remainingLakhs,
  squadCount,
  squadMax,
  overseasCount,
  overseasMax,
  isLeading,
}: {
  code: string;
  primaryColor: string;
  remainingLakhs: number;
  squadCount: number;
  squadMax: number;
  overseasCount: number;
  overseasMax: number;
  isLeading?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        isLeading
          ? 'border-[#00E5FF] bg-[#181E2B]'
          : 'border-[#252E42] bg-[#11151E]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-3 rounded-full"
            style={{ backgroundColor: primaryColor }}
            aria-hidden="true"
          />
          <span className="font-display text-base font-bold text-[#F8FAFC]">{code}</span>
        </div>
        <span className="font-display text-sm font-bold tabular-nums text-[#00E5FF]">
          {formatLakhs(remainingLakhs)}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-[#94A3B8]">
        <span>
          Squad {squadCount}/{squadMax}
        </span>
        <span>
          OS {overseasCount}/{overseasMax}
        </span>
      </div>
    </div>
  );
}

export function SetProgress({
  sets,
  currentSetId,
}: {
  sets: Array<{ id: string; name: string; totalLots: number; completedLots: number }>;
  currentSetId: string | null;
}) {
  const active = sets.find((s) => s.id === currentSetId) ?? sets[0];
  if (!active) return null;
  const pct = active.totalLots > 0 ? Math.round((active.completedLots / active.totalLots) * 100) : 0;

  return (
    <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[#F8FAFC]">Set: {active.name}</span>
        <span className="tabular-nums text-[#94A3B8]">
          {active.completedLots}/{active.totalLots} lots ({pct}%)
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#181E2B]">
        <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ActivityFeed({
  events,
}: {
  events: Array<{ seq: number; type: string; source: string; payload: any; at: string }>;
}) {
  if (events.length === 0) {
    return (
      <EmptyState
        title="No auction events yet"
        description="Events will stream here live once an admin activates the first lot."
      />
    );
  }

  return (
    <ul className="space-y-2">
      {events.map((ev) => (
        <li
          key={ev.seq}
          className="flex items-start justify-between gap-2 rounded-lg border border-[#252E42] bg-[#11151E] px-3 py-2 text-xs"
        >
          <div>
            <span className="font-mono text-[#00E5FF]">#{ev.seq}</span>{' '}
            <span className="font-semibold text-[#F8FAFC]">{ev.type}</span>
            {ev.payload?.amountLakhs ? (
              <span className="ml-1.5 tabular-nums text-emerald-300">
                {formatLakhs(Number(ev.payload.amountLakhs))}
              </span>
            ) : null}
            {ev.payload?.priceLakhs ? (
              <span className="ml-1.5 tabular-nums text-emerald-300">
                Sold {formatLakhs(Number(ev.payload.priceLakhs))}
              </span>
            ) : null}
          </div>
          <SourceBadge source={ev.source} />
        </li>
      ))}
    </ul>
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="animate-pulse rounded-xl border border-[#252E42] bg-[#11151E] p-4">
      <div className="h-5 w-1/3 rounded bg-[#181E2B]" />
      <div className="mt-3 space-y-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <div key={idx} className="h-4 w-full rounded bg-[#181E2B]" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#252E42] bg-[#11151E] p-8 text-center">
      <ShieldAlert className="h-8 w-8 text-[#94A3B8]" aria-hidden="true" />
      <h3 className="mt-3 font-display text-lg font-bold text-[#F8FAFC]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#94A3B8]">{description}</p>
    </div>
  );
}
