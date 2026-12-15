import Link from 'next/link';
import { Sliders, ArrowLeft } from 'lucide-react';

export default function SimulatePlaceholderPage() {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-[#252E42] bg-[#11151E] p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#181E2B] text-[#00E5FF]">
        <Sliders className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-3xl font-extrabold text-[#F8FAFC]">
        AUCTION SIMULATOR (PHASE 2)
      </h1>
      <p className="mt-2 text-sm text-[#94A3B8]">
        The 9-agent AI simulator, seeded PRNG rooms, and constraint-solved Best XI results are
        scheduled for Phase 2 once Phase 1 Live Auction &amp; Player/Franchise acceptance criteria
        pass.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/live"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-[#00E5FF] px-5 py-2.5 text-sm font-bold text-[#090B10]"
        >
          Go to Live Auction
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-[#252E42] bg-[#181E2B] px-5 py-2.5 text-sm font-semibold text-[#F8FAFC]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back Home
        </Link>
      </div>
    </div>
  );
}
