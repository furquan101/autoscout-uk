import React, { memo, useMemo, useEffect, useState, useRef } from 'react';
import { DepreciationPoint } from '../types';

interface Props {
  data: DepreciationPoint[];
}

const W = 380;
const H = 260;
const PAD = { top: 20, right: 16, bottom: 32, left: 52 };

const fmt = (v: number) =>
  v >= 1000 ? `£${(v / 1000 % 1 === 0 ? v / 1000 : (v / 1000).toFixed(1))}k` : `£${v}`;

const DepreciationChart: React.FC<Props> = memo(({ data }) => {
  const [ready, setReady] = useState(false);
  const [pathLength, setPathLength] = useState(3000);
  const [tooltip, setTooltip] = useState<{ i: number } | null>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(W);

  // Measure rendered container so we can compensate font sizes across screen sizes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      setContainerWidth(entries[0].contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Scale factor: how much the SVG shrinks/grows relative to its viewBox
  const svgScale = Math.max(containerWidth, 240) / W;
  // Target label size in screen px → convert to viewBox units
  const labelSize = 11 / svgScale;

  // Sort, normalise to future years, then enforce monotonically non-increasing values
  const sortedData = useMemo(() => {
    if (!data) return [];
    // Strip points with missing or non-finite values before any processing
    const valid = data.filter(p => typeof p.value === 'number' && isFinite(p.value) && p.value > 0);
    if (!valid.length) return [];
    const sorted = [...valid].sort((a, b) => parseInt(a.year) - parseInt(b.year));

    // Ensure all years are 2026+ (Gemini sometimes returns past depreciation history)
    const CURRENT_YEAR = 2026;
    const futurePoints = sorted.filter(p => parseInt(p.year) >= CURRENT_YEAR);
    // If fewer than 2 future points survive, remap the whole series starting at CURRENT_YEAR
    const normalised = futurePoints.length >= 2
      ? futurePoints
      : sorted.map((p, i) => ({ ...p, year: String(CURRENT_YEAR + i) }));

    // Pass 1: clamp any upward jumps
    let runningMin = normalised[0]?.value ?? Infinity;
    const clamped = normalised.map(point => {
      runningMin = Math.min(runningMin, point.value);
      return { ...point, value: runningMin };
    });

    // Pass 2: enforce strictly decreasing — each year must drop at least 2%
    let prevValue = clamped[0]?.value ?? 0;
    return clamped.map((point, i) => {
      if (i === 0) return point;
      const maxAllowed = Math.round(prevValue * 0.98);
      const newValue = Math.min(point.value, maxAllowed);
      prevValue = newValue;
      return { ...point, value: newValue };
    });
  }, [data]);

  // Measure real path length, then trigger animation on next two frames
  useEffect(() => {
    setReady(false);
    const raf1 = requestAnimationFrame(() => {
      if (pathRef.current) setPathLength(pathRef.current.getTotalLength());
      requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(raf1);
  }, [sortedData]);

  if (!sortedData.length) {
    return (
      <div className="h-48 flex items-center justify-center text-sm text-gray-400">
        No depreciation data available
      </div>
    );
  }

  const chartW = W - PAD.left - PAD.right;
  const chartH = H - PAD.top - PAD.bottom;

  const values = sortedData.map(d => d.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || maxVal * 0.5 || 1000;

  const yMin = Math.max(0, Math.floor((minVal - range * 0.12) / 500) * 500);
  const yMax = Math.ceil((maxVal + range * 0.08) / 500) * 500;
  const yRange = yMax - yMin || 1;

  const xOf = (i: number) =>
    PAD.left + (sortedData.length > 1 ? i / (sortedData.length - 1) : 0.5) * chartW;
  const yOf = (v: number) => PAD.top + (1 - (v - yMin) / yRange) * chartH;

  const linePath = sortedData
    .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(d.value).toFixed(1)}`)
    .join(' ');

  const fillPath = [
    linePath,
    `L${xOf(sortedData.length - 1).toFixed(1)},${(PAD.top + chartH).toFixed(1)}`,
    `L${xOf(0).toFixed(1)},${(PAD.top + chartH).toFixed(1)}Z`,
  ].join(' ');

  // 4 evenly-spaced Y-axis ticks
  const yTicks = Array.from({ length: 4 }, (_, i) =>
    Math.round((yMin + (yRange * i) / 3) / 500) * 500
  ).reverse();

  const activePoint = tooltip !== null ? sortedData[tooltip.i] : null;

  return (
    <div ref={containerRef} className="w-full select-none touch-pan-y" data-testid="depreciation-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        aria-label="Projected depreciation chart"
        style={{ display: 'block', overflow: 'visible' }}
        onMouseLeave={() => setTooltip(null)}
      >
        <defs>
          <linearGradient id="depGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.18} />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.01} />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines + Y labels */}
        {yTicks.map((tick, i) => (
          <g key={i}>
            <line
              x1={PAD.left} y1={yOf(tick)}
              x2={PAD.left + chartW} y2={yOf(tick)}
              stroke="#f3f4f6" strokeWidth={1.5}
            />
            <text
              x={PAD.left - 8} y={yOf(tick)}
              textAnchor="end" dominantBaseline="middle"
              fill="#9ca3af" fontSize={labelSize} fontWeight={400}
            >
              {fmt(tick)}
            </text>
          </g>
        ))}

        {/* X-axis labels */}
        {sortedData.map((d, i) => (
          <text
            key={d.year}
            x={xOf(i)} y={H - 6}
            textAnchor="middle"
            fill="#9ca3af" fontSize={labelSize} fontWeight={400}
          >
            {d.year}
          </text>
        ))}

        {/* Fill area — fades in as line draws */}
        <path
          d={fillPath}
          fill="url(#depGrad)"
          style={{
            opacity: ready ? 1 : 0,
            transition: ready ? 'opacity 0.9s ease 0.5s' : 'none',
          }}
        />

        {/* The line — draws left-to-right via stroke-dashoffset */}
        <path
          ref={pathRef}
          d={linePath}
          stroke="#3b82f6"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          style={{
            strokeDasharray: pathLength,
            strokeDashoffset: ready ? 0 : pathLength,
            transition: ready ? 'stroke-dashoffset 1.4s cubic-bezier(0.4, 0, 0.15, 1)' : 'none',
          }}
        />

        {/* Dots + hit targets */}
        {sortedData.map((d, i) => (
          <g
            key={d.year}
            onMouseEnter={() => setTooltip({ i })}
            onTouchStart={(e) => { e.preventDefault(); setTooltip({ i }); }}
            style={{ cursor: 'pointer' }}
          >
            {/* Transparent hit area */}
            <circle cx={xOf(i)} cy={yOf(d.value)} r={16} fill="transparent" />
            {/* Outer glow ring — shown on hover */}
            {tooltip?.i === i && (
              <circle
                cx={xOf(i)} cy={yOf(d.value)} r={8}
                fill="#3b82f6" fillOpacity={0.15}
              />
            )}
            {/* Visible dot */}
            <circle
              cx={xOf(i)} cy={yOf(d.value)} r={4}
              fill="white" stroke="#3b82f6" strokeWidth={2}
              style={{
                opacity: ready ? 1 : 0,
                transition: ready ? `opacity 0.3s ease ${0.9 + i * 0.09}s` : 'none',
              }}
            />
          </g>
        ))}

        {/* Tooltip */}
        {activePoint && tooltip !== null && (() => {
          const tw = 76;
          const th = 36;
          const cx = xOf(tooltip.i);
          const cy = yOf(activePoint.value);
          const tx = Math.min(Math.max(cx - tw / 2, PAD.left), W - PAD.right - tw);
          const ty = cy - th - 10;
          return (
            <g style={{ pointerEvents: 'none' }}>
              <rect x={tx} y={ty} width={tw} height={th} rx={6} fill="#1c3c95" />
              <text x={tx + tw / 2} y={ty + 12} textAnchor="middle" fill="rgba(255,255,255,0.6)" fontSize={8} fontWeight={300}>
                {activePoint.year}
              </text>
              <text x={tx + tw / 2} y={ty + 26} textAnchor="middle" fill="white" fontSize={11} fontWeight={400}>
                £{activePoint.value.toLocaleString()}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
});

DepreciationChart.displayName = 'DepreciationChart';

export default DepreciationChart;
