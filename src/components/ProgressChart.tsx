import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SessionResult } from "@/lib/store";

export function ProgressChart({ history }: { history: SessionResult[] }) {
  const rows = history.filter((r) => r.shots > 0).slice(-30).map((r, i) => ({ session: i + 1, accuracy: Math.round(r.accuracy * 100), drill: r.drillId }));
  if (rows.length < 2) return <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">Complete two shooting drills to see your accuracy trend.</div>;
  return <div className="h-52" aria-label="Accuracy over your last thirty measured sessions">
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} margin={{ top: 16, right: 12, left: -15, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="session" stroke="var(--border)" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} />
        <YAxis domain={[0, 100]} stroke="var(--border)" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} unit="%" />
        <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--foreground)" }} formatter={(v) => [`${v}%`, "Accuracy"]} />
        <Line dataKey="accuracy" type="monotone" stroke="var(--foreground)" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}