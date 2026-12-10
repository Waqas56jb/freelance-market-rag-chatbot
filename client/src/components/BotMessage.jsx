import { renderMarkdown } from "../utils/markdown";
import FeedbackButtons from "./FeedbackButtons";
import FreelancerCard from "./FreelancerCard";
import SourceLink from "./SourceLink";

import config from "../config";

/* Bot bubble. Typing dots until the first word arrives; the text streams in as Markdown; cards, source and rating
   buttons appear when it is complete. A failed answer offers "Try again". */
export default function BotMessage({ text, done, pending, failed, people, source, feedback, messageId, vote, onRetry }) {
  if (pending && !text) {
    return (
      <div className="afm-msg afm-msg--bot afm-typing" role="status" aria-label={config.labels.statusTyping}>
        <span />
        <span />
        <span />
      </div>
    );
  }
  return (
    <div className={failed ? "afm-msg afm-msg--bot afm-msg--failed" : "afm-msg afm-msg--bot"}>
      {/* Safe: renderMarkdown escapes all HTML before adding its own tags. */}
      <div className="afm-md" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
      {done && people?.length > 0 && (
        <ul className="afm-fl">
          {people.map((person) => <FreelancerCard key={person.url} {...person} />)}
        </ul>
      )}
      {done && source && <SourceLink label={source[0]} url={source[1]} />}
      {done && feedback && <FeedbackButtons messageId={messageId} initial={vote} />}
      {failed && (
        <button type="button" className="afm-retry" onClick={onRetry}>
          {config.labels.retry}
        </button>
      )}
    </div>
  );
}
