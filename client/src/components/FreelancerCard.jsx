import config from "../config";

export default function FreelancerCard({ name, rate, meta, tags, url, photo }) {
  return (
    <li>
      <img className="afm-fl__photo" src={photo} alt="" />
      <div>
        <div className="afm-fl__top">
          <span className="afm-fl__name">{name}</span>
          <span className="afm-fl__rate">{rate}</span>
        </div>
        <div className="afm-fl__meta">{meta}</div>
        <div className="afm-fl__tags">
          {tags.map((tag) => <span key={tag}>{tag}</span>)}
        </div>
        <a className="afm-fl__link" href={url} target="_blank" rel="noopener">
          {config.labels.viewProfile}
        </a>
      </div>
    </li>
  );
}
