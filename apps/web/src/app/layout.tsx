import type { Metadata } from 'next';
import { Barlow_Condensed, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/Providers';
import { TopNav } from '@/components/TopNav';

const barlow = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'IPL Auction Command Centre',
  description: 'Dark broadcast-style IPL auction tracker, player database, and franchise war rooms.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${barlow.variable} ${inter.variable} ${jetbrains.variable} dark`}>
      <body className="min-h-screen bg-[#090B10] text-[#F8FAFC] antialiased">
        <Providers>
          <TopNav />
          <main className="mx-auto max-w-7xl px-3 pb-20 pt-4 sm:px-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
