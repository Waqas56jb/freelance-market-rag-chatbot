import { useEffect, useRef, useState } from "react";
import config from "../config";
import { sendMessage } from "../services/chatApi";

const STREAM_TICK_MS = 70;
const PARTS_PER_TICK = 2; /* one word plus the space after it */
const REPLY_DELAY_MS = 350;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* Messages state, busy state, sending and word-by-word streaming. */
export default function useChat() {
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(false);
  const [showStarters, setShowStarters] = useState(false);
  const busy = useRef(false);
  const nextId = useRef(0);
  const timer = useRef(null);

  useEffect(() => () => clearInterval(timer.current), []);

  function addMessage(message) {
    const id = nextId.current++;
    setMessages((list) => [...list, { id, ...message }]);
    return id;
  }

  function updateMessage(id, changes) {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...changes } : m)));
  }

  /* Streams answer.text into a new bot message, then shows its people, source and feedback buttons. */
  function streamBotMessage(answer, withFeedback) {
    return new Promise((resolve) => {
      const id = addMessage({ role: "bot", text: "", done: false });
      const parts = answer.text.split(/(\s+)/);
      let count = 0;
      setTyping(true);
      timer.current = setInterval(() => {
        count += PARTS_PER_TICK;
        const text = parts.slice(0, count).join("");
        if (count < parts.length) {
          updateMessage(id, { text });
          return;
        }
        clearInterval(timer.current);
        setTyping(false);
        updateMessage(id, { text, done: true, people: answer.people, source: answer.source, feedback: withFeedback });
        resolve();
      }, STREAM_TICK_MS);
    });
  }

  async function reply(text) {
    setShowStarters(false);
    addMessage({ role: "user", text });
    const [answer] = await Promise.all([sendMessage(text).catch(() => null), wait(REPLY_DELAY_MS)]);
    await streamBotMessage(answer?.text ? answer : { text: config.notFoundText }, true);
    busy.current = false;
  }

  /* Returns false when an answer is still streaming and the question was ignored. */
  function ask(text) {
    if (busy.current) return false;
    busy.current = true;
    reply(text);
    return true;
  }

  /* Shows the greeting. A question tapped on the cover page is asked right after it. */
  async function start(question) {
    busy.current = true;
    await streamBotMessage({ text: config.greeting }, false);
    busy.current = false;
    if (question) ask(question);
    else setShowStarters(true);
  }

  return { messages, typing, showStarters, start, ask };
}
