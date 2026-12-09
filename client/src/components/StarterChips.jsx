export default function StarterChips({ questions, onPick }) {
  return (
    <div className="afm-starters">
      {questions.map((q) => (
        <button key={q} type="button" className="afm-chip" onClick={() => onPick(q)}>
          {q}
        </button>
      ))}
    </div>
  );
}
