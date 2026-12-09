import { useState } from "react";

/* Rounds the top of the scale up: to the next 5 for counts, to the next 0.05 for small amounts. */
function scaleTop(max) {
  const step = max < 1 ? 20 : 0.2;
  return Math.ceil(max * 1.1 * step) / step;
}

/* One-series bar chart in plain HTML and CSS. Hover or keyboard focus shows the value. */
export default function BarChart({ labels, values, format, unit }) {
  const [tip, setTip] = useState(null);
  const top = scaleTop(Math.max(...values));

  function showTip(e, i) {
    const bar = e.currentTarget;
    setTip({ i, left: bar.offsetLeft + bar.offsetWidth / 2, top: bar.firstChild.offsetTop - 8 });
  }

  return (
    <div className="chart">
      <div className="chart__y">
        <span>{format(top)}</span>
        <span>{format(top / 2)}</span>
        <span>{format(0)}</span>
      </div>
      <div className="chart__plot">
        {values.map((value, i) => (
          <div
            key={i}
            className="bar"
            tabIndex={0}
            aria-label={`${labels[i]}: ${format(value)} ${unit}`}
            onMouseEnter={(e) => showTip(e, i)}
            onFocus={(e) => showTip(e, i)}
            onMouseLeave={() => setTip(null)}
            onBlur={() => setTip(null)}
          >
            <i style={{ height: `${(value / top) * 100}%` }} />
            {(i === 0 || i % 2 === 1) && <span>{labels[i]}</span>}
          </div>
        ))}
        {tip && (
          <div className="tip" style={{ left: tip.left, top: tip.top }}>
            {labels[tip.i]} <b>{format(values[tip.i])}</b> {unit}
          </div>
        )}
      </div>
    </div>
  );
}
