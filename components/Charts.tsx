import { fmtNum } from '@/lib/format';

export function Sparkline({ values, width = 96, height = 28, invert = false }: { values: (number | null)[] | null | undefined; width?: number; height?: number; invert?: boolean }) {
  const v = (values ?? []).filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (v.length < 2) return <span className="faint small">—</span>;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const pts = v.map((n, i) => {
    const x = (i / (v.length - 1)) * (width - 4) + 2;
    const norm = (n - min) / span;
    const y = 2 + (invert ? norm : 1 - norm) * (height - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const rising = invert ? v[v.length - 1] <= v[0] : v[v.length - 1] >= v[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={rising ? 'var(--pos)' : 'var(--neg)'} strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

type Point = { label: string; value: number | null };

export function LineChart({ id, points, color = 'var(--accent)', height = 200 }: { id: string; points: Point[]; color?: string; height?: number }) {
  const W = 640;
  const H = height;
  const pad = { l: 48, r: 12, t: 12, b: 26 };
  const valid = points.map((p, i) => ({ ...p, i })).filter((p): p is Point & { i: number; value: number } => p.value != null && Number.isFinite(p.value));
  if (valid.length < 2) {
    return <div className="empty small">Not enough history yet. This fills in after a few daily scrapes.</div>;
  }
  const min = Math.min(...valid.map((p) => p.value));
  const max = Math.max(...valid.map((p) => p.value));
  const lo = min === max ? min - 1 : min - (max - min) * 0.08;
  const hi = min === max ? max + 1 : max + (max - min) * 0.08;
  const x = (i: number) => pad.l + (i / Math.max(points.length - 1, 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const line = valid.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(valid[valid.length - 1].i).toFixed(1)} ${H - pad.b} L${x(valid[0].i).toFixed(1)} ${H - pad.b} Z`;
  const ticks = [0, 0.5, 1].map((t) => lo + (hi - lo) * t);

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img">
      <defs>
        <linearGradient id={`g-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray="3 4" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--faint)">
            {fmtNum(t)}
          </text>
        </g>
      ))}
      <path d={area} fill={`url(#g-${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
      {valid.map((p) => (
        <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r={3} fill="var(--panel)" stroke={color} strokeWidth={1.6}>
          <title>{`${p.label}: ${fmtNum(p.value)}`}</title>
        </circle>
      ))}
      <text x={pad.l} y={H - 6} fontSize="11" fill="var(--faint)">
        {points[0].label}
      </text>
      <text x={W - pad.r} y={H - 6} fontSize="11" fill="var(--faint)" textAnchor="end">
        {points[points.length - 1].label}
      </text>
    </svg>
  );
}
