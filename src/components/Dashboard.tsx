"use client";

import { useMemo, useState, type ReactNode } from "react";
import { parseOhlcvCsv } from "@/lib/csv";
import { money, pct, num } from "@/lib/format";
import { runBacktest, runSweep } from "@/lib/run";
import {
  DEFAULT_EXECUTION,
  DEFAULT_PARAMS,
  TICKERS,
  type Bar,
  type ExecutionConfig,
  type MarketDataset,
  type PeriodMetrics,
  type StrategyId,
  type StrategyParams,
  type Trade,
} from "@/lib/types";
import {
  DrawdownChart,
  EquityChart,
  MonthlyHeatmap,
  SweepHeatmap,
} from "./charts";

const STRATEGY_LABEL: Record<StrategyId, string> = {
  trend: "Volatility-targeted trend",
  meanReversion: "Mean reversion (z-score)",
  pairs: "Pairs trading",
  riskParity: "Adaptive risk parity",
};

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line bg-card px-3 py-2">
      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
        {label}
      </div>
      <div className="mt-1 font-mono text-lg text-foreground">{value}</div>
    </div>
  );
}

function MetricsTable({
  full,
  ins,
  oos,
}: {
  full: PeriodMetrics;
  ins: PeriodMetrics;
  oos: PeriodMetrics;
}) {
  const rows: { label: string; key: keyof PeriodMetrics; kind: "pct" | "num" }[] =
    [
      { label: "Total return", key: "totalReturn", kind: "pct" },
      { label: "CAGR", key: "cagr", kind: "pct" },
      { label: "Ann. volatility", key: "annualizedVol", kind: "pct" },
      { label: "Sharpe", key: "sharpe", kind: "num" },
      { label: "Sortino", key: "sortino", kind: "num" },
      { label: "Calmar", key: "calmar", kind: "num" },
      { label: "Max drawdown", key: "maxDrawdown", kind: "pct" },
      { label: "Max DD duration (days)", key: "maxDrawdownDuration", kind: "num" },
      { label: "Win rate", key: "winRate", kind: "pct" },
      { label: "Closed round-trips", key: "closedTrades", kind: "num" },
      { label: "Profit factor", key: "profitFactor", kind: "num" },
      { label: "Ann. turnover", key: "annualizedTurnover", kind: "num" },
      { label: "Friction paid", key: "totalFriction", kind: "num" },
      { label: "Alpha vs SPY", key: "alpha", kind: "pct" },
      { label: "Beta vs SPY", key: "beta", kind: "num" },
    ];

  const fmt = (metrics: PeriodMetrics, key: keyof PeriodMetrics, kind: "pct" | "num") => {
    const value = metrics[key];
    if (typeof value !== "number") return "—";
    if ((key === "winRate" || key === "profitFactor") && metrics.closedTrades === 0) {
      return "—";
    }
    if (key === "maxDrawdownDuration" || key === "closedTrades") return num(value, 0);
    if (key === "totalFriction") return money(value, 0);
    if (key === "profitFactor") return num(value, 2);
    return kind === "pct" ? pct(value) : num(value, 2);
  };

  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse font-mono text-[12px]">
        <thead>
          <tr className="text-left text-muted">
            <th className="border-b border-line py-2 pr-3">Metric</th>
            <th className="border-b border-line py-2 pr-3">Full</th>
            <th className="border-b border-line py-2 pr-3">In-sample</th>
            <th className="border-b border-line py-2">Out-of-sample</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="border-b border-line/70 py-1.5 pr-3 text-muted">{row.label}</td>
              <td className="border-b border-line/70 py-1.5 pr-3">{fmt(full, row.key, row.kind)}</td>
              <td className="border-b border-line/70 py-1.5 pr-3">{fmt(ins, row.key, row.kind)}</td>
              <td className="border-b border-line/70 py-1.5">{fmt(oos, row.key, row.kind)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TradeLog({ trades }: { trades: Trade[] }) {
  const [query, setQuery] = useState("");
  const filtered = trades.filter((trade) => {
    const hay = `${trade.date} ${trade.ticker} ${trade.side} ${trade.reason}`.toLowerCase();
    return hay.includes(query.toLowerCase());
  });

  function exportCsv() {
    const header = "date,ticker,side,shares,price,notional,slippage,commission,reason";
    const rows = filtered.map((t) =>
      [t.date, t.ticker, t.side, t.shares, t.price, t.notional, t.slippage, t.commission, t.reason].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "quantlab-trades.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter trades"
          className="w-full rounded border border-line bg-background px-3 py-1.5 font-mono text-sm sm:max-w-xs"
        />
        <button
          type="button"
          onClick={exportCsv}
          className="rounded border border-accent px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-accent"
        >
          Export CSV
        </button>
      </div>
      <div className="max-h-80 max-w-full overflow-auto">
        <table className="w-full min-w-[720px] border-collapse font-mono text-[11px]">
          <thead className="sticky top-0 bg-card text-muted">
            <tr>
              {["Date", "Ticker", "Side", "Shares", "Price", "Notional", "Slip", "Comm", "Reason"].map(
                (h) => (
                  <th key={h} className="border-b border-line px-2 py-1 text-left">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 400).map((trade, i) => (
              <tr key={`${trade.date}-${trade.ticker}-${i}`}>
                <td className="border-b border-line/60 px-2 py-1">{trade.date}</td>
                <td className="border-b border-line/60 px-2 py-1">{trade.ticker}</td>
                <td className={`border-b border-line/60 px-2 py-1 ${trade.side === "BUY" ? "text-[#3ecf8e]" : "text-[#f07178]"}`}>
                  {trade.side}
                </td>
                <td className="border-b border-line/60 px-2 py-1">{num(trade.shares, 2)}</td>
                <td className="border-b border-line/60 px-2 py-1">{money(trade.price)}</td>
                <td className="border-b border-line/60 px-2 py-1">{money(trade.notional, 0)}</td>
                <td className="border-b border-line/60 px-2 py-1">{money(trade.slippage)}</td>
                <td className="border-b border-line/60 px-2 py-1">{money(trade.commission)}</td>
                <td className="border-b border-line/60 px-2 py-1">{trade.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 font-mono text-[11px] text-muted">
        Showing {Math.min(filtered.length, 400)} of {filtered.length} trades
      </p>
    </div>
  );
}

export function Dashboard({ dataset }: { dataset: MarketDataset }) {
  const [strategy, setStrategy] = useState<StrategyId>("trend");
  const [ticker, setTicker] = useState("SPY");
  const [startDate, setStartDate] = useState(dataset.startDate);
  const [endDate, setEndDate] = useState(dataset.endDate);
  const [splitPct, setSplitPct] = useState(0.7);
  const [execution, setExecution] = useState<ExecutionConfig>(DEFAULT_EXECUTION);
  const [params, setParams] = useState<StrategyParams>(DEFAULT_PARAMS);
  const [customBars, setCustomBars] = useState<Bar[] | undefined>();
  const [customName, setCustomName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const request = useMemo(
    () => ({
      dataset,
      strategy,
      ticker,
      customBars,
      startDate,
      endDate,
      splitPct,
      execution,
      params,
    }),
    [dataset, strategy, ticker, customBars, startDate, endDate, splitPct, execution, params],
  );

  const result = useMemo(() => {
    try {
      return { ok: true as const, data: runBacktest(request) };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "Backtest failed",
      };
    }
  }, [request]);

  const sweep = useMemo(() => {
    if (!result.ok) return null;
    try {
      return runSweep(request);
    } catch {
      return null;
    }
  }, [request, result.ok]);

  async function onUpload(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const bars = parseOhlcvCsv(text);
      setCustomBars(bars);
      setCustomName(file.name);
      setUploadError(null);
      setStartDate(bars[0].date);
      setEndDate(bars[bars.length - 1].date);
      if (strategy === "pairs" || strategy === "riskParity") setStrategy("trend");
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not parse CSV");
    }
  }

  const singleAsset = strategy === "trend" || strategy === "meanReversion";

  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div>
            <p className="font-mono text-[13px] tracking-[0.08em] text-accent">
              QuantLab
            </p>
            <h1 className="mt-1 text-2xl font-medium tracking-tight sm:text-3xl">
              Quantitative strategy research terminal
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Next-bar execution, friction, volatility targeting, and walk-forward
              in-sample / out-of-sample metrics. Signals computed on bar t close
              fill at bar t+1 open.
            </p>
          </div>
          <div className="rounded border border-line bg-card px-3 py-2 font-mono text-[11px] text-muted">
            <div className={dataset.simulated ? "text-[#f0c674]" : "text-accent"}>
              {dataset.label}
            </div>
            <div>
              {dataset.startDate} → {dataset.endDate}
            </div>
            <div>{dataset.source}</div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1400px] gap-5 px-4 py-5 lg:grid-cols-[300px_minmax(0,1fr)] sm:px-6">
        <aside className="h-fit min-w-0 rounded border border-line bg-card p-4">
          <div className="space-y-3">
            <Field label="Strategy">
              <select
                className="w-full rounded border border-line px-2 py-1.5 text-sm"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as StrategyId)}
              >
                {Object.entries(STRATEGY_LABEL).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>

            {singleAsset ? (
              <Field label="Ticker">
                <select
                  className="w-full rounded border border-line px-2 py-1.5 text-sm"
                  value={customBars ? "CUSTOM" : ticker}
                  onChange={(e) => {
                    if (e.target.value !== "CUSTOM") {
                      setTicker(e.target.value);
                      setCustomBars(undefined);
                      setCustomName(null);
                    }
                  }}
                >
                  {TICKERS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  {customBars ? <option value="CUSTOM">Custom CSV</option> : null}
                </select>
              </Field>
            ) : null}

            {strategy === "pairs" ? (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Y leg">
                  <select
                    className="w-full rounded border border-line px-2 py-1.5 text-sm"
                    value={params.pairs.tickerY}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        pairs: { ...params.pairs, tickerY: e.target.value },
                      })
                    }
                  >
                    {TICKERS.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="X leg">
                  <select
                    className="w-full rounded border border-line px-2 py-1.5 text-sm"
                    value={params.pairs.tickerX}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        pairs: { ...params.pairs, tickerX: e.target.value },
                      })
                    }
                  >
                    {TICKERS.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <Field label="Start">
                <input
                  type="date"
                  className="w-full rounded border border-line px-2 py-1.5 text-sm"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </Field>
              <Field label="End">
                <input
                  type="date"
                  className="w-full rounded border border-line px-2 py-1.5 text-sm"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </Field>
            </div>

            <Field label={`Walk-forward split ${Math.round(splitPct * 100)}% IS`}>
              <input
                type="range"
                min={0.5}
                max={0.9}
                step={0.05}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="w-full"
              />
            </Field>
            <Field label={`Slippage ${execution.slippageBps} bps`}>
              <input
                type="range"
                min={0}
                max={25}
                step={1}
                value={execution.slippageBps}
                onChange={(e) =>
                  setExecution({ ...execution, slippageBps: Number(e.target.value) })
                }
                className="w-full"
              />
            </Field>
            <Field label={`Commission ${execution.commissionBps} bps`}>
              <input
                type="range"
                min={0}
                max={15}
                step={1}
                value={execution.commissionBps}
                onChange={(e) =>
                  setExecution({ ...execution, commissionBps: Number(e.target.value) })
                }
                className="w-full"
              />
            </Field>
            <Field label={`Vol target ${(execution.volTarget * 100).toFixed(0)}%`}>
              <input
                type="range"
                min={0}
                max={0.25}
                step={0.01}
                value={execution.volTarget}
                onChange={(e) =>
                  setExecution({ ...execution, volTarget: Number(e.target.value) })
                }
                className="w-full"
              />
            </Field>
            <Field label={`Max leverage ${execution.maxLeverage.toFixed(1)}x`}>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.1}
                value={execution.maxLeverage}
                onChange={(e) =>
                  setExecution({ ...execution, maxLeverage: Number(e.target.value) })
                }
                className="w-full"
              />
            </Field>
            <Field label={`Max position ${execution.maxPosition.toFixed(2)}`}>
              <input
                type="range"
                min={0.1}
                max={1.5}
                step={0.05}
                value={execution.maxPosition}
                onChange={(e) =>
                  setExecution({ ...execution, maxPosition: Number(e.target.value) })
                }
                className="w-full"
              />
            </Field>
            <Field label={`DD circuit breaker ${pct(execution.maxDrawdownStop, 0)}`}>
              <input
                type="range"
                min={0}
                max={0.5}
                step={0.01}
                value={execution.maxDrawdownStop}
                onChange={(e) =>
                  setExecution({
                    ...execution,
                    maxDrawdownStop: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </Field>

            {strategy === "trend" ? (
              <>
                <Field label={`Fast SMA ${params.trend.fastWindow}`}>
                  <input
                    type="range"
                    min={5}
                    max={50}
                    value={params.trend.fastWindow}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        trend: { ...params.trend, fastWindow: Number(e.target.value) },
                      })
                    }
                    className="w-full"
                  />
                </Field>
                <Field label={`Slow SMA ${params.trend.slowWindow}`}>
                  <input
                    type="range"
                    min={40}
                    max={220}
                    value={params.trend.slowWindow}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        trend: { ...params.trend, slowWindow: Number(e.target.value) },
                      })
                    }
                    className="w-full"
                  />
                </Field>
              </>
            ) : null}

            {strategy === "meanReversion" ? (
              <>
                <Field label={`Lookback ${params.meanReversion.lookback}`}>
                  <input
                    type="range"
                    min={10}
                    max={60}
                    value={params.meanReversion.lookback}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        meanReversion: {
                          ...params.meanReversion,
                          lookback: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </Field>
                <Field label={`Entry z ${params.meanReversion.entryZ.toFixed(2)}`}>
                  <input
                    type="range"
                    min={0.8}
                    max={3}
                    step={0.05}
                    value={params.meanReversion.entryZ}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        meanReversion: {
                          ...params.meanReversion,
                          entryZ: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </Field>
              </>
            ) : null}

            {strategy === "pairs" ? (
              <>
                <Field label={`Lookback ${params.pairs.lookback}`}>
                  <input
                    type="range"
                    min={20}
                    max={120}
                    value={params.pairs.lookback}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        pairs: { ...params.pairs, lookback: Number(e.target.value) },
                      })
                    }
                    className="w-full"
                  />
                </Field>
                <Field label={`Entry z ${params.pairs.entryZ.toFixed(2)}`}>
                  <input
                    type="range"
                    min={1}
                    max={3.5}
                    step={0.05}
                    value={params.pairs.entryZ}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        pairs: { ...params.pairs, entryZ: Number(e.target.value) },
                      })
                    }
                    className="w-full"
                  />
                </Field>
              </>
            ) : null}

            {strategy === "riskParity" ? (
              <>
                <Field label={`Vol lookback ${params.riskParity.volLookback}`}>
                  <input
                    type="range"
                    min={20}
                    max={120}
                    value={params.riskParity.volLookback}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        riskParity: {
                          ...params.riskParity,
                          volLookback: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </Field>
                <Field label={`Rebalance ${params.riskParity.rebalanceDays}d`}>
                  <input
                    type="range"
                    min={5}
                    max={63}
                    value={params.riskParity.rebalanceDays}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        riskParity: {
                          ...params.riskParity,
                          rebalanceDays: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </Field>
              </>
            ) : null}

            <Field label="Upload OHLCV CSV">
              <input
                type="file"
                accept=".csv,text/csv"
                className="w-full text-xs"
                onChange={(e) => onUpload(e.target.files?.[0])}
              />
            </Field>
            {customName ? (
              <p className="font-mono text-[11px] text-accent">Loaded {customName}</p>
            ) : null}
            {uploadError ? (
              <p className="font-mono text-[11px] text-[#f07178]">{uploadError}</p>
            ) : null}
          </div>
        </aside>

        <main className="min-w-0 space-y-5">
          {!result.ok ? (
            <div className="rounded border border-[#f07178] bg-card p-4 text-sm text-[#f07178]">
              {result.error}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
                <MetricCard label="CAGR" value={pct(result.data.full.cagr)} />
                <MetricCard label="Sharpe" value={num(result.data.full.sharpe)} />
                <MetricCard label="Max DD" value={pct(result.data.full.maxDrawdown)} />
                <MetricCard label="OOS Sharpe" value={num(result.data.outOfSample.sharpe)} />
                <MetricCard label="Alpha" value={pct(result.data.full.alpha)} />
                <MetricCard label="Beta" value={num(result.data.full.beta)} />
              </div>

              <section className="rounded border border-line bg-card p-4">
                <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  Equity vs SPY buy-and-hold
                </h2>
                <EquityChart points={result.data.equity} />
              </section>

              <section className="rounded border border-line bg-card p-4">
                <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  Underwater drawdown
                </h2>
                <DrawdownChart points={result.data.equity} />
              </section>

              <div className="grid gap-5 xl:grid-cols-2">
                <section className="min-w-0 overflow-hidden rounded border border-line bg-card p-4">
                  <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                    Monthly returns
                  </h2>
                  <MonthlyHeatmap rows={result.data.monthlyReturns} />
                </section>
                <section className="min-w-0 overflow-hidden rounded border border-line bg-card p-4">
                  <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                    Parameter sensitivity
                  </h2>
                  {sweep ? <SweepHeatmap sweep={sweep} /> : <p className="text-sm text-muted">Sweep unavailable.</p>}
                </section>
              </div>

              <section className="rounded border border-line bg-card p-4">
                <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  In-sample vs out-of-sample · split {result.data.splitDate}
                </h2>
                <MetricsTable
                  full={result.data.full}
                  ins={result.data.inSample}
                  oos={result.data.outOfSample}
                />
              </section>

              <section className="rounded border border-line bg-card p-4">
                <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  Trade log
                </h2>
                <TradeLog trades={result.data.trades} />
              </section>
            </>
          )}

          <footer className="rounded border border-line bg-card p-4 text-xs leading-5 text-muted">
            <p>{dataset.attribution}</p>
            <p className="mt-2">
              Historical simulation for quantitative research and education only;
              not financial advice.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
