/** Key numbers with their labels. */
export default function StatRow({ stats }: { stats: { value: number | string; label: string }[] }) {
  return (
    <dl className="stat-row">
      {stats.map((s) => (
        <div key={s.label} className="stat">
          <dd className="stat-number">{s.value}</dd>
          <dt className="stat-label">{s.label}</dt>
        </div>
      ))}
    </dl>
  );
}
