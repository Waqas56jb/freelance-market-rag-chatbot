import { useEffect, useRef } from "react";
import { getConversationTranscript } from "../services/adminApi";
import useApiData from "../hooks/useApiData";
import Icon from "./Icon";
import StatusPill from "./StatusPill";

/* Side panel with one conversation. Closes with Escape, the close button or a click on the backdrop. */
export default function ConversationDrawer({ conversation, onClose }) {
  const [messages] = useApiData(() => getConversationTranscript(conversation.id));
  const closeRef = useRef(null);
  const latestOnClose = useRef(onClose);

  useEffect(() => {
    latestOnClose.current = onClose;
  });

  /* On open: focus the close button and listen for Escape. On close: give focus back to the row. */
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current.focus();
    function onKey(e) {
      if (e.key === "Escape") latestOnClose.current();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, []);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" aria-label="Conversation">
        <div className="drawer__head">
          <div>
            <h2>{conversation.question}</h2>
            <p className="hint">{conversation.time}, {conversation.device}, {conversation.messages} messages</p>
          </div>
          <button ref={closeRef} type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer__body">
          {messages?.map((m, i) => (
            <div key={i} className={`msg msg--${m.role}`}>
              {m.text}
              {m.source && <small>Source: {m.source}</small>}
            </div>
          ))}
          {messages && (
            <div className="row" style={{ marginTop: 6 }}>
              <StatusPill>{conversation.result}</StatusPill>
              <StatusPill>{conversation.rating}</StatusPill>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
