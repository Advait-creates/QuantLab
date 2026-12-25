"use client";

import { useMemo, useState } from "react";
import type { EquityPoint, SweepResult } from "@/lib/types";
import { num, pct } from "@/lib/format";

type Tooltip = { x: number; y: number; label: string } | null;

function extent(values: number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) return [min - 1, max + 1];
  return [min, max];
}

export function EquityChart({ points }: { points: EquityPoint[] }) {
  const [tip, setTip] = useState<Tooltip>(null);
  const width = 860;
  const height = 280;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;

  const geometry = useMemo(() => {
    const eq = points.map((p) => p.equity);
    const bm = points.map((p) => p.benchmark);
    const [min, max] = extent([...eq, ...bm]);
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;
    const x = (i: number) => padL + (i / Math.max(points.length - 1, 1)) * innerW;
    const y = (v: number) => padT + (1 - (v - min) / (max - min)) * innerH;
    const path = (vals: number[]) =>
      vals.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
    const split = points.findIndex((p) => !p.inSample);
    return { min, max, x, y, eqPath: path(eq), bmPath: path(bm), split };
  }, [points, padL, padR, padT, padB]);

  if (points.length === 0) return null;
  const splitX =
    geometry.split > 0 ? geometry.x(geometry.split) : width - padR;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        onMouseLeave={() => setTip(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const px = ((event.clientX - rect.left) / rect.width) * width;
          const i = Math.round(
            ((px - padL) / (width - padL - padR)) * (points.length - 1),
          );
          const idx = Math.min(points.length - 1, Math.max(0, i));
          const point = points[idx];
          setTip({
            x: geometry.x(idx),
            y: geometry.y(point.equity),
            label: `${point.date}  strategy ${num(point.equity, 3)}  SPY ${num(point.benchmark, 3)}`,
          });
        }}
      >
        <rect
          x={splitX}
          y={padT}
          width={Math.max(0, width - padR - splitX)}
          height={height - padT - padB}
          fill="rgba(61,214,198,0.08)"
        />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const value = geometry.min + (geometry.max - geometry.min) * (1 - t);
          const y = padT + t * (height - padT - padB);
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="#243041"
              />
              <text x={8} y={y + 4} fill="#8aa0b8" fontSize="12">
                {num(value, 2)}
              </text>
            </g>
          );
        })}
        <path d={geometry.bmPath} fill="none" stroke="#8aa0b8" strokeWidth="1.5" />
        <path d={geometry.eqPath} fill="none" stroke="#3dd6c6" strokeWidth="2" />
        {tip ? (
          <g>
            <line
              x1={tip.x}
              x2={tip.x}
              y1={padT}
              y2={height - padB}
              stroke="#3dd6c6"
              strokeDasharray="3 3"
            />
            <circle cx={tip.x} cy={tip.y} r="3.5" fill="#3dd6c6" />
          </g>
        ) : null}
      </svg>
      {tip ? (
        <div className="pointer-events-none absolute left-12 top-2 rounded border border-[#243041] bg-[#0b0f14] px-2 py-1 font-mono text-[11px] text-[#e8eef6]">
          {tip.label}
        </div>
      ) : null}
      <div className="mt-2 flex gap-4 font-mono text-[11px] text-[#8aa0b8]">
        <span className="text-[#3dd6c6]">Strategy</span>
        <span>SPY buy-and-hold</span>
        <span>Shaded region: out-of-sample</span>
      </div>
    </div>
  );
}

export function DrawdownChart({ points }: { points: EquityPoint[] }) {
  const [tip, setTip] = useState<Tooltip>(null);
  const width = 860;
  const height = 180;
  const pad = { l: 48, r: 16, t: 12, b: 24 };
  const dds = points.map((p) => p.drawdown);
  const maxDd = Math.max(...dds, 0.01);
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (i / Math.max(points.length - 1, 1)) * innerW;
  const y = (v: number) => pad.t + (v / maxDd) * innerH;
  const area =
    `M${x(0)},${y(0)} ` +
    points.map((p, i) => `L${x(i).toFixed(2)},${y(p.drawdown).toFixed(2)}`).join(" ") +
    ` L${x(points.length - 1)},${y(0)} Z`;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        onMouseLeave={() => setTip(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const px = ((event.clientX - rect.left) / rect.width) * width;
          const i = Math.round(
            ((px - pad.l) / (width - pad.l - pad.r)) * (points.length - 1),
          );
          const idx = Math.min(points.length - 1, Math.max(0, i));
          setTip({
            x: x(idx),
            y: y(points[idx].drawdown),
            label: `${points[idx].date}  DD -${pct(points[idx].drawdown)}`,
          });
        }}
      >
        {[0, 0.5, 1].map((t) => {
          const value = maxDd * t;
          const yy = y(value);
          return (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={yy} y2={yy} stroke="#243041" />
              <text x={8} y={yy + 4} fill="#8aa0b8" fontSize="12">
                {value === 0 ? "0.0%" : `-${(value * 100).toFixed(1)}%`}
              </text>
            </g>
          );
        })}
        <path d={area} fill="rgba(240,113,120,0.28)" stroke="#f07178" strokeWidth="1.4" />
        {tip ? <circle cx={tip.x} cy={tip.y} r="3" fill="#f07178" /> : null}
      </svg>
      {tip ? (
        <div className="pointer-events-none absolute left-12 top-2 rounded border border-[#243041] bg-[#0b0f14] px-2 py-1 font-mono text-[11px]">
          {tip.label}
        </div>
      ) : null}
    </div>
  );
}

