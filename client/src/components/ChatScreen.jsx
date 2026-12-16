import { useEffect, useRef, useState } from "react";
import config from "../config";
import AiIcon from "./AiIcon";
import BotMessage from "./BotMessage";
import Icon from "./Icon";
import StarterChips from "./StarterChips";
import UserMessage from "./UserMessage";

/* Header, message list and input form. onAsk(text) returns false when the question could not be taken (it then stays in the input). */
export default function ChatScreen({ messages, typing, showStarters, onAsk, onRetry, onNewChat }) {
  const { labels } = config;
  const [draft, setDraft] = useState("");
  const logRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const log = logRef.current;
    log.scrollTop = log.scrollHeight;
  }, [messages, showStarters]);

  useEffect(() => {
    if (showStarters) inputRef.current.focus();
  }, [showStarters]);

  function handleSubmit(e) {
    e.preventDefault();
    const text = draft.trim();
    if (text && onAsk(text)) setDraft("");
  }

  return (
    <div className="afm-chat">
      <header className="afm-head">
        <div className="afm-face" aria-hidden="true">
          <AiIcon tone="dark" />
        </div>
        <div className="afm-head__text">
          <p className="afm-head__name">{config.assistantName}</p>
          {/* Only while an answer is being written; no "online" line (the client asked for none). */}
          {typing && (
            <p className="afm-head__status afm-head__status--typing" aria-live="polite">
              {labels.statusTyping}
            </p>
          )}
        </div>
        <button type="button" className="afm-new" onClick={onNewChat} title={labels.newChatHint}>
          <Icon name="plus" />
          <span>{labels.newChat}</span>
        </button>
      </header>

      <div className="afm-log" ref={logRef} aria-live="polite">
        {messages.map((m) => (m.role === "user" ? <UserMessage key={m.id} text={m.text} /> : <BotMessage key={m.id} {...m} onRetry={() => onRetry(m.id)} />))}
        {showStarters && <StarterChips questions={config.starterQuestions} onPick={onAsk} />}
      </div>

      <div className="afm-compose">
        <form onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            type="text"
            autoComplete="off"
            placeholder={labels.inputPlaceholder}
            aria-label={labels.inputPlaceholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="afm-send" type="submit" aria-label={labels.send}>
            <Icon name="send" />
          </button>
        </form>
        <p className="afm-legal">{labels.legal}</p>
      </div>
    </div>
  );
}
