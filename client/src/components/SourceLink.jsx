import config from "../config";

export default function SourceLink({ label, url }) {
  return (
    <div className="afm-sources">
      {config.labels.source}
      <a href={url} target="_blank" rel="noopener">{label}</a>
    </div>
  );
}
