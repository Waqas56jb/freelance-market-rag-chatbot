export default function StatTile({ label, value, note }) {
  return (
    <div className="tile">
      <div className="tile__label">{label}</div>
      <div className="tile__value">{value}</div>
      <div className="tile__note">{note}</div>
    </div>
  );
}
