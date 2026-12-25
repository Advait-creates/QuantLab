import { alignTickers, sliceByDate } from "../align";
import { clamp, returnsFromPrices, stdev } from "../math";
import { monthlyReturns, sliceMetricsWindow } from "../metrics";
import type {
  Bar,
  EquityPoint,
  ExecutionConfig,
  Trade,
} from "../types";

export type EngineInput = {
  seriesByTicker: Record<string, Bar[]>;
  tickers: string[];
  targetWeights: Record<string, number>[];
  signals: number[];
  benchmarkBars: Bar[];
  config: ExecutionConfig;
  splitPct: number;
  splitDate?: string;
  startDate?: string;
  endDate?: string;
};

function realizedVol(
  closes: number[],
  endIndex: number,
  lookback: number,
): number | null {
  if (endIndex < lookback) return null;
  const rets = returnsFromPrices(closes.slice(endIndex - lookback, endIndex + 1));
  const vol = stdev(rets, true) * Math.sqrt(252);
  return vol > 0 ? vol : null;
}

function basketCloses(
  bars: Record<string, Bar[]>,
  tickers: string[],
): number[] {
  const n = bars[tickers[0]].length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (const ticker of tickers) sum += bars[ticker][i].close;
    out.push(sum / tickers.length);
  }
  return out;
}

export function applyRiskOverlay(
  raw: Record<string, number>,
  config: ExecutionConfig,
  vol: number | null,
  circuitOpen: boolean,
): Record<string, number> {
  const scaled: Record<string, number> = {};
  let scale = 1;
  if (config.volTarget > 0 && vol && vol > 0) {
    scale = clamp(config.volTarget / vol, 0, config.maxLeverage);
  } else {
    scale = Math.min(1, config.maxLeverage);
  }
  if (circuitOpen) scale = 0;

  let gross = 0;
  for (const [ticker, weight] of Object.entries(raw)) {
    const clipped = clamp(weight * scale, -config.maxPosition, config.maxPosition);
    scaled[ticker] = clipped;
    gross += Math.abs(clipped);
  }
  if (gross > config.maxLeverage && gross > 0) {
    const shrink = config.maxLeverage / gross;
    for (const ticker of Object.keys(scaled)) scaled[ticker] *= shrink;
  }
  return scaled;
}

function portfolioValue(
  cash: number,
  shares: Record<string, number>,
  prices: Record<string, number>,
): number {
  let value = cash;
  for (const [ticker, qty] of Object.entries(shares)) {
    value += qty * (prices[ticker] ?? 0);
  }
  return value;
}