export function MonthlyHeatmap({
  rows,
}: {
  rows: { year: number; month: number; value: number }[];
}) {
  const years = [...new Set(rows.map((r) => r.year))].sort();
  const lookup = new Map(rows.map((r) => [`${r.year}-${r.month}`, r.value]));
  const months = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

  function color(value: number | undefined) {
    if (value === undefined) return "#121821";
    const mag = Math.min(Math.abs(value) / 0.08, 1);
    if (value >= 0) return `rgba(62,207,142,${0.15 + mag * 0.75})`;
    return `rgba(240,113,120,${0.15 + mag * 0.75})`;
  }

  return (
    <div className="w-full max-w-full overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse font-mono text-[11px]">
        <thead>
          <tr>
            <th className="px-1 py-1 text-left text-[#8aa0b8]">Year</th>
            {months.map((m, i) => (
              <th key={`${m}-${i}`} className="px-1 py-1 text-[#8aa0b8]">
                {m}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year}>
              <td className="px-1 py-1 text-[#8aa0b8]">{year}</td>
              {months.map((_, i) => {
                const value = lookup.get(`${year}-${i + 1}`);
                return (
                  <td key={i} className="p-0.5">
                    <div
                      title={value === undefined ? "" : `${year}-${i + 1}: ${pct(value)}`}
                      className="flex h-7 items-center justify-center rounded-sm text-[10px] text-[#e8eef6]"
                      style={{ background: color(value) }}
                    >
                      {value === undefined ? "" : (value * 100).toFixed(1)}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 font-mono text-[10px] text-[#8aa0b8] sm:hidden">
        Swipe sideways to see every month.
      </p>
    </div>
  );
}

export function SweepHeatmap({ sweep }: { sweep: SweepResult }) {
  const lookup = new Map(sweep.cells.map((c) => [`${c.x}-${c.y}`, c.sharpe]));
  const values = sweep.cells
    .map((c) => c.sharpe)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const maxAbs = Math.max(...values.map((v) => Math.abs(v)), 0.5);

  function color(value: number | null) {
    if (value === null || !Number.isFinite(value)) return "#121821";
    const mag = Math.min(Math.abs(value) / maxAbs, 1);
    if (value >= 0) return `rgba(61,214,198,${0.12 + mag * 0.8})`;
    return `rgba(240,113,120,${0.12 + mag * 0.8})`;
  }

  return (
    <div className="w-full max-w-full overflow-x-auto">
      <p className="mb-2 font-mono text-[11px] text-[#8aa0b8]">
        Out-of-sample Sharpe · {sweep.yLabel} vs {sweep.xLabel}
      </p>
      <table className="border-collapse font-mono text-[11px]">
        <thead>
          <tr>
            <th className="px-2 py-1 text-left text-[#8aa0b8]">{sweep.yLabel}</th>
            {sweep.xValues.map((x) => (
              <th key={x} className="px-2 py-1 text-[#8aa0b8]">
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sweep.yValues.map((y) => (
            <tr key={y}>
              <td className="px-2 py-1 text-[#8aa0b8]">{y}</td>
              {sweep.xValues.map((x) => {
                const value = lookup.get(`${x}-${y}`) ?? null;
                return (
                  <td key={x} className="p-0.5">
                    <div
                      title={`${sweep.xLabel} ${x}, ${sweep.yLabel} ${y}: ${value === null ? "n/a" : num(value)}`}
                      className="flex h-9 w-14 items-center justify-center rounded-sm"
                      style={{ background: color(value) }}
                    >
                      {value === null ? "—" : num(value, 2)}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 font-mono text-[10px] text-[#8aa0b8] sm:hidden">
        Swipe sideways to see every parameter.
      </p>
    </div>
  );
}
