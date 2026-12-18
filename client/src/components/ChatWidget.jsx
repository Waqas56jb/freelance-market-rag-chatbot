import { useEffect, useRef } from "react";
import config from "../config";
import useChat from "../hooks/useChat";
import { loadHistory } from "../services/chatApi";
import ChatScreen from "./ChatScreen";
import Icon from "./Icon";

/* config.colors -> CSS variables, e.g. skyDeep -> --afm-sky-deep. Read at render time: the server may change them. */
const colorVars = () =>
  Object.fromEntries(
    Object.entries(config.colors).map(([key, value]) => ["--afm-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()), value])
  );

/* The card opens straight in the chat (no cover page, the client asked for none): the greeting and the suggested
   questions at once; a saved conversation (same browser, active within 24 h) replaces them when it arrives, unless the
   visitor has already asked something.
   Embedded on a site: question (from the search bar) is asked at once; onClose adds a close button. */
export default function ChatWidget({ question, onQuestionTaken, onClose }) {
  const { messages, typing, showStarters, start, ask, retry, newChat } = useChat();
  const opening = useRef(question); // the question that opened the card (asked by start, not again below)

  /* Once, when the card is first shown. A question that opened it is asked right after the greeting. */
  useEffect(() => {
    start(opening.current || null, loadHistory());
    if (opening.current) onQuestionTaken?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Later questions from the search bar, while the card exists. */
  useEffect(() => {
    if (opening.current) return void (opening.current = null);
    if (!question) return;
    ask(question);
    onQuestionTaken?.();
    // Only a new question should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question]);

  return (
    <section className={onClose ? "afm-widget afm-widget--closable" : "afm-widget"} style={colorVars()} aria-label={config.labels.widget}>
      {onClose && (
        <button type="button" className="afm-close" aria-label={config.labels.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      )}
      <ChatScreen messages={messages} typing={typing} showStarters={showStarters} onAsk={ask} onRetry={retry} onNewChat={newChat} />
    </section>
  );
}
