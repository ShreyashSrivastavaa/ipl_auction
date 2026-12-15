'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { EmptyState, SkeletonCard } from '@/components/AuctionWidgets';

export default function PlayersPage() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [overseas, setOverseas] = useState('');
  const [status, setStatus] = useState('');

  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (role) params.set('role', role);
  if (overseas) params.set('overseas', overseas);
  if (status) params.set('status', status);
  params.set('limit', '60');

  const query = useQuery({
    queryKey: ['players', q, role, overseas, status],
    queryFn: () => apiFetch<{ items: any[]; total: number }>(`/api/v1/players?${params.toString()}`),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-3xl font-extrabold text-[#F8FAFC]">PLAYER DATABASE</h1>
        <span className="text-xs tabular-nums text-[#94A3B8]">
          {query.data ? `${query.data.total} players` : 'Loading...'}
        </span>
      </div>

      <div className="grid gap-2 rounded-xl border border-[#252E42] bg-[#11151E] p-3 sm:grid-cols-4">
        <div className="relative sm:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#94A3B8]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search player or country..."
            aria-label="Search players"
            className="min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]"
          />
        </div>

        <select
          aria-label="Filter by role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="min-h-[44px] rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
        >
          <option value="">All Roles</option>
          <option value="BATTER">Batter</option>
          <option value="BOWLER">Bowler</option>
          <option value="ALL_ROUNDER">All-Rounder</option>
          <option value="WICKET_KEEPER">Wicket-Keeper</option>
        </select>

        <select
          aria-label="Filter by nationality type"
          value={overseas}
          onChange={(e) => setOverseas(e.target.value)}
          className="min-h-[44px] rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
        >
          <option value="">Indian &amp; Overseas</option>
          <option value="false">Indian Only</option>
          <option value="true">Overseas Only</option>
        </select>

        <select
          aria-label="Filter by auction status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="min-h-[44px] rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
        >
          <option value="">All Statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="SOLD">Sold</option>
          <option value="UNSOLD">Unsold</option>
        </select>
      </div>

      {query.isLoading ? (
        <SkeletonCard lines={6} />
      ) : (query.data?.items?.length ?? 0) === 0 ? (
        <EmptyState title="No matching players" description="Try clearing one or more filters." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {query.data!.items.map((p: any) => (
            <Link
              key={p.playerSeasonId}
              href={`/players/${p.playerId}`}
              className="rounded-xl border border-[#252E42] bg-[#11151E] p-4 transition hover:border-[#00E5FF]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#F8FAFC]">{p.name}</h2>
                  <p className="text-xs text-[#94A3B8]">
                    {p.nationality} • {p.role.replace('_', ' ')}
                  </p>
                </div>
                <span className="rounded bg-[#181E2B] px-2 py-0.5 text-xs font-bold tabular-nums text-[#00E5FF]">
                  {formatLakhs(p.basePriceLakhs)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-[#94A3B8]">{p.capped ? 'Capped' : 'Uncapped'}</span>
                <span
                  className={`font-semibold ${
                    p.status === 'SOLD'
                      ? 'text-emerald-300'
                      : p.status === 'UNSOLD'
                        ? 'text-rose-300'
                        : 'text-[#F8FAFC]'
                  }`}
                >
                  {p.sale ? `SOLD ${p.sale.franchiseCode} (${formatLakhs(p.sale.priceLakhs)})` : p.status}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
