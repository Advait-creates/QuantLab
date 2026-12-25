import { mean, stdev } from "./math";
import type { EquityPoint, PeriodMetrics, Trade } from "./types";

const TRADING_DAYS = 252;

export function dailyReturns(equity: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < equity.length; i++) {
    const prev = equity[i - 1];
    out.push(prev === 0 ? 0 : equity[i] / prev - 1);
  }
  return out;
}

export function totalReturn(equity: number[]): number {
  if (equity.length < 2 || equity[0] === 0) return 0;
  return equity[equity.length - 1] / equity[0] - 1;
}

export function cagr(equity: number[]): number {
  if (equity.length < 2 || equity[0] <= 0 || equity[equity.length - 1] <= 0) {
    return 0;
  }
  const years = (equity.length - 1) / TRADING_DAYS;
  if (years <= 0) return 0;
  return Math.pow(equity[equity.length - 1] / equity[0], 1 / years) - 1;
}

export function annualizedVol(returns: number[]): number {
  return stdev(returns, true) * Math.sqrt(TRADING_DAYS);
}

export function sharpeRatio(returns: number[]): number {
  const vol = stdev(returns, true);
  if (vol === 0) return 0;
  return (mean(returns) / vol) * Math.sqrt(TRADING_DAYS);
}

export function sortinoRatio(returns: number[]): number {
  if (returns.length < 2) return 0;
  const downside = returns.filter((r) => r < 0);
  if (downside.length === 0) return mean(returns) > 0 ? 99 : 0;
  const dd = Math.sqrt(
    downside.reduce((acc, r) => acc + r * r, 0) / returns.length,
  );
  if (dd === 0) return 0;
  return (mean(returns) / dd) * Math.sqrt(TRADING_DAYS);
}

export function maxDrawdown(equity: number[]): {
  maxDrawdown: number;
  maxDrawdownDuration: number;
} {
  if (equity.length === 0) return { maxDrawdown: 0, maxDrawdownDuration: 0 };
  let peak = equity[0];
  let maxDd = 0;
  let duration = 0;
  let maxDuration = 0;
  for (const value of equity) {
    if (value >= peak) {
      peak = value;
      duration = 0;
    } else {
      duration += 1;
      const dd = peak === 0 ? 0 : (peak - value) / peak;
      if (dd > maxDd) maxDd = dd;
      if (duration > maxDuration) maxDuration = duration;
    }
  }
  return { maxDrawdown: maxDd, maxDrawdownDuration: maxDuration };
}

export function calmarRatio(equity: number[]): number {
  const { maxDrawdown: dd } = maxDrawdown(equity);
  if (dd === 0) return 0;
  return cagr(equity) / dd;
}

export function tradeStats(trades: Trade[]): {
  winRate: number;
  profitFactor: number;
  closedTrades: number;
} {
  const pnls: number[] = [];
  const openLots = new Map<
    string,
    { shares: number; cashFlow: number }
  >();

  for (const trade of trades) {
    const lot = openLots.get(trade.ticker) ?? { shares: 0, cashFlow: 0 };
    const signed = trade.side === "BUY" ? trade.shares : -trade.shares;
    const friction = trade.slippage + trade.commission;
    const signedNotional = trade.side === "BUY" ? trade.notional : -trade.notional;
    const nextShares = lot.shares + signed;
    const crossedZero =
      lot.shares !== 0 &&
      (nextShares === 0 || Math.sign(nextShares) !== Math.sign(lot.shares));

    lot.cashFlow -= signedNotional + friction;
    lot.shares = nextShares;

    if (crossedZero) {
      const residualShares = nextShares;
      const residualNotional = Math.abs(residualShares) * trade.price;
      const closedCashFlow =
        Math.abs(residualShares) < 1e-10
          ? lot.cashFlow
          : lot.cashFlow + (residualShares > 0 ? residualNotional : -residualNotional);
      pnls.push(closedCashFlow);
      if (Math.abs(residualShares) < 1e-10) {
        lot.shares = 0;
        lot.cashFlow = 0;
      } else {
        lot.shares = residualShares;
        lot.cashFlow = residualShares > 0 ? -residualNotional : residualNotional;
      }
    }
    openLots.set(trade.ticker, lot);
  }

  if (pnls.length === 0) {
    return { winRate: 0, profitFactor: 0, closedTrades: 0 };
  }
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  return {
    winRate: wins.length / pnls.length,
    profitFactor:
      grossLoss === 0 ? (grossProfit > 0 ? Number.POSITIVE_INFINITY : 0) : grossProfit / grossLoss,
    closedTrades: pnls.length,
  };
}

export function turnoverAndFriction(
  trades: Trade[],
  equity: number[],
): { annualizedTurnover: number; totalFriction: number } {
  const totalFriction = trades.reduce(
    (acc, trade) => acc + trade.slippage + trade.commission,
    0,
  );
  const traded = trades.reduce((acc, trade) => acc + Math.abs(trade.notional), 0);
  const avgEquity =
    equity.length === 0 ? 1 : equity.reduce((a, b) => a + b, 0) / equity.length;
  const years = Math.max((equity.length - 1) / TRADING_DAYS, 1 / TRADING_DAYS);
  const annualizedTurnover = avgEquity === 0 ? 0 : traded / avgEquity / years;
  return { annualizedTurnover, totalFriction };
}

