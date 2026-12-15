'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Share2, ArrowLeft } from 'lucide-react';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { EmptyState, SkeletonCard } from '@/components/AuctionWidgets';

export default function SimulateResultsPage() {
  const params = useParams<{ id: string }>();
  const [shareSlug, setShareSlug] = useState<string | null>(null);
  const [shareErr, setShareErr] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['sim-results', params.id],
    queryFn: () => apiFetch<any>(`/api/v1/sim/${params.id}/results`),
  });

  if (query.isLoading) return <SkeletonCard lines={6} />;
  if (query.isError || !query.data?.userResult) {
    return <EmptyState title="Results unavailable" description="Run a simulation first." />;
  }

  const { userResult, standings, seed } = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#F8FAFC]">
            SIMULATION RESULTS — {userResult.code}
          </h1>
          <p className="text-xs text-[#94A3B8]">
            Seed {seed} • Spent {formatLakhs(userResult.spentLakhs)} • Remaining{' '}
            {formatLakhs(userResult.purseRemainingLakhs)}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              setShareErr(null);
              try {
                const res = await apiFetch<{ shareSlug: string }>(`/api/v1/sim/${params.id}/share`, {
                  method: 'POST',
                  body: JSON.stringify({}),
                });
                setShareSlug(res.shareSlug);
              } catch (err: any) {
                setShareErr(err.message);
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#00E5FF] px-4 text-xs font-bold text-[#090B10]"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Save &amp; Share
          </button>
          <Link
            href="/simulate"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#252E42] bg-[#181E2B] px-4 text-xs font-semibold text-[#F8FAFC]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            New Simulation
          </Link>
        </div>
      </div>

      {shareSlug && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          Saved! Public slug: <span className="font-mono font-bold">{shareSlug}</span>
        </div>
      )}
      {shareErr && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
          {shareErr} (Sign in to save &amp; share simulations)
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#F8FAFC]">BEST XI (CONSTRAINT SOLVER)</h2>
            <span className="font-display text-2xl font-extrabold tabular-nums text-[#00E5FF]">
              {userResult.bestXI.balanceScore}/100
            </span>
          </div>
          <p className="mt-1 font-mono text-[11px] text-[#94A3B8]">{userResult.bestXI.formula}</p>

          <ul className="mt-3 divide-y divide-[#252E42]">
            {userResult.bestXI.xi.map((p: any, idx: number) => (
              <li key={p.playerSeasonId} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {idx + 1}. {p.name}{' '}
                  <span className="text-xs text-[#94A3B8]">
                    ({p.role.replace('_', ' ')}
                    {p.isOverseas ? ', OS' : ''})
                  </span>
                </span>
                <span className="tabular-nums text-xs font-semibold text-[#00E5FF]">
                  {formatLakhs(p.priceLakhs)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
          <h2 className="font-display text-xl font-bold text-[#F8FAFC]">AI FRANCHISE COMPARISON</h2>
          <ul className="mt-3 space-y-2">
            {standings.map((s: any, idx: number) => (
              <li
                key={s.franchiseSeasonId}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                  s.isUser ? 'border border-[#00E5FF]/50 bg-[#181E2B]' : 'bg-[#181E2B]/50'
                }`}
              >
                <span className="font-semibold">
                  #{idx + 1} {s.code}{' '}
                  <span className="text-xs font-normal text-[#94A3B8]">
                    ({s.squadSize} players, {formatLakhs(s.spentLakhs)} spent)
                  </span>
                </span>
                <span className="font-display text-lg font-bold tabular-nums text-[#00E5FF]">
                  {s.bestXI.balanceScore}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
