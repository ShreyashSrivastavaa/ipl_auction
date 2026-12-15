'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Sliders, Play } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { SkeletonCard } from '@/components/AuctionWidgets';

export default function SimulateWizardPage() {
  const router = useRouter();
  const [seasonId, setSeasonId] = useState<number>(1);
  const [franchiseId, setFranchiseId] = useState<number>(1);
  const [seedInput, setSeedInput] = useState<string>('');
  const [maxLots, setMaxLots] = useState<number>(40);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const seasonsQuery = useQuery({
    queryKey: ['seasons'],
    queryFn: () => apiFetch<{ seasons: Array<{ id: number; year: number; name: string }> }>('/api/v1/seasons'),
  });

  const franchisesQuery = useQuery({
    queryKey: ['franchises'],
    queryFn: () => apiFetch<{ franchises: Array<{ id: number; code: string; name: string }> }>('/api/v1/franchises'),
  });

  if (seasonsQuery.isLoading || franchisesQuery.isLoading) {
    return <SkeletonCard lines={5} />;
  }

  const seasons = seasonsQuery.data?.seasons ?? [];
  const franchises = franchisesQuery.data?.franchises ?? [];

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const selectedSeasonId = seasons.find((s) => s.id === seasonId)?.id ?? seasons[0]?.id;
      const selectedFranchiseId =
        franchises.find((f) => f.id === franchiseId)?.id ?? franchises[0]?.id;
      if (!selectedSeasonId || !selectedFranchiseId) {
        throw new Error('Seed seasons and franchises first.');
      }
      const sim = await apiFetch<{ id: string }>('/api/v1/sim', {
        method: 'POST',
        body: JSON.stringify({
          seasonId: selectedSeasonId,
          franchiseId: selectedFranchiseId,
          maxLots,
          ...(seedInput.trim() ? { seed: Number(seedInput) } : {}),
        }),
      });
      router.push(`/simulate/room/${sim.id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-2xl border border-[#252E42] bg-[#11151E] p-6">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#00E5FF]">
          <Sliders className="h-4 w-4" aria-hidden="true" />
          Simulation Mode
        </div>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-[#F8FAFC]">
          START MOCK AUCTION
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Bid against nine transparent AI war rooms using deterministic seeded rules. Guests can
          simulate with no sign-up.
        </p>

        <form onSubmit={handleStart} className="mt-6 space-y-4">
          <div>
            <label htmlFor="sim-season" className="block text-xs font-semibold text-[#94A3B8]">
              Season
            </label>
            <select
              id="sim-season"
              value={seasonId}
              onChange={(e) => setSeasonId(Number(e.target.value))}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
            >
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.year})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-franchise" className="block text-xs font-semibold text-[#94A3B8]">
              Your Franchise
            </label>
            <select
              id="sim-franchise"
              value={franchiseId}
              onChange={(e) => setFranchiseId(Number(e.target.value))}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
            >
              {franchises.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sim-lots" className="block text-xs font-semibold text-[#94A3B8]">
                Pool Size (Lots)
              </label>
              <select
                id="sim-lots"
                value={maxLots}
                onChange={(e) => setMaxLots(Number(e.target.value))}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
              >
                <option value={25}>Quick (25 players)</option>
                <option value={40}>Standard (40 players)</option>
                <option value={100}>Extended (100 players)</option>
                <option value={282}>Full Shortlist (282 players)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-seed" className="block text-xs font-semibold text-[#94A3B8]">
                Seed (Optional, for reproducible runs)
              </label>
              <input
                id="sim-seed"
                type="number"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="Random seed"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
              />
            </div>
          </div>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#00E5FF] font-bold text-[#090B10] disabled:opacity-50"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Starting Room...' : 'Enter Simulation Room'}
          </button>
        </form>
      </div>
    </div>
  );
}
