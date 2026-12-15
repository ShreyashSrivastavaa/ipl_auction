'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gavel, Users, Shield, Radio, Sliders, Wrench } from 'lucide-react';

const LINKS = [
  { href: '/', label: 'Home', icon: Radio },
  { href: '/live', label: 'Live', icon: Gavel },
  { href: '/franchises', label: 'Franchises', icon: Shield },
  { href: '/players', label: 'Players', icon: Users },
  { href: '/simulate', label: 'Simulate', icon: Sliders },
  { href: '/admin', label: 'Admin', icon: Wrench },
];

export function TopNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-[#252E42] bg-[#090B10]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 font-display text-xl font-extrabold tracking-wide text-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded bg-[#00E5FF] text-[#090B10]">
            IX
          </span>
          <span className="hidden xs:inline sm:inline">IPL AUCTION</span>
        </Link>

        <nav aria-label="Primary navigation" className="flex items-center gap-1 overflow-x-auto">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] sm:text-sm ${
                  active
                    ? 'bg-[#181E2B] text-[#00E5FF] border border-[#00E5FF]/40'
                    : 'text-[#94A3B8] hover:bg-[#11151E] hover:text-[#F8FAFC]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
