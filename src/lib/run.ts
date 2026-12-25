import { alignTickers, sliceByDate } from "./align";
import { runEngine } from "./engine/backtest";
import {
  meanReversionSignals,
  meanReversionWeights,
  pairsWeights,
  riskParityWeights,
  RISK_PARITY_TICKERS,
  trendSignals,
  trendWeights,
} from "./strategies";
import type {
  BacktestResult,
  Bar,
  ExecutionConfig,
  MarketDataset,
  StrategyId,
  StrategyParams,
  SweepResult,
} from "./types";
import { sharpeRatio, dailyReturns } from "./metrics";

export type RunRequest = {
  dataset: MarketDataset;
  strategy: StrategyId;
  ticker: string;
  customBars?: Bar[];
  startDate?: string;
  endDate?: string;
  splitPct: number;
  splitDate?: string;
  execution: ExecutionConfig;
  params: StrategyParams;
};

function seriesMap(request: RunRequest): Record<string, Bar[]> {
  const map: Record<string, Bar[]> = { ...request.dataset.tickers };
  if (request.customBars && request.customBars.length > 0) {
    map.CUSTOM = request.customBars;
  }
  return map;
}

function primaryTicker(request: RunRequest): string {
  if (request.customBars && request.customBars.length > 0) return "CUSTOM";
  return request.ticker;
}

export function requiredTickers(request: RunRequest): string[] {
  if (request.strategy === "pairs") {
    return [request.params.pairs.tickerY, request.params.pairs.tickerX];
  }
  if (request.strategy === "riskParity") {
    return [...RISK_PARITY_TICKERS];
  }
  return [primaryTicker(request)];
}

export function computeStrategyTargets(request: RunRequest): {
  tickers: string[];
  targetWeights: Record<string, number>[];
  signals: number[];
  seriesByTicker: Record<string, Bar[]>;
} {
  const seriesByTicker = seriesMap(request);
  const tickers = requiredTickers(request);

  if (request.strategy === "trend") {
    const ticker = tickers[0];
    const bars = sliceByDate(seriesByTicker[ticker], request.startDate, request.endDate);
    seriesByTicker[ticker] = bars;
    return {
      tickers,
      seriesByTicker,
      targetWeights: trendWeights(bars, ticker, request.params.trend),
      signals: trendSignals(bars, request.params.trend),
    };
  }

  if (request.strategy === "meanReversion") {
    const ticker = tickers[0];
    const bars = sliceByDate(seriesByTicker[ticker], request.startDate, request.endDate);
    seriesByTicker[ticker] = bars;
    return {
      tickers,
      seriesByTicker,
      targetWeights: meanReversionWeights(bars, ticker, request.params.meanReversion),
      signals: meanReversionSignals(bars, request.params.meanReversion),
    };
  }

  if (request.strategy === "pairs") {
    const y = request.params.pairs.tickerY;
    const x = request.params.pairs.tickerX;
    const aligned = alignTickers(
      {
        [y]: sliceByDate(seriesByTicker[y], request.startDate, request.endDate),
        [x]: sliceByDate(seriesByTicker[x], request.startDate, request.endDate),
      },
      [y, x],
    );
    const barsY = aligned.bars[y];
    const barsX = aligned.bars[x];
    seriesByTicker[y] = barsY;
    seriesByTicker[x] = barsX;
    const weights = pairsWeights(barsY, barsX, request.params.pairs);
    return {
      tickers,
      seriesByTicker,
      targetWeights: weights,
      signals: weights.map((w) => Math.sign(w[y] ?? 0)),
    };
  }

  const sliced: Record<string, Bar[]> = {};
  for (const ticker of RISK_PARITY_TICKERS) {
    sliced[ticker] = sliceByDate(
      seriesByTicker[ticker],
      request.startDate,
      request.endDate,
    );
  }
  const aligned = alignTickers(sliced, [...RISK_PARITY_TICKERS]);
  for (const ticker of RISK_PARITY_TICKERS) {
    seriesByTicker[ticker] = aligned.bars[ticker];
  }
  const weights = riskParityWeights(seriesByTicker, request.params.riskParity);
  return {
    tickers: [...RISK_PARITY_TICKERS],
    seriesByTicker,
    targetWeights: weights,
    signals: weights.map((w) => ((w.SPY ?? 0) > 0 ? 1 : 0)),
  };
}

