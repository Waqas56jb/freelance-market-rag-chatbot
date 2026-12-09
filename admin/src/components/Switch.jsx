/* On/off switch with a bold title and a hint line. */
export default function Switch({ title, hint, checked, onChange, disabled }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
      <i />
      <span>
        <b>{title}</b>
        <span className="hint">{hint}</span>
      </span>
    </label>
  );
}
