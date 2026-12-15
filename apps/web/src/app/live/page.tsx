'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { apiFetch, WS_URL } from '@/lib/api';
import { formatLakhs } from '@ipl/shared';
import {
  ActivityFeed,
  BidTicker,
  EmptyState,
  FranchiseChip,
  PlayerCard,
  SetProgress,
  SkeletonCard,
} from '@/components/AuctionWidgets';
import { ConnectionBadge } from '@/components/BroadcastBadges';

export default function LiveAuctionPage() {
  const queryClient = useQueryClient();
  const [connStatus, setConnStatus] = useState<'connected' | 'reconnecting' | 'offline' | 'paused'>(
    'reconnecting',
  );
  const [mobileTab, setMobileTab] = useState<'now' | 'squads' | 'feed'>('now');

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

  useEffect(() => {
    if (!auctionId) return;

    const socket = io(WS_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      setConnStatus('connected');
      socket.emit('join:auction', auctionId);
    });

    socket.on('disconnect', () => {
      setConnStatus('reconnecting');
    });

    socket.on('connect_error', () => {
      setConnStatus('offline');
    });

    socket.on('auction:event', () => {
      queryClient.invalidateQueries({ queryKey: ['live-snapshot', auctionId] });
    });

    return () => {
      socket.emit('leave:auction', auctionId);
      socket.disconnect();
    };
  }, [auctionId, queryClient]);

  if (activeQuery.isLoading || snapshotQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCard lines={4} />
        <SkeletonCard lines={6} />
      </div>
    );
  }

  if (snapshotQuery.isError || !snapshotQuery.data) {
    return (
      <EmptyState
        title="Live Auction Unavailable"
        description="Could not load the active auction snapshot. Check API connectivity and try again."
      />
    );
  }

  const snap = snapshotQuery.data;
  const lot = snap.currentLot;
  const highBidder = lot?.highBidderFranchiseSeasonId
    ? snap.franchises.find((f: any) => f.franchiseSeasonId === lot.highBidderFranchiseSeasonId)
    : null;
  const effectiveStatus = snap.status === 'PAUSED' ? 'paused' : connStatus;

  return (
    <div className="space-y-4">
      {/* Sticky Mobile / Top Header */}
      <div className="sticky top-[61px] z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#252E42] bg-[#090B10]/95 px-3 py-2.5 backdrop-blur">
        <div>
          <h1 className="font-display text-xl font-extrabold tracking-wide text-[#F8FAFC]">
            {snap.seasonName}
          </h1>
          <p className="text-xs text-[#94A3B8]">
            Status: {snap.status} • Seq #{snap.seq}
          </p>
        </div>
        <ConnectionBadge status={effectiveStatus} />
      </div>

      {/* Desktop 3-Column Layout / Mobile Tabbed Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left/Center: Current Player & Bid Ticker */}
        <div
          className={`space-y-4 lg:col-span-7 ${
            mobileTab === 'now' ? 'block' : 'hidden lg:block'
          }`}
        >
          <SetProgress sets={snap.sets} currentSetId={snap.currentSetId} />

          {lot ? (
            <>
              <PlayerCard
                name={lot.playerName}
                nationality={lot.nationality}
                role={lot.role}
                isOverseas={lot.isOverseas}
                capped={lot.capped}
                basePriceLakhs={lot.basePriceLakhs}
                battingStyle={lot.battingStyle}
                bowlingStyle={lot.bowlingStyle}
                setName={lot.setName}
                status={lot.status}
              />
              <BidTicker
                highBidLakhs={lot.highBidLakhs}
                basePriceLakhs={lot.basePriceLakhs}
                highBidderCode={highBidder?.code ?? null}
                source={lot.bidHistory[lot.bidHistory.length - 1]?.source ?? 'MANUAL'}
              />

              {/* Bid Timeline */}
              <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
                <h2 className="font-display text-lg font-bold text-[#F8FAFC]">BID TIMELINE</h2>
                {lot.bidHistory.length === 0 ? (
                  <p className="mt-2 text-sm text-[#94A3B8]">No bids placed on this lot yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {[...lot.bidHistory].reverse().map((b: any) => (
                      <li
                        key={b.seq}
                        className="flex items-center justify-between rounded bg-[#181E2B] px-3 py-1.5 text-sm"
                      >
                        <span className="font-semibold text-[#F8FAFC]">{b.franchiseCode}</span>
                        <span className="font-display text-base font-bold tabular-nums text-[#00E5FF]">
                          {formatLakhs(b.amountLakhs)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              title="No Active Lot"
              description="The auctioneer has not activated the next player lot yet."
            />
          )}

          {/* Upcoming Lots */}
          <div className="rounded-xl border border-[#252E42] bg-[#11151E] p-4">
            <h2 className="font-display text-lg font-bold text-[#F8FAFC]">UPCOMING PLAYERS</h2>
            <ul className="mt-2 divide-y divide-[#252E42]">
              {snap.upcomingLots.slice(0, 8).map((u: any) => (
                <li key={u.lotId} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-medium text-[#F8FAFC]">{u.playerName}</span>
                    <span className="ml-2 text-xs text-[#94A3B8]">
                      {u.setName} • {u.role.replace('_', ' ')}
                    </span>
                  </div>
                  <span className="tabular-nums text-xs font-semibold text-[#00E5FF]">
                    {formatLakhs(u.basePriceLakhs)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right Column 1: 10 Franchise Purse Chips */}
        <div
          className={`space-y-3 lg:col-span-3 ${
            mobileTab === 'squads' ? 'block' : 'hidden lg:block'
          }`}
        >
          <h2 className="font-display text-lg font-bold text-[#F8FAFC]">FRANCHISE PURSES</h2>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {snap.franchises.map((f: any) => (
              <FranchiseChip
                key={f.franchiseSeasonId}
                code={f.code}
                primaryColor={f.primaryColor}
                remainingLakhs={f.purseRemainingLakhs}
                squadCount={f.squadCount}
                squadMax={snap.rules.squadMax.value}
                overseasCount={f.overseasCount}
                overseasMax={snap.rules.overseasMax.value}
                isLeading={highBidder?.franchiseSeasonId === f.franchiseSeasonId}
              />
            ))}
          </div>
        </div>

        {/* Right Column 2: Activity Feed & Recent Sales */}
        <div
          className={`space-y-4 lg:col-span-2 ${
            mobileTab === 'feed' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div>
            <h2 className="mb-2 font-display text-lg font-bold text-[#F8FAFC]">ACTIVITY FEED</h2>
            <ActivityFeed events={snap.recentEvents} />
          </div>
        </div>
      </div>

      {/* Mobile 360px Bottom Tab Bar */}
      <nav
        aria-label="Live auction sections"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-3 border-t border-[#252E42] bg-[#090B10]/95 backdrop-blur lg:hidden"
      >
        {(['now', 'squads', 'feed'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`min-h-[48px] text-xs font-bold uppercase tracking-wider ${
              mobileTab === tab ? 'text-[#00E5FF]' : 'text-[#94A3B8]'
            }`}
          >
            {tab}
          </button>
        ))}
      </nav>
    </div>
  );
}