export function runBacktest(request: RunRequest): BacktestResult {
  const prepared = computeStrategyTargets(request);
  const spy = sliceByDate(
    request.dataset.tickers.SPY ?? prepared.seriesByTicker[prepared.tickers[0]],
    request.startDate,
    request.endDate,
  );
  return runEngine({
    seriesByTicker: prepared.seriesByTicker,
    tickers: prepared.tickers,
    targetWeights: prepared.targetWeights,
    signals: prepared.signals,
    benchmarkBars: spy,
    config: request.execution,
    splitPct: request.splitPct,
    splitDate: request.splitDate,
    startDate: request.startDate,
    endDate: request.endDate,
  });
}

function oosSharpe(result: BacktestResult): number {
  const slice = result.equity.filter((point) => !point.inSample);
  return sharpeRatio(dailyReturns(slice.map((point) => point.equity)));
}

export function runSweep(request: RunRequest): SweepResult {
  if (request.strategy === "trend") {
    const xValues = [10, 15, 20, 30, 40];
    const yValues = [50, 80, 100, 150, 200];
    const cells = [];
    for (const y of yValues) {
      for (const x of xValues) {
        if (x >= y) {
          cells.push({ x, y, sharpe: null });
          continue;
        }
        const result = runBacktest({
          ...request,
          params: { ...request.params, trend: { fastWindow: x, slowWindow: y } },
        });
        cells.push({ x, y, sharpe: oosSharpe(result) });
      }
    }
    return {
      xLabel: "Fast window",
      yLabel: "Slow window",
      xValues,
      yValues,
      cells,
      period: "oos",
    };
  }

  if (request.strategy === "meanReversion") {
    const xValues = [10, 15, 20, 30, 40];
    const yValues = [1, 1.25, 1.5, 2, 2.5];
    const cells = [];
    for (const y of yValues) {
      for (const x of xValues) {
        const result = runBacktest({
          ...request,
          params: {
            ...request.params,
            meanReversion: { ...request.params.meanReversion, lookback: x, entryZ: y },
          },
        });
        cells.push({ x, y, sharpe: oosSharpe(result) });
      }
    }
    return {
      xLabel: "Lookback",
      yLabel: "Entry z-score",
      xValues,
      yValues,
      cells,
      period: "oos",
    };
  }

  if (request.strategy === "pairs") {
    const xValues = [30, 45, 60, 90, 120];
    const yValues = [1.25, 1.5, 2, 2.5, 3];
    const cells = [];
    for (const y of yValues) {
      for (const x of xValues) {
        const result = runBacktest({
          ...request,
          params: {
            ...request.params,
            pairs: { ...request.params.pairs, lookback: x, entryZ: y },
          },
        });
        cells.push({ x, y, sharpe: oosSharpe(result) });
      }
    }
    return {
      xLabel: "Lookback",
      yLabel: "Entry z-score",
      xValues,
      yValues,
      cells,
      period: "oos",
    };
  }

  const xValues = [20, 40, 60, 90, 120];
  const yValues = [5, 10, 21, 42, 63];
  const cells = [];
  for (const y of yValues) {
    for (const x of xValues) {
      const result = runBacktest({
        ...request,
        params: {
          ...request.params,
          riskParity: { volLookback: x, rebalanceDays: y },
        },
      });
      cells.push({ x, y, sharpe: oosSharpe(result) });
    }
  }
  return {
    xLabel: "Vol lookback",
    yLabel: "Rebalance days",
    xValues,
    yValues,
    cells,
    period: "oos",
  };
}
