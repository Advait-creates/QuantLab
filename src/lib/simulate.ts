import { mulberry32 } from "./math";
import type { Bar, MarketDataset, TickerSeries } from "./types";
import { TICKERS } from "./types";

type Regime = {
  name: string;
  days: number;
  drift: number;
  vol: number;
};

const REGIMES: Regime[] = [
  { name: "expansion", days: 420, drift: 0.00055, vol: 0.009 },
  { name: "melt-up", days: 180, drift: 0.0011, vol: 0.012 },
  { name: "shock", days: 60, drift: -0.0045, vol: 0.032 },
  { name: "repair", days: 250, drift: 0.0008, vol: 0.016 },
  { name: "range", days: 380, drift: 0.0001, vol: 0.011 },
  { name: "tightening", days: 300, drift: -0.00025, vol: 0.014 },
  { name: "recovery", days: 520, drift: 0.0006, vol: 0.01 },
];

const BETAS: Record<string, { equity: number; duration: number; gold: number; idio: number }> = {
  SPY: { equity: 1, duration: 0, gold: 0, idio: 0.15 },
  QQQ: { equity: 1.15, duration: -0.05, gold: 0, idio: 0.35 },
  IWM: { equity: 1.2, duration: 0.05, gold: 0, idio: 0.4 },
  TLT: { equity: -0.25, duration: 1, gold: 0.1, idio: 0.25 },
  GLD: { equity: 0.05, duration: 0.15, gold: 1, idio: 0.3 },
  XLK: { equity: 1.2, duration: -0.1, gold: 0, idio: 0.35 },
  XLF: { equity: 1.05, duration: 0.2, gold: 0, idio: 0.3 },
  XLE: { equity: 0.9, duration: 0.05, gold: 0.25, idio: 0.45 },
};

function nextWeekday(date: Date): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + 1);
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function gaussian(rng: () => number): number {
  const u = Math.max(rng(), 1e-12);
  const v = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function generateSimulatedDataset(
  startDate = "2018-01-02",
  endDate = "2026-12-24",
): MarketDataset {
  const rng = mulberry32(20180102);
  const dates: string[] = [];
  let cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6) {
    cursor = nextWeekday(cursor);
  }
  while (cursor <= end) {
    dates.push(iso(cursor));
    cursor = nextWeekday(cursor);
  }

  const equityShocks: number[] = [];
  const durationShocks: number[] = [];
  const goldShocks: number[] = [];
  let regimeIndex = 0;
  let regimeDay = 0;
  for (let i = 0; i < dates.length; i++) {
    const regime = REGIMES[regimeIndex];
    equityShocks.push(regime.drift + regime.vol * gaussian(rng));
    durationShocks.push(-0.15 * regime.drift + 0.008 * gaussian(rng));
    goldShocks.push(0.0001 + 0.009 * gaussian(rng));
    regimeDay++;
    if (regimeDay >= regime.days) {
      regimeIndex = (regimeIndex + 1) % REGIMES.length;
      regimeDay = 0;
    }
  }

  const tickers: Record<string, TickerSeries> = {};
  for (const ticker of TICKERS) {
    const beta = BETAS[ticker];
    let price = ticker === "SPY" ? 268 : ticker === "TLT" ? 126 : ticker === "GLD" ? 125 : 100;
    const bars: Bar[] = [];
    for (let i = 0; i < dates.length; i++) {
      const ret =
        beta.equity * equityShocks[i] +
        beta.duration * durationShocks[i] +
        beta.gold * goldShocks[i] +
        beta.idio * 0.01 * gaussian(rng);
      const open = price * (1 + 0.15 * ret);
      const close = Math.max(1, price * (1 + ret));
      const high = Math.max(open, close) * (1 + Math.abs(gaussian(rng)) * 0.004);
      const low = Math.min(open, close) * (1 - Math.abs(gaussian(rng)) * 0.004);
      const volume = Math.round(20_000_000 + rng() * 80_000_000);
      bars.push({
        date: dates[i],
        open: round4(open),
        high: round4(high),
        low: round4(low),
        close: round4(close),
        volume,
      });
      price = close;
    }
    tickers[ticker] = bars;
  }

  return {
    source: "simulated",
    sourceUrl: "",
    attribution:
      "Simulated multi-regime market series. Deterministic synthetic OHLCV generated locally; not real historical market data.",
    simulated: true,
    label: "Simulated multi-regime market series",
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    fetchedAt: "deterministic",
    tickers,
  };
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
