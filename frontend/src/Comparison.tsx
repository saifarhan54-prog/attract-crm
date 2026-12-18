type Row = { label: string; value: number | null }

export function Comparison({ title, rows, money = false }: {
  title: string; rows: Row[]; money?: boolean
}) {
  const max = Math.max(0, ...rows.map(row => row.value ?? 0))
  return <figure className="comparison">
    <figcaption>{title}</figcaption>
    {rows.map(({ label, value }) => <div key={label}>
      <span>{label}</span>
      <i aria-hidden="true"><b style={{ width: (max && value ? value / max * 100 : 0) + "%" }} /></i>
      <strong>{value == null ? "N/A" : (money ? "\u20b9" : "") + value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong>
    </div>)}
    {!rows.length && <small>No records in this period</small>}
  </figure>
}
