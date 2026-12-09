import { renderMarkdown } from "../utils/markdown";
import FeedbackButtons from "./FeedbackButtons";
import FreelancerCard from "./FreelancerCard";
import SourceLink from "./SourceLink";

/* Bot bubble. Text streams in as Markdown; extras appear once streaming is done. */
export default function BotMessage({ text, done, people, source, feedback }) {
  return (
    <div className="afm-msg afm-msg--bot">
      {/* Safe: renderMarkdown escapes all HTML before adding its own tags. */}
      <div className="afm-md" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
      {done && people?.length > 0 && (
        <ul className="afm-fl">
          {people.map((person) => <FreelancerCard key={person.url} {...person} />)}
        </ul>
      )}
      {done && source && <SourceLink label={source[0]} url={source[1]} />}
      {done && feedback && <FeedbackButtons />}
    </div>
  );
}
