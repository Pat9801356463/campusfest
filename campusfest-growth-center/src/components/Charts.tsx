"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";

export function FunnelChart({ steps }: { steps: { label: string; count: number; rate_from_previous: number | null; definition: string }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={steps} layout="vertical" margin={{ left: 20, right: 40 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey="label" width={150} tick={{ fontSize: 11 }} />
          <Tooltip content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as (typeof steps)[number];
            return (
              <div className="max-w-xs rounded border border-line bg-white p-2 text-xs shadow">
                <div className="font-semibold">{p.label}: {p.count}</div>
                {p.rate_from_previous !== null && <div>{Math.round(p.rate_from_previous * 100)}% of previous step</div>}
                <div className="mt-1 text-muted">{p.definition}</div>
              </div>
            );
          }} />
          <Bar dataKey="count" fill="#4338ca" radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 11 }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PaceChart({ data, goal }: { data: { date: string; confirmed: number; goal: number | null }[]; goal: number | null }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d: string) => d.slice(5)} minTickGap={20} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Line type="stepAfter" dataKey="confirmed" name="Confirmed partnerships" stroke="#4338ca" strokeWidth={2} dot={false} />
          <Line type="stepAfter" dataKey="goal" name="Goal in force" stroke="#e11d48" strokeDasharray="5 4" dot={false} />
          {goal !== null && <ReferenceLine y={goal} stroke="transparent" />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SegmentChart({ data }: { data: { name: string; opportunities: number; wins: number }[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="opportunities" name="Opportunities" fill="#c7d2fe" />
          <Bar dataKey="wins" name="Confirmed" fill="#4338ca" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
