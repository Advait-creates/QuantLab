import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { generateSimulatedDataset } from "../src/lib/simulate";
import type { Bar, MarketDataset } from "../src/lib/types";
import { TICKERS } from "../src/lib/types";

const START = "2018-01-01";
const OUT = resolve(process.cwd(), "src/data/market-data.json");

const STOOQ_SYMBOL: Record<string, string> = {
  SPY: "spy.us",
  QQQ: "qqq.us",
  IWM: "iwm.us",
  TLT: "tlt.us",
  GLD: "gld.us",
  XLK: "xlk.us",
  XLF: "xlf.us",
  XLE: "xle.us",
};

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function nyDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString("en-CA", {
    timeZone: "America/New_York",
  });
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchText(url: string, attempts = 4): Promise<string> {
  let lastError: Error | null = null;
  for (let i = 0; i < attempts; i++) {
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/csv,application/json,text/plain,*/*",
      },
    });
    if (response.ok) return response.text();
    lastError = new Error(`HTTP ${response.status} for ${url}`);
    if (response.status === 429 || response.status >= 500) {
      await sleep(1500 * 2 ** i);
      continue;
    }
    throw lastError;
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

function parseStooqCsv(text: string, ticker: string): Bar[] {
  if (text.includes("<html") || text.includes("<!DOCTYPE")) {
    throw new Error(`Stooq returned HTML instead of CSV for ${ticker}`);
  }
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2 || !lines[0].toLowerCase().includes("date")) {
    throw new Error(`Unexpected Stooq payload for ${ticker}`);
  }
  const bars: Bar[] = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, open, high, low, close, volume] = lines[i].split(",");
    if (!date || date < START) continue;
    const bar: Bar = {
      date,
      open: round4(Number(open)),
      high: round4(Number(high)),
      low: round4(Number(low)),
      close: round4(Number(close)),
      volume: Math.round(Number(volume) || 0),
    };
    if (![bar.open, bar.high, bar.low, bar.close].every(Number.isFinite)) continue;
    bars.push(bar);
  }
  if (bars.length < 200) {
    throw new Error(`Stooq series too short for ${ticker}`);
  }
  return bars;
}

async function fetchStooq(): Promise<Record<string, Bar[]>> {
  const tickers: Record<string, Bar[]> = {};
  for (const ticker of TICKERS) {
    const symbol = STOOQ_SYMBOL[ticker];
    const url = `https://stooq.com/q/d/l/?s=${symbol}&i=d`;
    const text = await fetchText(url);
    tickers[ticker] = parseStooqCsv(text, ticker);
  }
  return tickers;
}

type YahooChart = {
  chart: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string };
  };
};

async function fetchYahooTicker(ticker: string): Promise<Bar[]> {
  const period1 = Math.floor(Date.parse(`${START}T00:00:00Z`) / 1000);
  const period2 = Math.floor(Date.now() / 1000) + 86400;
  const hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
  let text = "";
  let lastError: unknown;
  for (const host of hosts) {
    const url = `https://${host}/v8/finance/chart/${ticker}?period1=${period1}&period2=${period2}&interval=1d&events=history`;
    try {
      text = await fetchText(url);
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!text) {
    throw lastError instanceof Error ? lastError : new Error(`Yahoo fetch failed for ${ticker}`);
  }
  const json = JSON.parse(text) as YahooChart;
  const result = json.chart.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  if (!result?.timestamp || !quote) {
    throw new Error(`Yahoo chart payload missing for ${ticker}`);
  }
  const bars: Bar[] = [];
  for (let i = 0; i < result.timestamp.length; i++) {
    const date = nyDate(result.timestamp[i]);
    if (date < START) continue;
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    const volume = quote.volume?.[i];
    if (
      open == null ||
      high == null ||
      low == null ||
      close == null ||
      ![open, high, low, close].every(Number.isFinite)
    ) {
      continue;
    }
    bars.push({
      date,
      open: round4(open),
      high: round4(high),
      low: round4(low),
      close: round4(close),
      volume: Math.round(volume ?? 0),
    });
  }
  if (bars.length < 200) {
    throw new Error(`Yahoo series too short for ${ticker}`);
  }
  return bars;
}

async function fetchYahoo(): Promise<Record<string, Bar[]>> {
  const tickers: Record<string, Bar[]> = {};
  for (const ticker of TICKERS) {
    tickers[ticker] = await fetchYahooTicker(ticker);
    await sleep(400);
  }
  return tickers;
}

function coverage(tickers: Record<string, Bar[]>): { startDate: string; endDate: string } {
  const starts = Object.values(tickers).map((bars) => bars[0].date);
  const ends = Object.values(tickers).map((bars) => bars[bars.length - 1].date);
  return {
    startDate: starts.sort()[0],
    endDate: ends.sort()[ends.length - 1],
  };
}

function writeDataset(dataset: MarketDataset) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(dataset));
  console.log(
    `Wrote ${OUT} (${dataset.label}; ${dataset.startDate} → ${dataset.endDate})`,
  );
}

async function main() {
  const fetchedAt = new Date().toISOString();

  try {
    const tickers = await fetchStooq();
    const { startDate, endDate } = coverage(tickers);
    writeDataset({
      source: "Stooq",
      sourceUrl: "https://stooq.com",
      attribution:
        "Real daily historical OHLCV from Stooq (https://stooq.com). Split-adjusted daily bars as published by Stooq.",
      simulated: false,
      label: "Real historical daily OHLCV (Stooq)",
      startDate,
      endDate,
      fetchedAt,
      tickers,
    });
    return;
  } catch (error) {
    console.warn("Stooq fetch failed:", error instanceof Error ? error.message : error);
  }

  try {
    const tickers = await fetchYahoo();
    const { startDate, endDate } = coverage(tickers);
    writeDataset({
      source: "Yahoo Finance",
      sourceUrl: "https://finance.yahoo.com",
      attribution:
        "Real daily historical OHLCV from Yahoo Finance chart API. Stooq CSV download was attempted first and blocked by a browser verification challenge, so Yahoo Finance is the fallback real-data source. Prices are unadjusted daily OHLC as returned by Yahoo.",
      simulated: false,
      label: "Real historical daily OHLCV (Yahoo Finance)",
      startDate,
      endDate,
      fetchedAt,
      tickers,
    });
    return;
  } catch (error) {
    console.warn("Yahoo fetch failed:", error instanceof Error ? error.message : error);
  }

  const simulated = generateSimulatedDataset();
  simulated.fetchedAt = fetchedAt;
  writeDataset(simulated);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
