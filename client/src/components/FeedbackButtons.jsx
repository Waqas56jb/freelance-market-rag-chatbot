import { useState } from "react";
import config from "../config";
import Icon from "./Icon";

/* Thumbs up / thumbs down. Only one can be pressed. */
export default function FeedbackButtons() {
  const [vote, setVote] = useState(null);
  const { labels } = config;

  return (
    <div className="afm-rate">
      <button type="button" aria-pressed={vote === "up"} aria-label={labels.helpful} onClick={() => setVote("up")}>
        <Icon name="thumbUp" />
      </button>
      <button type="button" aria-pressed={vote === "down"} aria-label={labels.notHelpful} onClick={() => setVote("down")}>
        <Icon name="thumbDown" />
      </button>
    </div>
  );
}
