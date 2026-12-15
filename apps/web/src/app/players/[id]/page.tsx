'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { EmptyState, PlayerCard, SkeletonCard } from '@/components/AuctionWidgets';

export default function PlayerProfilePage() {
  const params = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['player', params.id],
    queryFn: () => apiFetch<any>(`/api/v1/players/${params.id}`),
  });

  if (query.isLoading) return <SkeletonCard lines={5} />;
  if (query.isError || !query.data?.player) {
    return <EmptyState title="Player not found" description="Check the player ID." />;
  }

  const { player, seasons, statLines } = query.data;
  const latestSeason = seasons[0];

  return (
    <div className="space-y-6">
      <Link
        href="/players"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00E5FF] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Player Database
      </Link>

      {latestSeason && (
        <PlayerCard
          name={player.name}
          nationality={player.nationality}
          role={latestSeason.role}
          isOverseas={latestSeason.isOverseas}
          capped={latestSeason.capped}
          basePriceLakhs={latestSeason.basePriceLakhs}
          battingStyle={player.battingStyle}
          bowlingStyle={player.bowlingStyle}
          status={latestSeason.status}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
          <h2 className="font-display text-xl font-bold text-[#F8FAFC]">SEASON HISTORY</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {seasons.map((s: any) => (
              <li
                key={s.seasonYear}
                className="flex items-center justify-between rounded bg-[#181E2B] px-3 py-2"
              >
                <span>{s.seasonName}</span>
                <span className="tabular-nums font-semibold text-[#00E5FF]">
                  {s.sale
                    ? `${s.sale.franchiseCode} • ${formatLakhs(s.sale.priceLakhs)}`
                    : `Base ${formatLakhs(s.basePriceLakhs)} (${s.status})`}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
          <h2 className="font-display text-xl font-bold text-[#F8FAFC]">SOURCED STATS</h2>
          {statLines.length === 0 ? (
            <p className="mt-2 text-sm text-[#94A3B8]">No stat lines recorded.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {statLines.map((st: any) => (
                <li key={st.seasonYear} className="rounded bg-[#181E2B] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">IPL {st.seasonYear}</span>
                    <a
                      href={st.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#00E5FF] hover:underline"
                    >
                      Source <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="mt-1 text-xs tabular-nums text-[#94A3B8]">
                    Matches: {st.matches} • Runs: {st.runs} • Wickets: {st.wickets}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
