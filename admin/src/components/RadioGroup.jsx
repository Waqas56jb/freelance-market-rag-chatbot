/* Row of button-style radio options. */
export default function RadioGroup({ label, name, options, value, onChange }) {
  return (
    <div className="field">
      <span id={`${name}-label`}>{label}</span>
      <div className="radio" role="radiogroup" aria-labelledby={`${name}-label`}>
        {options.map((option) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
