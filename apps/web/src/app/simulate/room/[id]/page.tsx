'use client';

import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { BidTicker, EmptyState, PlayerCard, SkeletonCard } from '@/components/AuctionWidgets';
import { SourceBadge } from '@/components/BroadcastBadges';

export default function SimulateRoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const simQuery = useQuery({
    queryKey: ['sim-room', params.id],
    queryFn: () => apiFetch<any>(`/api/v1/sim/${params.id}`),
  });

  if (simQuery.isLoading) return <SkeletonCard lines={6} />;
  if (simQuery.isError || !simQuery.data) {
    return <EmptyState title="Simulation not found" description="Start a new simulation from /simulate." />;
  }

  const sim = simQuery.data;
  const lot = sim.currentLot;
  const userFranchise = sim.franchises.find(
    (f: any) => f.franchiseSeasonId === sim.userFranchiseSeasonId,
  );
  const highBidder = lot?.highBidderFranchiseSeasonId
    ? sim.franchises.find((f: any) => f.franchiseSeasonId === lot.highBidderFranchiseSeasonId)
    : null;

  const mutateRoom = async (path: string, body: Record<string, unknown>) => {
    setError(null);
    setBusy(true);
    try {
      const updated = await apiFetch<any>(path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      queryClient.setQueryData(['sim-room', params.id], updated);
      if (updated.status === 'COMPLETE') {
        router.push(`/simulate/results/${params.id}`);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#252E42] bg-[#11151E] px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-extrabold text-[#F8FAFC]">
              SIMULATION ROOM ({userFranchise?.code})
            </h1>
            <SourceBadge source="SIMULATED" />
          </div>
          <p className="text-xs text-[#94A3B8]">
            Seed: {sim.seed} • Lot {sim.lotProgress.current}/{sim.lotProgress.total} • Seq #{sim.seq}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || sim.status === 'COMPLETE'}
            onClick={() => mutateRoom(`/api/v1/sim/${params.id}/complete-rest`, {})}
            className="min-h-[40px] rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-xs font-semibold text-[#F8FAFC]"
          >
            Auto-Complete Remaining
          </button>
          <Link
            href={`/simulate/results/${params.id}`}
            className="inline-flex min-h-[40px] items-center rounded-lg bg-[#181E2B] px-3 text-xs font-semibold text-[#00E5FF]"
          >
            View Results
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {sim.status === 'COMPLETE' || !lot ? (
        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-8 text-center">
          <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">SIMULATION COMPLETE</h2>
          <Link
            href={`/simulate/results/${params.id}`}
            className="mt-4 inline-flex min-h-[48px] items-center rounded-lg bg-[#00E5FF] px-6 font-bold text-[#090B10]"
          >
            Open Final XI &amp; Standings
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <PlayerCard
              name={lot.playerName}
              nationality={lot.isOverseas ? 'Overseas' : 'India'}
              role={lot.role}
              isOverseas={lot.isOverseas}
              capped={true}
              basePriceLakhs={lot.basePriceLakhs}
              battingStyle={null}
              bowlingStyle={null}
              setName={`Model Rating: ${lot.modelRating}/100`}
              status={lot.status}
            />

            <BidTicker
              highBidLakhs={lot.highBidLakhs}
              basePriceLakhs={lot.basePriceLakhs}
              highBidderCode={highBidder?.code ?? null}
              source="SIMULATED"
            />

            <div className="flex gap-3">
              <button
                type="button"
                disabled={busy || lot.highBidderFranchiseSeasonId === sim.userFranchiseSeasonId}
                onClick={() =>
                  mutateRoom(`/api/v1/sim/${params.id}/bid`, {
                    lotId: lot.lotId,
                    amountLakhs: lot.nextLegalBidLakhs,
                    idempotencyKey: `bid-${lot.lotId}-${sim.seq}`,
                    expectedSeq: sim.seq,
                  })
                }
                className="min-h-[48px] flex-1 rounded-lg bg-[#00E5FF] font-bold text-[#090B10] disabled:opacity-40"
              >
                Bid {formatLakhs(lot.nextLegalBidLakhs)}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => mutateRoom(`/api/v1/sim/${params.id}/withdraw`, {})}
                className="min-h-[48px] flex-1 rounded-lg border border-rose-500/40 bg-rose-500/10 font-bold text-rose-300"
              >
                Withdraw / Settle Lot
              </button>
            </div>

            {sim.withdrawals.length > 0 && (
              <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                  AI WITHDRAWAL REASONS
                </h2>
                <ul className="mt-2 space-y-1 text-xs text-[#94A3B8]">
                  {sim.withdrawals.map((w: any, idx: number) => (
                    <li key={idx}>
                      <span className="font-bold text-[#F8FAFC]">{w.franchiseCode}</span> withdrew:{' '}
                      <span className="font-mono text-amber-300">{w.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-2 lg:col-span-5">
            <h2 className="font-display text-lg font-bold text-[#F8FAFC]">RIVAL WAR ROOMS</h2>
            <div className="grid grid-cols-2 gap-2">
              {sim.franchises.map((f: any) => (
                <div
                  key={f.franchiseSeasonId}
                  className={`rounded-lg border p-2.5 text-xs ${
                    f.franchiseSeasonId === sim.userFranchiseSeasonId
                      ? 'border-[#00E5FF] bg-[#181E2B]'
                      : 'border-[#252E42] bg-[#11151E]'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>
                      {f.code}{' '}
                      <span className="text-[10px] font-normal text-[#94A3B8]">({f.personality})</span>
                    </span>
                    <span className="tabular-nums text-[#00E5FF]">
                      {formatLakhs(f.purseRemainingLakhs)}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] tabular-nums text-[#94A3B8]">
                    Squad {f.squadCount} • OS {f.overseasCount}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
