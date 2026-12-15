'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatLakhs } from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import { SkeletonCard } from '@/components/AuctionWidgets';

export default function FranchisesPage() {
  const query = useQuery({
    queryKey: ['franchises'],
    queryFn: () => apiFetch<{ franchises: any[] }>('/api/v1/franchises'),
  });

  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-extrabold tracking-wide text-[#F8FAFC]">
        FRANCHISE WAR ROOMS
      </h1>
      {query.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <SkeletonCard key={i} lines={3} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {(query.data?.franchises ?? []).map((f: any) => (
            <Link
              key={f.code}
              href={`/franchises/${f.code}`}
              className="rounded-xl border border-[#252E42] bg-[#11151E] p-4 transition hover:border-[#00E5FF]"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-4 w-4 rounded-full"
                  style={{ backgroundColor: f.primaryColor }}
                  aria-hidden="true"
                />
                <span className="font-display text-2xl font-bold text-[#F8FAFC]">{f.code}</span>
              </div>
              <p className="mt-1 text-xs text-[#94A3B8]">{f.name}</p>
              {f.seasonState && (
                <div className="mt-4 space-y-1 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#94A3B8]">Remaining</span>
                    <span className="font-bold text-[#00E5FF]">
                      {formatLakhs(f.seasonState.remainingLakhs)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94A3B8]">Max Bid</span>
                    <span className="text-[#F8FAFC]">{formatLakhs(f.seasonState.maxBidLakhs)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94A3B8]">Squad / OS</span>
                    <span className="text-[#F8FAFC]">
                      {f.seasonState.squadCount} / {f.seasonState.overseasCount} OS
                    </span>
                  </div>
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
