'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { EmptyState, SkeletonCard } from '@/components/AuctionWidgets';

function getNextBid(base: number, current: number | null, slabs: Array<{ upToLakhs: number | null; incrementLakhs: number }>) {
  if (current === null) return base;
  for (const s of slabs) {
    if (s.upToLakhs === null || current < s.upToLakhs) return current + s.incrementLakhs;
  }
  return current + (slabs[slabs.length - 1]?.incrementLakhs ?? 25);
}

export default function AdminConsolePage() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [source, setSource] = useState<'MANUAL' | 'VERIFIED'>('MANUAL');
  const [corrEventId, setCorrEventId] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [importJson, setImportJson] = useState('');
  const [importResult, setImportResult] = useState<any>(null);

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: { id: string; name: string; role: string } | null }>('/api/v1/auth/me'),
  });

  const activeQuery = useQuery({
    queryKey: ['live-active'],
    queryFn: () => apiFetch<{ auction: { id: string } | null }>('/api/v1/live/active'),
  });

  const auctionId = activeQuery.data?.auction?.id;

  const snapshotQuery = useQuery({
    queryKey: ['live-snapshot', auctionId],
    enabled: Boolean(auctionId),
    queryFn: () => apiFetch<any>(`/api/v1/live/${auctionId}/snapshot`),
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit', auctionId],
    enabled: Boolean(auctionId && meQuery.data?.user && ['ADMIN', 'SUPERADMIN'].includes(meQuery.data.user.role)),
    queryFn: () => apiFetch<{ events: any[] }>(`/api/v1/admin/auctions/${auctionId}/audit`),
  });

  const snap = snapshotQuery.data;
  const lot = snap?.currentLot;
  const nextBidLakhs = lot
    ? getNextBid(lot.basePriceLakhs, lot.highBidLakhs, snap.rules.incrementSlabs.slabs)
    : null;

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['live-snapshot', auctionId] });
    queryClient.invalidateQueries({ queryKey: ['admin-audit', auctionId] });
  };

  const runAction = async (fn: () => Promise<any>, label: string) => {
    setActionMsg(null);
    try {
      await fn();
      setActionMsg(`${label} succeeded`);
      refreshAll();
    } catch (err: any) {
      setActionMsg(`Error: ${err.message}`);
    }
  };

  // Keyboard shortcuts: S = Sell, U = Unsold, P = Pause/Resume
  useEffect(() => {
    if (!snap || !auctionId) return;
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key.toLowerCase() === 's' && lot && lot.highBidLakhs !== null) {
        runAction(
          () =>
            apiFetch(`/api/v1/admin/auctions/${auctionId}/sell`, {
              method: 'POST',
              body: JSON.stringify({
                lotId: lot.lotId,
                idempotencyKey: `sell-${lot.lotId}-${snap.seq}`,
                expectedSeq: snap.seq,
                source,
              }),
            }),
          'Sell Lot',
        );
      } else if (e.key.toLowerCase() === 'u' && lot && lot.highBidLakhs === null) {
        runAction(
          () =>
            apiFetch(`/api/v1/admin/auctions/${auctionId}/unsold`, {
              method: 'POST',
              body: JSON.stringify({
                lotId: lot.lotId,
                idempotencyKey: `unsold-${lot.lotId}-${snap.seq}`,
                expectedSeq: snap.seq,
                source,
              }),
            }),
          'Mark Unsold',
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snap, lot, auctionId, source]);

  if (meQuery.isLoading) return <SkeletonCard lines={4} />;

  const user = meQuery.data?.user;
  if (!user || !['ADMIN', 'SUPERADMIN'].includes(user.role)) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[#252E42] bg-[#11151E] p-6">
        <h1 className="font-display text-2xl font-extrabold text-[#F8FAFC]">ADMIN CONSOLE LOGIN</h1>
        <p className="mt-1 text-xs text-[#94A3B8]">
          Requires an ADMIN or SUPERADMIN session cookie.
        </p>
        <form
          className="mt-4 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setAuthError(null);
            try {
              await apiFetch('/api/v1/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
              });
              queryClient.invalidateQueries({ queryKey: ['auth-me'] });
            } catch (err: any) {
              setAuthError(err.message);
            }
          }}
        >
          <input
            type="email"
            required
            placeholder="Admin email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-sm text-[#F8FAFC]"
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button
            type="submit"
            className="min-h-[48px] w-full rounded-lg bg-[#00E5FF] font-bold text-[#090B10]"
          >
            Sign In
          </button>
        </form>
      </div>
    );
  }

  if (!snap) {
    return <EmptyState title="No Active Auction" description="Seed an auction first." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#F8FAFC]">ADMIN LIVE CONSOLE</h1>
          <p className="text-xs text-[#94A3B8]">
            Signed in as {user.name} ({user.role}) • Shortcuts: S (Sell), U (Unsold)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Event source"
            value={source}
            onChange={(e) => setSource(e.target.value as any)}
            className="min-h-[40px] rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-xs font-semibold text-[#F8FAFC]"
          >
            <option value="MANUAL">Source: MANUAL</option>
            <option value="VERIFIED">Source: VERIFIED</option>
          </select>
          <button
            type="button"
            onClick={() =>
              runAction(
                () =>
                  apiFetch(
                    `/api/v1/admin/auctions/${auctionId}/${snap.status === 'PAUSED' ? 'resume' : 'pause'}`,
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        idempotencyKey: `toggle-${snap.seq}`,
                        expectedSeq: snap.seq,
                      }),
                    },
                  ),
                snap.status === 'PAUSED' ? 'Resume' : 'Pause',
              )
            }
            className="min-h-[40px] rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-xs font-semibold text-[#F8FAFC]"
          >
            {snap.status === 'PAUSED' ? 'Resume Auction' : 'Pause Auction'}
          </button>
        </div>
      </div>

      {actionMsg && (
        <div role="status" className="rounded-lg border border-[#00E5FF]/40 bg-[#181E2B] px-4 py-2 text-xs">
          {actionMsg}
        </div>
      )}

      {/* Lot Controls */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#F8FAFC]">CURRENT LOT &amp; BIDDING</h2>
          {lot ? (
            <>
              <div className="rounded-lg bg-[#181E2B] p-3">
                <div className="font-display text-2xl font-bold text-[#F8FAFC]">{lot.playerName}</div>
                <div className="text-xs text-[#94A3B8]">
                  Current: {lot.highBidLakhs ? formatLakhs(lot.highBidLakhs) : 'No bids'} • Next
                  Legal: {nextBidLakhs ? formatLakhs(nextBidLakhs) : '—'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {snap.franchises.map((f: any) => (
                  <button
                    key={f.franchiseSeasonId}
                    type="button"
                    disabled={lot.highBidderFranchiseSeasonId === f.franchiseSeasonId}
                    onClick={() =>
                      runAction(
                        () =>
                          apiFetch(`/api/v1/admin/auctions/${auctionId}/bids`, {
                            method: 'POST',
                            body: JSON.stringify({
                              lotId: lot.lotId,
                              franchiseSeasonId: f.franchiseSeasonId,
                              amountLakhs: nextBidLakhs,
                              idempotencyKey: `bid-${lot.lotId}-${f.franchiseSeasonId}-${nextBidLakhs}-${snap.seq}`,
                              expectedSeq: snap.seq,
                              source,
                            }),
                          }),
                        `Bid ${f.code} ${formatLakhs(nextBidLakhs!)}`,
                      )
                    }
                    className="min-h-[48px] rounded-lg border border-[#252E42] bg-[#181E2B] px-2 text-xs font-bold text-[#F8FAFC] hover:border-[#00E5FF] disabled:opacity-40"
                  >
                    {f.code}
                  </button>
                ))}
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={lot.highBidLakhs === null}
                  onClick={() =>
                    runAction(
                      () =>
                        apiFetch(`/api/v1/admin/auctions/${auctionId}/sell`, {
                          method: 'POST',
                          body: JSON.stringify({
                            lotId: lot.lotId,
                            idempotencyKey: `sell-${lot.lotId}-${snap.seq}`,
                            expectedSeq: snap.seq,
                            source,
                          }),
                        }),
                      'Sell Lot',
                    )
                  }
                  className="min-h-[48px] flex-1 rounded-lg bg-emerald-500 font-bold text-[#090B10] disabled:opacity-40"
                >
                  SELL (S)
                </button>
                <button
                  type="button"
                  disabled={lot.highBidLakhs !== null}
                  onClick={() =>
                    runAction(
                      () =>
                        apiFetch(`/api/v1/admin/auctions/${auctionId}/unsold`, {
                          method: 'POST',
                          body: JSON.stringify({
                            lotId: lot.lotId,
                            idempotencyKey: `unsold-${lot.lotId}-${snap.seq}`,
                            expectedSeq: snap.seq,
                            source,
                          }),
                        }),
                      'Mark Unsold',
                    )
                  }
                  className="min-h-[48px] flex-1 rounded-lg bg-rose-500 font-bold text-[#F8FAFC] disabled:opacity-40"
                >
                  UNSOLD (U)
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-[#94A3B8]">Select a pending lot to activate:</p>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {snap.upcomingLots.map((u: any) => (
                  <button
                    key={u.lotId}
                    type="button"
                    onClick={() =>
                      runAction(
                        () =>
                          apiFetch(`/api/v1/admin/auctions/${auctionId}/lots/${u.lotId}/activate`, {
                            method: 'POST',
                            body: JSON.stringify({
                              idempotencyKey: `act-${u.lotId}-${snap.seq}`,
                              expectedSeq: snap.seq,
                              source,
                            }),
                          }),
                        `Activate ${u.playerName}`,
                      )
                    }
                    className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-left text-xs hover:border-[#00E5FF]"
                  >
                    <span className="font-semibold text-[#F8FAFC]">
                      {u.playerName} ({u.setName})
                    </span>
                    <span className="tabular-nums text-[#00E5FF]">{formatLakhs(u.basePriceLakhs)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Audit Log & Corrections */}
        <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#F8FAFC]">CORRECTIONS &amp; AUDIT LOG</h2>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              placeholder="Target Event ID"
              value={corrEventId}
              onChange={(e) => setCorrEventId(e.target.value)}
              className="min-h-[40px] flex-1 rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-xs text-[#F8FAFC]"
            />
            <input
              type="text"
              placeholder="Correction reason (required)"
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              className="min-h-[40px] flex-1 rounded-lg border border-[#252E42] bg-[#181E2B] px-3 text-xs text-[#F8FAFC]"
            />
            <button
              type="button"
              onClick={() =>
                runAction(
                  () =>
                    apiFetch(`/api/v1/admin/events/${corrEventId}/correct`, {
                      method: 'POST',
                      body: JSON.stringify({
                        reason: corrReason,
                        kind: 'NOTE_ONLY',
                        idempotencyKey: `corr-${corrEventId}-${Date.now()}`,
                      }),
                    }),
                  'Append Correction',
                )
              }
              className="min-h-[40px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-[#090B10]"
            >
              Correct
            </button>
          </div>

          <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
            {(auditQuery.data?.events ?? []).map((ev: any) => (
              <li key={ev.id} className="rounded bg-[#181E2B] px-3 py-2">
                <span className="font-mono text-[#00E5FF]">#{ev.seq}</span> {ev.type} •{' '}
                <span className="text-[#94A3B8]">{ev.id}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* JSON Import with Dry Run */}
      <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4 space-y-3">
        <h2 className="font-display text-xl font-bold text-[#F8FAFC]">PLAYER IMPORT (DRY RUN / COMMIT)</h2>
        <textarea
          rows={4}
          value={importJson}
          onChange={(e) => setImportJson(e.target.value)}
          placeholder='[{"name":"Sample Player","nationality":"India","role":"BATTER","basePriceLakhs":50,"capped":true,"sourceUrl":"https://www.iplt20.com"}]'
          className="w-full rounded-lg border border-[#252E42] bg-[#181E2B] p-3 font-mono text-xs text-[#F8FAFC]"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              const players = JSON.parse(importJson || '[]');
              const res = await apiFetch('/api/v1/admin/import/players', {
                method: 'POST',
                body: JSON.stringify({ seasonYear: 2027, dryRun: true, players }),
              });
              setImportResult(res);
            }}
            className="min-h-[40px] rounded-lg border border-[#252E42] bg-[#181E2B] px-4 text-xs font-semibold text-[#F8FAFC]"
          >
            Dry Run
          </button>
          <button
            type="button"
            onClick={async () => {
              const players = JSON.parse(importJson || '[]');
              const res = await apiFetch('/api/v1/admin/import/players', {
                method: 'POST',
                body: JSON.stringify({ seasonYear: 2027, dryRun: false, players }),
              });
              setImportResult(res);
            }}
            className="min-h-[40px] rounded-lg bg-[#00E5FF] px-4 text-xs font-bold text-[#090B10]"
          >
            Commit Import
          </button>
        </div>
        {importResult && (
          <pre className="overflow-x-auto rounded bg-[#090B10] p-3 text-xs text-[#94A3B8]">
            {JSON.stringify(importResult, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
