/* Labelled horizontal bars. items: [{ label, value }]; the largest value fills the track. */
export default function HorizontalBars({ items }) {
  const max = Math.max(...items.map((item) => item.value));

  return (
    <div className="hbars">
      {items.map((item) => (
        <div className="hbar" key={item.label}>
          <span>{item.label}</span>
          <b>{item.value}</b>
          <div className="hbar__track"><i style={{ width: `${(item.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
