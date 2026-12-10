import { useState } from "react";
import config from "../config";

/* Freelancers without a portrait (or whose photo fails to load) get their initial instead. */
export default function FreelancerCard({ name, rate, meta, tags = [], url, photo }) {
  const [broken, setBroken] = useState(false);
  return (
    <li>
      {photo && !broken ? (
        <img className="afm-fl__photo" src={photo} alt="" onError={() => setBroken(true)} />
      ) : (
        <span className="afm-fl__photo afm-fl__photo--initial" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
      )}
      <div>
        <div className="afm-fl__top">
          <span className="afm-fl__name">{name}</span>
          <span className="afm-fl__rate">{rate}</span>
        </div>
        <div className="afm-fl__meta">{meta}</div>
        {tags.length > 0 && (
          <div className="afm-fl__tags">
            {tags.map((tag) => <span key={tag}>{tag}</span>)}
          </div>
        )}
        <a className="afm-fl__link" href={url} target="_blank" rel="noopener">
          {config.labels.viewProfile}
        </a>
      </div>
    </li>
  );
}
