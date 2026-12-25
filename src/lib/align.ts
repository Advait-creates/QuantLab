import type { Bar, TickerSeries } from "./types";

export type AlignedMarket = {
  dates: string[];
  bars: Record<string, Bar[]>;
};

export function alignTickers(
  seriesByTicker: Record<string, TickerSeries>,
  tickers: string[],
): AlignedMarket {
  if (tickers.length === 0) {
    throw new Error("At least one ticker is required.");
  }
  const maps = tickers.map((ticker) => {
    const series = seriesByTicker[ticker];
    if (!series || series.length === 0) {
      throw new Error(`No data for ticker ${ticker}.`);
    }
    const map = new Map<string, Bar>();
    for (const bar of series) map.set(bar.date, bar);
    return map;
  });

  const dates = [...maps[0].keys()]
    .filter((date) => maps.every((map) => map.has(date)))
    .sort();

  if (dates.length < 30) {
    throw new Error("Aligned series is too short after joining trading dates.");
  }

  const bars: Record<string, Bar[]> = {};
  tickers.forEach((ticker, i) => {
    bars[ticker] = dates.map((date) => maps[i].get(date)!);
  });
  return { dates, bars };
}

export function sliceByDate(
  series: TickerSeries,
  startDate?: string,
  endDate?: string,
): TickerSeries {
  return series.filter((bar) => {
    if (startDate && bar.date < startDate) return false;
    if (endDate && bar.date > endDate) return false;
    return true;
  });
}

export function closes(bars: Bar[]): number[] {
  return bars.map((bar) => bar.close);
}
