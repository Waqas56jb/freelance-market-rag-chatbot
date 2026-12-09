import config from "../config";
import AssistantCharacter from "./AssistantCharacter";
import Icon from "./Icon";

/* Cover page. onStart(question?) opens the chat; a tapped question is asked after the greeting. */
export default function WelcomeScreen({ onStart }) {
  const { labels } = config;

  return (
    <div className="afm-welcome">
      <div className="afm-cover">
        <div className="afm-cover__bar">
          <span className="afm-brand">
            {config.logo && <img className="afm-brand__logo" src={config.logo} alt="" />}
            {config.brandName}
          </span>
          <span className="afm-live">{labels.online}</span>
        </div>
        <div className="afm-portrait" aria-hidden="true">
          <AssistantCharacter variant="portrait" />
        </div>
        <h1 className="afm-cover__title">{config.coverHeading}</h1>
        <p className="afm-cover__text">{config.coverText}</p>
      </div>

      <div className="afm-sheet">
        <p className="afm-sheet__label">{labels.popularQuestions}</p>
        <ul className="afm-qs">
          {config.popularQuestions.map((q) => (
            <li key={q.text}>
              <button type="button" className="afm-q" onClick={() => onStart(q.text)}>
                <span className="afm-q__icon"><Icon name={q.icon} /></span>
                {q.text}
                <Icon name="chevron" />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="afm-primary" onClick={() => onStart()}>
          <Icon name="chat" />
          {labels.startChatting}
        </button>
        <p className="afm-welcome__foot">{labels.coverFoot}</p>
      </div>
    </div>
  );
}