export function alphaBeta(
  strategyReturns: number[],
  benchmarkReturns: number[],
): { alpha: number; beta: number } {
  const n = Math.min(strategyReturns.length, benchmarkReturns.length);
  if (n < 3) return { alpha: 0, beta: 0 };
  const rs = strategyReturns.slice(0, n);
  const rb = benchmarkReturns.slice(0, n);
  const ms = mean(rs);
  const mb = mean(rb);
  let cov = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (rs[i] - ms) * (rb[i] - mb);
    vb += (rb[i] - mb) * (rb[i] - mb);
  }
  const beta = vb === 0 ? 0 : cov / vb;
  const alpha = (ms - beta * mb) * TRADING_DAYS;
  return { alpha, beta };
}

export function computeMetrics(
  equity: number[],
  benchmark: number[],
  trades: Trade[],
): PeriodMetrics {
  const rets = dailyReturns(equity);
  const benchRets = dailyReturns(benchmark);
  const dd = maxDrawdown(equity);
  const stats = tradeStats(trades);
  const friction = turnoverAndFriction(trades, equity);
  const ab = alphaBeta(rets, benchRets);
  return {
    totalReturn: totalReturn(equity),
    cagr: cagr(equity),
    annualizedVol: annualizedVol(rets),
    sharpe: sharpeRatio(rets),
    sortino: sortinoRatio(rets),
    calmar: calmarRatio(equity),
    maxDrawdown: dd.maxDrawdown,
    maxDrawdownDuration: dd.maxDrawdownDuration,
    winRate: stats.winRate,
    profitFactor: stats.profitFactor,
    annualizedTurnover: friction.annualizedTurnover,
    totalFriction: friction.totalFriction,
    alpha: ab.alpha,
    beta: ab.beta,
    trades: trades.length,
    closedTrades: stats.closedTrades,
  };
}

export function tradeStatsClosingInWindow(
  trades: Trade[],
  startDate: string,
  endDate: string,
): { winRate: number; profitFactor: number; closedTrades: number } {
  const pnls: number[] = [];
  const openLots = new Map<string, { shares: number; cashFlow: number }>();

  for (const trade of trades) {
    if (trade.date > endDate) break;
    const lot = openLots.get(trade.ticker) ?? { shares: 0, cashFlow: 0 };
    const signed = trade.side === "BUY" ? trade.shares : -trade.shares;
    const friction = trade.slippage + trade.commission;
    const signedNotional = trade.side === "BUY" ? trade.notional : -trade.notional;
    const nextShares = lot.shares + signed;
    const crossedZero =
      lot.shares !== 0 &&
      (nextShares === 0 || Math.sign(nextShares) !== Math.sign(lot.shares));

    lot.cashFlow -= signedNotional + friction;
    lot.shares = nextShares;

    if (crossedZero) {
      const residualShares = nextShares;
      const residualNotional = Math.abs(residualShares) * trade.price;
      const closedCashFlow =
        Math.abs(residualShares) < 1e-10
          ? lot.cashFlow
          : lot.cashFlow + (residualShares > 0 ? residualNotional : -residualNotional);
      if (trade.date >= startDate) pnls.push(closedCashFlow);
      if (Math.abs(residualShares) < 1e-10) {
        lot.shares = 0;
        lot.cashFlow = 0;
      } else {
        lot.shares = residualShares;
        lot.cashFlow = residualShares > 0 ? -residualNotional : residualNotional;
      }
    }
    openLots.set(trade.ticker, lot);
  }

  if (pnls.length === 0) {
    return { winRate: 0, profitFactor: 0, closedTrades: 0 };
  }
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  return {
    winRate: wins.length / pnls.length,
    profitFactor:
      grossLoss === 0 ? (grossProfit > 0 ? Number.POSITIVE_INFINITY : 0) : grossProfit / grossLoss,
    closedTrades: pnls.length,
  };
}

export function monthlyReturns(
  points: EquityPoint[],
): { year: number; month: number; value: number }[] {
  if (points.length === 0) return [];
  const buckets = new Map<string, { first: number; last: number; year: number; month: number }>();
  for (const point of points) {
    const year = Number(point.date.slice(0, 4));
    const month = Number(point.date.slice(5, 7));
    const key = `${year}-${month}`;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, { first: point.equity, last: point.equity, year, month });
    } else {
      existing.last = point.equity;
    }
  }
  return [...buckets.values()].map((bucket) => ({
    year: bucket.year,
    month: bucket.month,
    value: bucket.first === 0 ? 0 : bucket.last / bucket.first - 1,
  }));
}

export function sliceMetricsWindow(
  points: EquityPoint[],
  trades: Trade[],
  startIndex: number,
  endIndex: number,
): PeriodMetrics {
  const slice = points.slice(startIndex, endIndex + 1);
  const equity = slice.map((p) => p.equity);
  const benchmark = slice.map((p) => p.benchmark);
  const startDate = slice[0]?.date ?? "";
  const endDate = slice[slice.length - 1]?.date ?? "";
  const windowTrades = trades.filter(
    (trade) => trade.date >= startDate && trade.date <= endDate,
  );
  const metrics = computeMetrics(equity, benchmark, windowTrades);
  const stats = tradeStatsClosingInWindow(trades, startDate, endDate);
  return {
    ...metrics,
    winRate: stats.winRate,
    profitFactor: stats.profitFactor,
    closedTrades: stats.closedTrades,
  };
}
