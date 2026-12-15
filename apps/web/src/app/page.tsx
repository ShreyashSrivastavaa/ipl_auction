'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Gavel, Sliders, ArrowRight, Shield, Users } from 'lucide-react';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { SkeletonCard } from '@/components/AuctionWidgets';
import { ConnectionBadge } from '@/components/BroadcastBadges';

export default function HomePage() {
  const franchisesQuery = useQuery({
    queryKey: ['franchises'],
    queryFn: () => apiFetch<{ seasonYear: number | null; franchises: any[] }>('/api/v1/franchises'),
  });

  const activeLiveQuery = useQuery({
    queryKey: ['live-active'],
    queryFn: () => apiFetch<{ auction: { id: string; status: string; seq: number } | null }>('/api/v1/live/active'),
  });

  const liveAuction = activeLiveQuery.data?.auction;

  return (
    <div className="space-y-6">
      {/* Live Status Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#252E42] bg-[#11151E] px-4 py-3">
        <div className="flex items-center gap-3">
          <ConnectionBadge
            status={
              liveAuction?.status === 'PAUSED'
                ? 'paused'
                : liveAuction
                  ? 'connected'
                  : 'offline'
            }
          />
          <span className="text-sm text-[#94A3B8]">
            {liveAuction
              ? `TATA IPL 2027 Auction Room (${liveAuction.status}) • Seq #${liveAuction.seq}`
              : 'Waiting for auction room'}
          </span>
        </div>
        <Link
          href="/players"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00E5FF] hover:underline"
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          Browse 282 Shortlisted Players
        </Link>
      </section>

      {/* Two Primary Entry Cards */}
      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/live"
          className="group relative overflow-hidden rounded-2xl border border-[#00E5FF]/40 bg-gradient-to-br from-[#11151E] to-[#181E2B] p-6 transition hover:border-[#00E5FF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#00E5FF]/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#00E5FF]">
              <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
              Live Command Centre
            </span>
            <ArrowRight className="h-5 w-5 text-[#00E5FF] transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-wide text-[#F8FAFC] sm:text-4xl">
            LIVE AUCTION
          </h1>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Follow every bid, purse update, overseas slot, and gavel call in real time without
            refreshing.
          </p>
        </Link>

        <Link
          href="/simulate"
          className="group relative overflow-hidden rounded-2xl border border-[#252E42] bg-[#11151E] p-6 transition hover:border-[#94A3B8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#181E2B] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              Phase 2 Engine
            </span>
            <ArrowRight className="h-5 w-5 text-[#94A3B8] transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-wide text-[#F8FAFC] sm:text-4xl">
            SIMULATE AUCTION
          </h2>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Pick a season and franchise, bid against nine transparent AI war rooms, and score your
            final XI.
          </p>
        </Link>
      </section>

      {/* Ten Franchise War Rooms Grid */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-2xl font-bold tracking-wide text-[#F8FAFC]">
            <Shield className="h-5 w-5 text-[#00E5FF]" aria-hidden="true" />
            FRANCHISE WAR ROOMS
          </h2>
          <Link href="/franchises" className="text-xs font-semibold text-[#00E5FF] hover:underline">
            View all
          </Link>
        </div>

        {franchisesQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonCard key={i} lines={2} />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(franchisesQuery.data?.franchises ?? []).map((f: any) => (
              <Link
                key={f.code}
                href={`/franchises/${f.code}`}
                className="rounded-xl border border-[#252E42] bg-[#11151E] p-4 transition hover:border-[#00E5FF]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundColor: f.primaryColor }}
                      aria-hidden="true"
                    />
                    <span className="font-display text-xl font-bold text-[#F8FAFC]">{f.code}</span>
                  </div>
                  <span className="text-xs tabular-nums text-[#94A3B8]">
                    {f.seasonState ? `${f.seasonState.squadCount} ply` : '—'}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-[#94A3B8]">{f.name}</p>
                {f.seasonState && (
                  <div className="mt-3 font-display text-lg font-bold tabular-nums text-[#00E5FF]">
                    {formatLakhs(f.seasonState.remainingLakhs)}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
