/* Path tags, each with a remove button. */
export default function TagList({ tags, onRemove }) {
  return (
    <div className="tags">
      {tags.map((tag, i) => (
        <span className="tag" key={tag}>
          {tag}
          <button type="button" aria-label={`Remove ${tag}`} onClick={() => onRemove(i)}>×</button>
        </span>
      ))}
    </div>
  );
}
