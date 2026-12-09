/* White card. className adds layout variants from the design: "stack", "card--fill". */
export function Card({ className = "", children, ...rest }) {
  return <div className={`card ${className}`.trim()} {...rest}>{children}</div>;
}

/* Heading with an optional hint under it. */
export function CardTitle({ title, hint }) {
  return (
    <div>
      <h2>{title}</h2>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

/* Card header row: title on the left, optional action (children) on the right. */
export function CardHead({ title, hint, style, children }) {
  return (
    <div className="card__head" style={style}>
      <CardTitle title={title} hint={hint} />
      {children}
    </div>
  );
}
