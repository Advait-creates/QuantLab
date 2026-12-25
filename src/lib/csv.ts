import type { Bar } from "./types";

const REQUIRED = ["date", "open", "high", "low", "close", "volume"] as const;

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeader(value: string): string {
  return value.replace(/^\uFEFF/, "").trim().toLowerCase();
}

function parseNumber(value: string, field: string, row: number): number {
  const cleaned = value.replace(/[$,]/g, "").trim();
  const n = Number(cleaned);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid ${field} on row ${row}: "${value}"`);
  }
  return n;
}

function parseDate(value: string, row: number): string {
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    const mm = us[1].padStart(2, "0");
    const dd = us[2].padStart(2, "0");
    return `${us[3]}-${mm}-${dd}`;
  }
  throw new Error(`Invalid date on row ${row}: "${value}"`);
}

export function parseOhlcvCsv(text: string): Bar[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2) {
    throw new Error("CSV must include a header and at least one data row.");
  }

  const headers = splitCsvLine(lines[0]).map(normalizeHeader);
  const index: Record<string, number> = {};
  for (const field of REQUIRED) {
    const i = headers.indexOf(field);
    if (i === -1) {
      throw new Error(
        `CSV header must include date,open,high,low,close,volume. Missing "${field}".`,
      );
    }
    index[field] = i;
  }

  const bars: Bar[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = splitCsvLine(lines[r]);
    const date = parseDate(cells[index.date] ?? "", r + 1);
    const open = parseNumber(cells[index.open] ?? "", "open", r + 1);
    const high = parseNumber(cells[index.high] ?? "", "high", r + 1);
    const low = parseNumber(cells[index.low] ?? "", "low", r + 1);
    const close = parseNumber(cells[index.close] ?? "", "close", r + 1);
    const volume = parseNumber(cells[index.volume] ?? "", "volume", r + 1);
    if (high < low) {
      throw new Error(`High is below low on row ${r + 1}.`);
    }
    bars.push({ date, open, high, low, close, volume });
  }

  bars.sort((a, b) => a.date.localeCompare(b.date));
  const deduped: Bar[] = [];
  for (const bar of bars) {
    if (deduped.length === 0 || deduped[deduped.length - 1].date !== bar.date) {
      deduped.push(bar);
    } else {
      deduped[deduped.length - 1] = bar;
    }
  }
  if (deduped.length < 30) {
    throw new Error("Need at least 30 daily bars to run a backtest.");
  }
  return deduped;
}

export function barsToCsv(bars: Bar[]): string {
  const rows = ["date,open,high,low,close,volume"];
  for (const bar of bars) {
    rows.push(
      [bar.date, bar.open, bar.high, bar.low, bar.close, bar.volume].join(","),
    );
  }
  return rows.join("\n");
}
