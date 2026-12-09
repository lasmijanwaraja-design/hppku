import React from 'react';
import { formatNumberId, formatRupiah } from '../utils/calculations';

interface CostBreakdownChartProps {
  rawMaterial: number;
  iceWater: number;
  packaging: number;
  overhead: number;
  profit: number;
  sellingPrice: number;
  modeLabel?: string;
}

export const CostBreakdownChart: React.FC<CostBreakdownChartProps> = ({
  rawMaterial,
  iceWater,
  packaging,
  overhead,
  profit,
  sellingPrice,
  modeLabel = 'Takeaway',
}) => {
  const positiveProfit = Math.max(0, profit);
  const totalBase = Math.max(1, rawMaterial + iceWater + packaging + overhead + positiveProfit);

  const segments = [
    {
      key: 'raw',
      label: 'Bahan Utama',
      value: rawMaterial,
      color: '#5C3A21', // Espresso Brown
      dotClass: 'bg-[#5C3A21]',
    },
    {
      key: 'ice',
      label: 'Es Batu & Air',
      value: iceWater,
      color: '#0284C7', // Sky-600
      dotClass: 'bg-sky-600',
    },
    {
      key: 'pkg',
      label: 'Kemasan',
      value: packaging,
      color: '#475569', // Slate-600
      dotClass: 'bg-slate-600',
    },
    {
      key: 'ovh',
      label: 'Overhead',
      value: overhead,
      color: '#D97706', // Amber-600
      dotClass: 'bg-amber-600',
    },
    {
      key: 'profit',
      label: profit < 0 ? 'Defisit (Rugi)' : 'Profit Bersih',
      value: positiveProfit,
      color: profit < 0 ? '#E11D48' : '#059669', // Rose-600 or Emerald-600
      dotClass: profit < 0 ? 'bg-rose-600' : 'bg-emerald-600',
    },
  ];

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulativePercent = 0;

  const marginPercent = sellingPrice > 0 ? (profit / sellingPrice) * 100 : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Komposisi Modal &amp; Profit</h3>
          <p className="text-[11px] text-slate-500">Simulasi skema {modeLabel}</p>
        </div>
        <span className="text-xs font-mono font-semibold tabular-nums text-slate-700">
          {sellingPrice > 0 ? formatRupiah(sellingPrice) : 'Rp0'}
        </span>
      </div>

      {/* Stacked horizontal bar */}
      <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex mb-5">
        {segments.map((seg) => {
          const pct = (seg.value / totalBase) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={seg.key}
              style={{ width: `${pct}%`, backgroundColor: seg.color }}
              className="h-full transition-all duration-200"
              title={`${seg.label}: ${formatRupiah(seg.value)}`}
            />
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        {/* SVG Donut */}
        <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="transparent"
              stroke="#F1F5F9"
              strokeWidth="16"
            />
            {segments.map((seg) => {
              const fraction = seg.value / totalBase;
              if (fraction <= 0) return null;
              const strokeDasharray = `${fraction * circumference} ${circumference}`;
              const strokeDashoffset = -cumulativePercent * circumference;
              cumulativePercent += fraction;

              return (
                <circle
                  key={seg.key}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-300"
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
            <span className="text-[11px] font-medium text-slate-500">Margin</span>
            <span
              className={`text-lg font-bold font-mono tabular-nums leading-tight ${
                profit < 0
                  ? 'text-rose-600'
                  : marginPercent < 25
                  ? 'text-amber-600'
                  : 'text-emerald-600'
              }`}
            >
              {formatNumberId(marginPercent, 1)}%
            </span>
          </div>
        </div>

        {/* Legend & Breakdown */}
        <div className="w-full flex-1 space-y-2">
          {segments.map((seg) => {
            const displayVal = seg.key === 'profit' ? profit : seg.value;
            const pct = totalBase > 0 ? (seg.value / totalBase) * 100 : 0;
            return (
              <div key={seg.key} className="flex items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${seg.dotClass}`} />
                  <span className="text-slate-700 font-medium truncate">{seg.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  <span className="text-slate-400">
                    {seg.key === 'profit' && profit < 0 ? '0%' : `${formatNumberId(pct, 0)}%`}
                  </span>
                  <span
                    className={`font-semibold ${
                      seg.key === 'profit' && profit < 0 ? 'text-rose-600' : 'text-slate-900'
                    }`}
                  >
                    {formatRupiah(displayVal)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
