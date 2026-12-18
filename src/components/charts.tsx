// TW Fitness Management — chart components (Recharts wrappers)
import React, { useState } from 'react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line,
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { Card, CardHeader } from './ui';
import { formatMoney, formatMoneyCompact, formatNumber } from '../lib/utils';

export const CHART_COLORS = ['#22A447', '#137A35', '#1D6FA5', '#6B4FBB', '#D98A1F', '#B23A6B', '#0E8C6A', '#8A6D1F'];

const gridProps = { strokeDasharray: '3 4', stroke: '#E7EEE8', vertical: false };
const axisStyle = { fontSize: 11, fill: '#718078', fontFamily: 'inherit' };

interface TooltipPayloadItem {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

function FancyTooltip({ active, payload, label, currency }: any) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: '#10201A', color: '#fff', borderRadius: 8, padding: '9px 12px',
        fontSize: 12, boxShadow: '0 8px 24px rgba(0,0,0,0.25)', minWidth: 120,
      }}
    >
      <div style={{ opacity: 0.65, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>
        {label}
      </div>
      {payload.map((p: any, i: number) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 3 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.color || p.fill, flex: 'none' }} />
          <span style={{ opacity: 0.8 }}>{p.name}</span>
          <span style={{ marginLeft: 'auto', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            {currency ? formatMoney(Number(p.value), currency) : formatNumber(Number(p.value))}
          </span>
        </div>
      ))}
    </div>
  );
}

export const ChartCard: React.FC<{ title: React.ReactNode; sub?: string; action?: React.ReactNode; height?: number; children: React.ReactNode; className?: string }> =
  ({ title, sub, action, height = 260, children, className }) => (
    <Card className={`chart-card ${className || ''}`}>
      <CardHeader title={title} sub={sub} action={action} />
      <div className="card-body" style={{ height, paddingTop: 14 }}>
        {children}
      </div>
    </Card>
  );

/* ---------- area / line ---------- */
export const AreaChartView: React.FC<{
  data: any[]; xKey: string; series: Array<{ key: string; name: string; color?: string }>;
  currency?: string; height?: number; stacked?: boolean;
}> = ({ data, xKey, series, currency, height = 220, stacked }) => (
  <ResponsiveContainer width="100%" height={height}>
    <AreaChart data={data} margin={{ top: 6, right: 8, left: 2, bottom: 0 }}>
      <defs>
        {series.map((s, i) => (
          <linearGradient key={s.key} id={`grad-${s.key}-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.color || CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0.28} />
            <stop offset="100%" stopColor={s.color || CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0.02} />
          </linearGradient>
        ))}
      </defs>
      <CartesianGrid {...gridProps} />
      <XAxis dataKey={xKey} tick={axisStyle} axisLine={{ stroke: '#E7EEE8' }} tickLine={false} />
      <YAxis tick={axisStyle} axisLine={false} tickLine={false} allowDecimals={false} width={56}
        tickFormatter={(v: any) => currency ? formatMoneyCompact(Number(v), currency) : formatNumber(Number(v))} />
      <Tooltip content={<FancyTooltip currency={currency} />} cursor={{ stroke: '#22A447', strokeOpacity: 0.25 }} />
      {series.length > 1 && (
        <Legend wrapperStyle={{ fontSize: 12, color: '#718078', paddingTop: 8 }} iconType="circle" iconSize={8} />
      )}
      {series.map((s, i) => (
        <Area
          key={s.key}
          type="monotone"
          dataKey={s.key}
          name={s.name}
          stroke={s.color || CHART_COLORS[i % CHART_COLORS.length]}
          strokeWidth={2.4}
          fill={`url(#grad-${s.key}-${i})`}
          stackId={stacked ? 'a' : undefined}
          animationDuration={900}
          animationEasing="ease-out"
          dot={false}
          activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#fff' }}
        />
      ))}
    </AreaChart>
  </ResponsiveContainer>
);

/* ---------- bars ---------- */
export const BarChartView: React.FC<{
  data: any[]; xKey: string; series: Array<{ key: string; name: string; color?: string }>;
  currency?: string; height?: number; stacked?: boolean; radius?: number;
}> = ({ data, xKey, series, currency, height = 220, stacked, radius = 5 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={data} margin={{ top: 6, right: 8, left: 2, bottom: 0 }} barGap={4}>
      <CartesianGrid {...gridProps} />
      <XAxis dataKey={xKey} tick={axisStyle} axisLine={{ stroke: '#E7EEE8' }} tickLine={false} />
      <YAxis tick={axisStyle} axisLine={false} tickLine={false} allowDecimals={false} width={56}
        tickFormatter={(v: any) => currency ? formatMoneyCompact(Number(v), currency) : formatNumber(Number(v))} />
      <Tooltip content={<FancyTooltip currency={currency} />} cursor={{ fill: 'rgba(34,164,71,0.07)' }} />
      {series.length > 1 && (
        <Legend wrapperStyle={{ fontSize: 12, color: '#718078', paddingTop: 8 }} iconType="circle" iconSize={8} />
      )}
      {series.map((s, i) => (
        <Bar
          key={s.key}
          dataKey={s.key}
          name={s.name}
          fill={s.color || CHART_COLORS[i % CHART_COLORS.length]}
          radius={[radius, radius, 0, 0]}
          stackId={stacked ? 'a' : undefined}
          animationDuration={850}
          animationEasing="ease-out"
          maxBarSize={34}
        />
      ))}
    </BarChart>
  </ResponsiveContainer>
);

/* ---------- donut ---------- */
export const DonutChart: React.FC<{
  data: Array<{ name: string; value: number; color?: string }>;
  height?: number; centerLabel?: string; centerSub?: string;
}> = ({ data, height = 220, centerLabel, centerSub }) => {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.value, 0);
  const active = hover !== null ? data[hover] : null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', width: '100%', maxWidth: '100%' }}>
      <div style={{ flex: '1 1 150px', minWidth: 140, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={2.5}
              cornerRadius={5}
              onMouseEnter={(_, i) => setHover(i)}
              onMouseLeave={() => setHover(null)}
              animationDuration={900}
              animationEasing="ease-out"
              stroke="none"
            >
              {data.map((d, i) => (
                <Cell key={d.name} fill={d.color || CHART_COLORS[i % CHART_COLORS.length]} opacity={hover === null || hover === i ? 1 : 0.35} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }: any) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload;
                return (
                  <div style={{ background: '#10201A', color: '#fff', borderRadius: 8, padding: '8px 11px', fontSize: 12 }}>
                    <strong>{d.name}</strong> — {d.value} ({total ? Math.round((d.value / total) * 100) : 0}%)
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div style={{ flex: '1 1 130px', minWidth: 125 }}>
        {(centerLabel || active) && (
          <div className="center" style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 22, fontWeight: 750, letterSpacing: '-0.02em' }}>
              {active ? active.value : centerLabel}
            </div>
            <div className="text-sm text-muted">{active ? active.name : centerSub}</div>
          </div>
        )}
        <div className="flex-col gap-6">
          {data.map((d, i) => (
            <div
              key={d.name}
              className="flex-between"
              style={{ fontSize: 12.5, cursor: 'default', opacity: hover === null || hover === i ? 1 : 0.5, transition: 'opacity 150ms' }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <span className="flex gap-6" style={{ color: 'var(--text-2)' }}>
                <span className="legend-dot" style={{ background: d.color || CHART_COLORS[i % CHART_COLORS.length] }} />
                {d.name}
              </span>
              <strong className="tabular">{total ? Math.round((d.value / total) * 100) : 0}%</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
