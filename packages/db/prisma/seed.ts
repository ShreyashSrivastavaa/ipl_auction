import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient, Role, PlayerStatus } from '@prisma/client';
import { RuleConfigSchema } from '@ipl/shared';

const prisma = new PrismaClient();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const FRANCHISES = [
  { code: 'CSK', name: 'Chennai Super Kings', primaryColor: '#FACC15', secondaryColor: '#1D4ED8' },
  { code: 'MI', name: 'Mumbai Indians', primaryColor: '#2563EB', secondaryColor: '#F59E0B' },
  { code: 'RCB', name: 'Royal Challengers Bengaluru', primaryColor: '#DC2626', secondaryColor: '#111827' },
  { code: 'KKR', name: 'Kolkata Knight Riders', primaryColor: '#7C3AED', secondaryColor: '#FBBF24' },
  { code: 'SRH', name: 'Sunrisers Hyderabad', primaryColor: '#EA580C', secondaryColor: '#18181B' },
  { code: 'RR', name: 'Rajasthan Royals', primaryColor: '#EC4899', secondaryColor: '#1E3A8A' },
  { code: 'DC', name: 'Delhi Capitals', primaryColor: '#1D4ED8', secondaryColor: '#EF4444' },
  { code: 'PBKS', name: 'Punjab Kings', primaryColor: '#E11D48', secondaryColor: '#CBD5E1' },
  { code: 'GT', name: 'Gujarat Titans', primaryColor: '#0F172A', secondaryColor: '#38BDF8' },
  { code: 'LSG', name: 'Lucknow Super Giants', primaryColor: '#0284C7', secondaryColor: '#F97316' },
] as const;

interface RawShortlistPlayer {
  id: string;
  sr: number;
  setNo: number;
  setCode: string;
  fullName: string;
  country: string;
  dobISO: string | null;
  specialism: string;
  battingStyle: string | null;
  bowlingStyle: string | null;
  iplAppearances: number | null;
  status: string;
  basePriceLakh: number;
}

function mapRole(specialism: string): Role {
  switch (specialism.toUpperCase()) {
    case 'BATTER':
      return Role.BATTER;
    case 'BOWLER':
      return Role.BOWLER;
    case 'ALL-ROUNDER':
      return Role.ALL_ROUNDER;
    case 'WICKETKEEPER':
      return Role.WICKET_KEEPER;
    default:
      return Role.ALL_ROUNDER;
  }
}

