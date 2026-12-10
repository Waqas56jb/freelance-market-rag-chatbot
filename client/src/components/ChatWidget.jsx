import { useEffect, useRef, useState } from "react";
import config from "../config";
import useChat from "../hooks/useChat";
import { loadHistory } from "../services/chatApi";
import ChatScreen from "./ChatScreen";
import Icon from "./Icon";
import WelcomeScreen from "./WelcomeScreen";

/* config.colors -> CSS variables, e.g. skyDeep -> --afm-sky-deep. Read at render time: the server may change them. */
const colorVars = () =>
  Object.fromEntries(
    Object.entries(config.colors).map(([key, value]) => ["--afm-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()), value])
  );

/* The card: shows the cover page first, then the chat.
   Embedded on a site: question (from the search bar) opens the chat with that question; onClose adds a close button. */
export default function ChatWidget({ question, onQuestionTaken, onClose }) {
  const [chatOpen, setChatOpen] = useState(false);
  const { messages, typing, showStarters, start, ask, retry, newChat } = useChat();
  const started = useRef(false);
  /* Loaded once, when the card is first shown; also used when the chat is opened before it arrives. */
  const [history] = useState(() => loadHistory());

  function handleStart(q, saved = history) {
    started.current = true;
    setChatOpen(true);
    start(q, saved);
  }

  /* A saved conversation (same browser, active within 24 h) opens straight in the chat. */
  useEffect(() => {
    let live = true;
    history.then((history) => {
      if (live && history.length && !started.current) handleStart(null, history);
    });
    return () => {
      live = false;
    };
    // Once, when the card is first shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!question) return;
    if (chatOpen) ask(question);
    else handleStart(question);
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
      {chatOpen ? (
        <ChatScreen messages={messages} typing={typing} showStarters={showStarters} onAsk={ask} onRetry={retry} onNewChat={newChat} />
      ) : (
        <WelcomeScreen onStart={handleStart} />
      )}
    </section>
  );
}
