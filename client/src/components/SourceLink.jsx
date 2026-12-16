import config from "../config";
import { linkProps } from "../utils/links";

export default function SourceLink({ label, url }) {
  return (
    <div className="afm-sources">
      {config.labels.source}
      <a href={url} {...linkProps(url)}>{label}</a>
    </div>
  );
}
