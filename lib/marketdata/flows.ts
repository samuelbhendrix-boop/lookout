import { isKnownCarrier, mainCarrier, planHistories } from "./inplay";

/**
 * Wins and losses: employer accounts whose medical carrier in one Form 5500 filing differs from the carrier in the
 * next year's. Same reading of "the carrier" as Accounts in play (most premium, then most people), so the two agree.
 * Covers fully insured plans that file Schedule A (generally 100+ participants). A move to self-funding, or a plan
 * that stops filing, is not a win or a loss here.
 */
export type Move = { ein: string; sponsor: string; city: string | null; state: string; year: number; from: string; to: string; lives: number };
export type CarrierFlow = { carrier: string; start: number; kept: number; lost: number; won: number; livesLost: number; livesWon: number };
export const SIZES = { all: "All sizes", s: "100–249", m: "250–999", l: "1,000+" } as const;
export type SizeKey = keyof typeof SIZES;
const inSize = (n: number, k: SizeKey) => k === "all" || (k === "s" ? n < 250 : k === "m" ? n >= 250 && n < 1000 : n >= 1000);

export async function accountFlows(f: { state?: string | null; year?: number | null; size?: SizeKey }) {
  const H = await planHistories(f.state && /^[A-Z]{2}$/.test(f.state) ? f.state : null);
  const size = f.size ?? "all";
  const flows = new Map<string, CarrierFlow>();
  const get = (c: string) => flows.get(c) ?? flows.set(c, { carrier: c, start: 0, kept: 0, lost: 0, won: 0, livesLost: 0, livesWon: 0 }).get(c)!;
  const moves: Move[] = [];
  const years = new Set<number>();
  for (const { meta, years: ys } of H.values()) {
    const list = [...ys].sort((a, b) => a.year - b.year);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1];
      if (b.year !== a.year + 1) continue;
      const from = mainCarrier(a), to = mainCarrier(b);
      if (!from || !to) continue;
      years.add(b.year);
      if (f.year && b.year !== f.year) continue;
      const lives = b.participants ?? a.participants ?? meta.participants ?? 0;
      if (!inSize(lives, size)) continue;
      const x = get(from);
      x.start++;
      if (from === to) { x.kept++; continue; }
      x.lost++; x.livesLost += lives;
      const y = get(to); y.won++; y.livesWon += lives;
      moves.push({ ein: meta.ein, sponsor: meta.sponsor, city: meta.city, state: meta.state, year: b.year, from, to, lives });
    }
  }
  const carriers = [...flows.values()].filter((c) => isKnownCarrier(c.carrier) && c.start + c.won >= 5).sort((a, b) => b.start - a.start);
  moves.sort((a, b) => b.lives - a.lives);
  const total = [...flows.values()].reduce((t, c) => ({ start: t.start + c.start, lost: t.lost + c.lost }), { start: 0, lost: 0 });
  return { carriers, moves, years: [...years].sort(), total };
}

/** Who a carrier lost accounts to and won them from, most accounts first. */
export function pairs(moves: Move[], carrier: string) {
  const tally = (key: "from" | "to", match: "from" | "to") => {
    const m = new Map<string, { n: number; lives: number }>();
    for (const x of moves) if (x[match] === carrier) { const k = x[key], v = m.get(k) ?? { n: 0, lives: 0 }; v.n++; v.lives += x.lives; m.set(k, v); }
    return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.n - a.n || b.lives - a.lives);
  };
  return { lostTo: tally("to", "from"), wonFrom: tally("from", "to") };
}