export async function seedDatabase() {
  const shortlistPath = path.resolve(__dirname, 'seeds', 'ipl2027-shortlist.json');
  const raw = JSON.parse(fs.readFileSync(shortlistPath, 'utf8')) as {
    sourceUrl: string;
    players: RawShortlistPlayer[];
  };

  // Build ordered unique sets from the 282-player shortlist
  const setsMap = new Map<number, { name: string; round: number; type: 'MARQUEE' | 'CAPPED' | 'UNCAPPED' }>();
  for (const p of raw.players) {
    if (!setsMap.has(p.setNo)) {
      const isUncapped = p.setCode.startsWith('U');
      const isMarquee = p.setNo <= 2;
      setsMap.set(p.setNo, {
        name: p.setCode,
        round: 1,
        type: isMarquee ? 'MARQUEE' : isUncapped ? 'UNCAPPED' : 'CAPPED',
      });
    }
  }
  const orderedSets = [...setsMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, s]) => s);

  const rules = RuleConfigSchema.parse({
    auctionType: {
      value: 'MINI',
      sourceUrl: 'https://www.iplt20.com/news/4114/tata-ipl-2025-player-auction-list-announced',
    },
    purseStartLakhs: {
      value: 12000,
      sourceUrl: 'https://www.crictracker.com/cricket-appeal/how-does-the-ipl-auction-work-key-points-to-note-before-ipl-2027-mini-auction',
    },
    squadMin: {
      value: 18,
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
    squadMax: {
      value: 25,
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
    overseasMax: {
      value: 8,
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
    minimumBasePriceLakhs: {
      value: 30,
      sourceUrl: raw.sourceUrl,
    },
    incrementSlabs: {
      slabs: [
        { upToLakhs: 100, incrementLakhs: 5 },
        { upToLakhs: 200, incrementLakhs: 10 },
        { upToLakhs: 500, incrementLakhs: 20 },
        { upToLakhs: null, incrementLakhs: 25 },
      ],
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
    setOrder: {
      sets: orderedSets,
      sourceUrl: raw.sourceUrl,
    },
    acceleratedRound: {
      enabled: true,
      startAfterSetOrder: 10,
      maxNominationsPerFranchise: 5,
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
    unsoldRound: {
      enabled: true,
      basePriceDiscountFactor: 1,
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
    retentionRules: {
      enabled: false,
      maxRetentions: 0,
      maxCapped: 0,
      maxUncapped: 0,
      topRetentionSlabLakhs: 1800,
      slabsLakhs: [],
      rtmEnabled: false,
      maxRtm: 0,
      sourceUrl: 'https://www.crictracker.com/cricket-appeal/how-does-the-ipl-auction-work-key-points-to-note-before-ipl-2027-mini-auction',
    },
    overseasFeeCap: {
      enabled: true,
      topRetentionSlabLakhs: 1800,
      previousMegaAuctionHighestLakhs: 2700,
      sourceUrl: 'https://www.crictracker.com/cricket-appeal/how-does-the-ipl-auction-work-key-points-to-note-before-ipl-2027-mini-auction',
    },
    timers: {
      bidClockSeconds: 10,
      resetOnBidSeconds: 5,
      disconnectGraceSeconds: 30,
      sourceUrl: 'https://www.iplt20.com/about/code-of-conduct',
    },
  });

  const season = await prisma.season.upsert({
    where: { year: 2027 },
    update: {
      name: 'TATA IPL 2027 Mini Auction',
      rules,
      rulesSourceUrl: raw.sourceUrl,
    },
    create: {
      year: 2027,
      name: 'TATA IPL 2027 Mini Auction',
      rules,
      rulesSourceUrl: raw.sourceUrl,
    },
  });

  const franchiseSeasonMap = new Map<string, number>();
  for (const f of FRANCHISES) {
    const franchise = await prisma.franchise.upsert({
      where: { code: f.code },
      update: {
        name: f.name,
        primaryColor: f.primaryColor,
        secondaryColor: f.secondaryColor,
      },
      create: f,
    });
    const fsRow = await prisma.franchiseSeason.upsert({
      where: {
        franchiseId_seasonId: {
          franchiseId: franchise.id,
          seasonId: season.id,
        },
      },
      update: {
        purseStartLakhs: rules.purseStartLakhs.value,
      },
      create: {
        franchiseId: franchise.id,
        seasonId: season.id,
        purseStartLakhs: rules.purseStartLakhs.value,
      },
    });
    franchiseSeasonMap.set(f.code, fsRow.id);
  }

  // Upsert all 282 players & PlayerSeason rows
  const playerSeasonBySet = new Map<number, Array<{ playerSeasonId: number; sr: number }>>();
  for (const p of raw.players) {
    const existing = await prisma.player.findFirst({
      where: {
        name: p.fullName,
        nationality: p.country,
      },
    });

    const dob = p.dobISO ? new Date(`${p.dobISO}T00:00:00.000Z`) : null;
    const player = existing
      ? await prisma.player.update({
          where: { id: existing.id },
          data: {
            dob,
            battingStyle: p.battingStyle,
            bowlingStyle: p.bowlingStyle,
          },
        })
      : await prisma.player.create({
          data: {
            name: p.fullName,
            dob,
            nationality: p.country,
            battingStyle: p.battingStyle,
            bowlingStyle: p.bowlingStyle,
          },
        });

    const ps = await prisma.playerSeason.upsert({
      where: {
        playerId_seasonId: {
          playerId: player.id,
          seasonId: season.id,
        },
      },
      update: {
        role: mapRole(p.specialism),
        isOverseas: p.country.toLowerCase() !== 'india',
        capped: p.status.toLowerCase() === 'capped',
        basePriceLakhs: p.basePriceLakh,
      },
      create: {
        playerId: player.id,
        seasonId: season.id,
        role: mapRole(p.specialism),
        isOverseas: p.country.toLowerCase() !== 'india',
        capped: p.status.toLowerCase() === 'capped',
        basePriceLakhs: p.basePriceLakh,
        status: PlayerStatus.AVAILABLE,
      },
    });

    await prisma.playerStatLine.upsert({
      where: {
        playerId_seasonId: {
          playerId: player.id,
          seasonId: season.id,
        },
      },
      update: {
        matches: p.iplAppearances ?? 0,
        sourceUrl: raw.sourceUrl,
      },
      create: {
        playerId: player.id,
        seasonId: season.id,
        matches: p.iplAppearances ?? 0,
        runs: 0,
        wickets: 0,
        sourceUrl: raw.sourceUrl,
      },
    });

    const arr = playerSeasonBySet.get(p.setNo) ?? [];
    arr.push({ playerSeasonId: ps.id, sr: p.sr });
    playerSeasonBySet.set(p.setNo, arr);
  }

  // Create default LIVE auction if none exists for 2027
  const existingAuction = await prisma.auction.findFirst({
    where: { seasonId: season.id, mode: 'LIVE' },
  });

  if (!existingAuction) {
    const auction = await prisma.auction.create({
      data: {
        seasonId: season.id,
        mode: 'LIVE',
        status: 'READY',
        seq: 0,
      },
    });

    const sortedSetNos = [...setsMap.keys()].sort((a, b) => a - b);
    for (const setNo of sortedSetNos) {
      const meta = setsMap.get(setNo)!;
      const auctionSet = await prisma.auctionSet.create({
        data: {
          auctionId: auction.id,
          name: meta.name,
          order: setNo,
          round: meta.round,
        },
      });

      const items = (playerSeasonBySet.get(setNo) ?? []).sort((a, b) => a.sr - b.sr);
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        await prisma.lot.create({
          data: {
            setId: auctionSet.id,
            playerSeasonId: item.playerSeasonId,
            order: i + 1,
            status: 'PENDING',
          },
        });
      }
    }
  }

  return { seasonId: season.id, playerCount: raw.players.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  seedDatabase()
    .then((res) => {
      console.log(`Seeded season ${res.seasonId} with ${res.playerCount} shortlisted players.`);
      return prisma.$disconnect();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
