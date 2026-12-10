import { useState } from "react";
import config from "../config";
import { sendFeedback } from "../services/chatApi";
import Icon from "./Icon";

/* Thumbs up / thumbs down. Only one can be pressed; changing it sends the new rating. */
export default function FeedbackButtons({ messageId, initial = null }) {
  const [vote, setVote] = useState(initial);
  const { labels } = config;

  function rate(rating) {
    if (rating === vote) return;
    setVote(rating);
    sendFeedback(messageId, rating);
  }

  return (
    <div className="afm-rate">
      <button type="button" aria-pressed={vote === "up"} aria-label={labels.helpful} onClick={() => rate("up")}>
        <Icon name="thumbUp" />
      </button>
      <button type="button" aria-pressed={vote === "down"} aria-label={labels.notHelpful} onClick={() => rate("down")}>
        <Icon name="thumbDown" />
      </button>
      {vote && <span className="afm-rate__thanks" role="status">{labels.thanks}</span>}
    </div>
  );
}
