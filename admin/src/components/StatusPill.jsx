const TONES = {
  Answered: "ok",
  Helpful: "ok",
  Synced: "ok",
  Done: "ok",
  "No answer": "bad",
  "Not helpful": "bad",
  Stopped: "bad",
  Changed: "warn",
  Clarifying: "warn",
};

/* Status pill. The colour follows the text (Answered, No answer, Changed…), or pass tone: ok, warn, bad, plain. */
export default function StatusPill({ children, tone = TONES[children] }) {
  return <span className={tone ? `pill pill--${tone}` : "pill"}>{children}</span>;
}