export function runEngine(input: EngineInput) {
  const sliced: Record<string, Bar[]> = {};
  for (const ticker of input.tickers) {
    sliced[ticker] = sliceByDate(
      input.seriesByTicker[ticker],
      input.startDate,
      input.endDate,
    );
  }
  const aligned = alignTickers(sliced, input.tickers);
  const dates = aligned.dates;
  const n = dates.length;

  const benchMap = new Map(input.benchmarkBars.map((bar) => [bar.date, bar]));
  const benchmarkAligned: Bar[] = [];
  for (const date of dates) {
    const bar = benchMap.get(date);
    if (!bar) {
      throw new Error(`Benchmark is missing date ${date}.`);
    }
    benchmarkAligned.push(bar);
  }

  if (input.targetWeights.length !== input.seriesByTicker[input.tickers[0]].length) {
    // Weights were computed on the unsliced primary series; remap by date.
  }

  const weightByDate = new Map<string, Record<string, number>>();
  const signalByDate = new Map<string, number>();
  const primaryDates = input.seriesByTicker[input.tickers[0]].map((bar) => bar.date);
  for (let i = 0; i < primaryDates.length; i++) {
    weightByDate.set(primaryDates[i], input.targetWeights[i] ?? {});
    signalByDate.set(primaryDates[i], input.signals[i] ?? 0);
  }

  const splitIndex = resolveSplitIndex(dates, input.splitPct, input.splitDate);
  const splitDate = dates[splitIndex];

  const shares: Record<string, number> = {};
  for (const ticker of input.tickers) shares[ticker] = 0;
  let cash = input.config.initialCapital;
  let peak = cash;
  let circuitOpen = false;
  const trades: Trade[] = [];
  const equityPoints: EquityPoint[] = [];
  const executedWeights: Record<string, number>[] = [];
  const signals: number[] = [];

  const proxyCloses = basketCloses(aligned.bars, input.tickers);
  const slip = input.config.slippageBps / 10000;
  const comm = input.config.commissionBps / 10000;

  const firstPrices: Record<string, number> = {};
  for (const ticker of input.tickers) firstPrices[ticker] = aligned.bars[ticker][0].close;
  equityPoints.push({
    date: dates[0],
    equity: cash,
    benchmark: input.config.initialCapital,
    drawdown: 0,
    inSample: 0 < splitIndex,
  });
  executedWeights.push(Object.fromEntries(input.tickers.map((t) => [t, 0])));
  signals.push(signalByDate.get(dates[0]) ?? 0);

  const benchStart = benchmarkAligned[0].close;

  for (let i = 1; i < n; i++) {
    const openPrices: Record<string, number> = {};
    const closePrices: Record<string, number> = {};
    for (const ticker of input.tickers) {
      openPrices[ticker] = aligned.bars[ticker][i].open;
      closePrices[ticker] = aligned.bars[ticker][i].close;
    }

    const decisionDate = dates[i - 1];
    const raw = weightByDate.get(decisionDate) ?? {};
    const vol = realizedVol(proxyCloses, i - 1, input.config.volLookback);
    const target = applyRiskOverlay(raw, input.config, vol, circuitOpen);

    const equityOpen = portfolioValue(cash, shares, openPrices);
    for (const ticker of input.tickers) {
      const targetWeight = target[ticker] ?? 0;
      const targetValue = targetWeight * equityOpen;
      const px = openPrices[ticker];
      const targetShares = px === 0 ? 0 : targetValue / px;
      const delta = targetShares - shares[ticker];
      if (Math.abs(delta) * px < Math.max(1e-6, 0.005 * Math.abs(equityOpen))) continue;

      const side: "BUY" | "SELL" = delta > 0 ? "BUY" : "SELL";
      const fill = side === "BUY" ? px * (1 + slip) : px * (1 - slip);
      const tradedShares = Math.abs(delta);
      const notional = tradedShares * fill;
      const slippageCost = tradedShares * px * slip;
      const commission = notional * comm;
      cash -= delta * fill;
      cash -= commission;
      shares[ticker] = targetShares;
      trades.push({
        date: dates[i],
        ticker,
        side,
        shares: tradedShares,
        price: fill,
        notional,
        slippage: slippageCost,
        commission,
        reason: circuitOpen ? "circuit-breaker" : "rebalance",
      });
    }

    const equityClose = portfolioValue(cash, shares, closePrices);
    peak = Math.max(peak, equityClose);
    const drawdown = peak === 0 ? 0 : (peak - equityClose) / peak;
    if (
      input.config.maxDrawdownStop > 0 &&
      drawdown >= input.config.maxDrawdownStop
    ) {
      circuitOpen = true;
    }

    const bench =
      benchStart === 0
        ? input.config.initialCapital
        : (benchmarkAligned[i].close / benchStart) * input.config.initialCapital;

    equityPoints.push({
      date: dates[i],
      equity: equityClose,
      benchmark: bench,
      drawdown,
      inSample: i < splitIndex,
    });
    executedWeights.push({ ...target });
    signals.push(signalByDate.get(dates[i]) ?? 0);
  }

  const full = sliceMetricsWindow(equityPoints, trades, 0, equityPoints.length - 1);
  const inSample = sliceMetricsWindow(
    equityPoints,
    trades,
    0,
    Math.max(0, splitIndex - 1),
  );
  const outOfSample = sliceMetricsWindow(
    equityPoints,
    trades,
    splitIndex,
    equityPoints.length - 1,
  );

  return {
    dates,
    equity: equityPoints,
    trades,
    weights: executedWeights,
    signals,
    splitDate,
    splitIndex,
    full,
    inSample,
    outOfSample,
    monthlyReturns: monthlyReturns(equityPoints),
  };
}

export function resolveSplitIndex(
  dates: string[],
  splitPct: number,
  splitDate?: string,
): number {
  if (splitDate) {
    const idx = dates.findIndex((date) => date >= splitDate);
    if (idx > 10 && idx < dates.length - 10) return idx;
  }
  const pct = clamp(splitPct, 0.5, 0.9);
  const idx = Math.floor(dates.length * pct);
  return clamp(idx, 10, dates.length - 10);
}
