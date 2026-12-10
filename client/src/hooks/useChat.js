import { useEffect, useRef, useState } from "react";
import config from "../config";
import { loadHistory, startNewSession, streamMessage } from "../services/chatApi";

const RETRY_TEXT = "Sorry, I couldn't get an answer just now. Please try again.";

/* Messages, busy state, streaming answers from the server, the saved conversation and "New chat". */
export default function useChat() {
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(false);
  const [showStarters, setShowStarters] = useState(false);
  const busy = useRef(false);
  const chatGeneration = useRef(0); // bumped by "New chat", so a late history never brings the old chat back
  const pending = useRef(null); // one question typed while an answer was still coming
  const nextId = useRef(0);
  const abort = useRef(null);

  useEffect(() => () => abort.current?.abort(), []);

  function addMessage(message) {
    const id = nextId.current++;
    setMessages((list) => [...list, { id, ...message }]);
    return id;
  }

  function updateMessage(id, changes) {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...(typeof changes === "function" ? changes(m) : changes) } : m)));
  }

  const greeting = () => ({ id: nextId.current++, role: "bot", text: config.greeting, done: true });

  /* Sends text and streams the answer into a bot bubble. The bubble shows typing dots until the first word arrives. */
  async function reply(text) {
    setShowStarters(false);
    setTyping(true);
    const id = addMessage({ role: "bot", text: "", pending: true, done: false });
    const controller = new AbortController();
    abort.current = controller;
    const answer = await streamMessage(
      text,
      {
        onToken: (t) => updateMessage(id, (m) => ({ text: m.text + t, pending: false })),
        onReset: () => updateMessage(id, { text: "", pending: true }),
      },
      controller.signal
    );
    if (answer.aborted) return;
    if (answer.failed) {
      updateMessage(id, { text: answer.text || RETRY_TEXT, pending: false, done: true, failed: true, retry: text });
    } else {
      updateMessage(id, {
        text: answer.text,
        pending: false,
        done: true,
        people: answer.people,
        source: answer.source,
        messageId: answer.messageId,
        feedback: Boolean(answer.messageId),
      });
    }
    setTyping(false);
    finish();
  }

  /* Ready for the next question; a question typed meanwhile is sent now. */
  function finish() {
    busy.current = false;
    const queued = pending.current;
    pending.current = null;
    if (queued) ask(queued);
  }

  /* While an answer is coming, one question is kept and sent right after it.
     Returns false only when a second one is typed in that time (it stays in the input). */
  function ask(text) {
    if (busy.current) {
      if (pending.current) return false;
      pending.current = text;
      return true;
    }
    busy.current = true;
    addMessage({ role: "user", text });
    reply(text);
    return true;
  }

  /* "Try again" on a failed answer: the same question is sent again. */
  function retry(messageId) {
    if (busy.current) return;
    const failed = messages.find((m) => m.id === messageId);
    if (!failed?.retry) return;
    setMessages((list) => list.filter((m) => m.id !== messageId));
    busy.current = true;
    reply(failed.retry);
  }

  const restore = (history) =>
    history.map((m) => ({ id: nextId.current++, ...m, done: true, feedback: m.role === "bot" && Boolean(m.messageId), vote: m.rating ?? null }));

  /* Opens the chat: the greeting, then the saved conversation (if any). A question tapped on the cover is asked after it.
     saved: the history as an array (shown at once), or a promise of it. The chat is usable at once either way:
     a history that arrives later is shown only if nothing has been asked yet. */
  function start(question, saved = null) {
    const ready = Array.isArray(saved) ? saved : [];
    setMessages([greeting(), ...restore(ready)]);
    if (question) ask(question);
    else if (!ready.length) setShowStarters(true);
    if (Array.isArray(saved)) return;
    const session = chatGeneration.current;
    Promise.resolve(saved ?? loadHistory()).then((history) => {
      if (!history?.length || busy.current || session !== chatGeneration.current) return;
      setMessages((list) => (list.some((m) => m.role === "user") ? list : [greeting(), ...restore(history)]));
      setShowStarters(false);
    });
  }

  /* "New chat": a new session; the old conversation stays saved on the server for the admin. */
  function newChat() {
    abort.current?.abort();
    chatGeneration.current++;
    busy.current = false;
    pending.current = null;
    startNewSession();
    setTyping(false);
    setMessages([greeting()]);
    setShowStarters(true);
  }

  return { messages, typing, showStarters, start, ask, retry, newChat };
}
