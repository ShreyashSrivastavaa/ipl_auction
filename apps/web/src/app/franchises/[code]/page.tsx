'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { EmptyState, PurseMeter, SkeletonCard, SlotGauge } from '@/components/AuctionWidgets';

export default function FranchiseWarRoomPage() {
  const params = useParams<{ code: string }>();
  const code = params.code;

  const query = useQuery({
    queryKey: ['franchise', code],
    queryFn: () => apiFetch<any>(`/api/v1/franchises/${code}`),
  });

  if (query.isLoading) return <SkeletonCard lines={6} />;
  if (query.isError || !query.data?.franchise) {
    return <EmptyState title="Franchise not found" description="Check the franchise code." />;
  }

  const { franchise, warRoom, season } = query.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="h-8 w-8 rounded-lg border border-white/20"
            style={{ backgroundColor: franchise.primaryColor }}
            aria-hidden="true"
          />
          <div>
            <h1 className="font-display text-3xl font-extrabold text-[#F8FAFC]">
              {franchise.name} ({franchise.code})
            </h1>
            <p className="text-xs text-[#94A3B8]">{season?.name ?? 'Season War Room'}</p>
          </div>
        </div>
        <Link
          href="/franchises"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00E5FF] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All Franchises
        </Link>
      </div>

      {!warRoom ? (
        <EmptyState title="No season data" description="No season state configured yet." />
      ) : (
        <>
          <div className="grid gap-4 rounded-xl border border-[#252E42] bg-[#11151E] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <PurseMeter
                remainingLakhs={warRoom.remainingLakhs}
                startLakhs={warRoom.purseStartLakhs}
              />
              <p className="mt-2 text-xs text-[#94A3B8]">
                Max Legal Bid:{' '}
                <span className="font-bold tabular-nums text-[#00E5FF]">
                  {formatLakhs(warRoom.maxBidLakhs)}
                </span>
              </p>
            </div>
            <SlotGauge
              label="Squad Slots"
              current={warRoom.squadSize}
              max={season.rules.squadMax.value}
            />
            <SlotGauge
              label="Overseas Slots"
              current={warRoom.overseasCount}
              max={season.rules.overseasMax.value}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
              <h2 className="font-display text-xl font-bold text-[#F8FAFC]">SQUAD ANALYSIS &amp; GAPS</h2>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded bg-[#181E2B] p-2">Batters: {warRoom.roleCounts.BATTER}</div>
                <div className="rounded bg-[#181E2B] p-2">Bowlers: {warRoom.roleCounts.BOWLER}</div>
                <div className="rounded bg-[#181E2B] p-2">
                  All-Rounders: {warRoom.roleCounts.ALL_ROUNDER}
                </div>
                <div className="rounded bg-[#181E2B] p-2">
                  Keepers: {warRoom.roleCounts.WICKET_KEEPER}
                </div>
              </div>
              <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-300">
                {warRoom.gaps.length === 0 ? (
                  <li className="text-emerald-300">All core squad balance targets met.</li>
                ) : (
                  warRoom.gaps.map((g: string, i: number) => <li key={i}>{g}</li>)
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
              <h2 className="font-display text-xl font-bold text-[#F8FAFC]">ACQUIRED SQUAD</h2>
              {warRoom.squad.length === 0 ? (
                <p className="mt-2 text-sm text-[#94A3B8]">No players acquired yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-[#252E42]">
                  {warRoom.squad.map((p: any) => (
                    <li key={p.playerSeasonId} className="flex items-center justify-between py-2 text-sm">
                      <Link href={`/players/${p.playerId}`} className="font-medium hover:text-[#00E5FF]">
                        {p.name}{' '}
                        <span className="text-xs text-[#94A3B8]">({p.role.replace('_', ' ')})</span>
                      </Link>
                      <span className="font-display font-bold tabular-nums text-[#00E5FF]">
                        {formatLakhs(p.priceLakhs)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
