import { useState } from "react";
import config from "../config";
import useChat from "../hooks/useChat";
import ChatScreen from "./ChatScreen";
import WelcomeScreen from "./WelcomeScreen";

/* config.colors -> CSS variables, e.g. skyDeep -> --afm-sky-deep */
const colorVars = Object.fromEntries(
  Object.entries(config.colors).map(([key, value]) => [
    "--afm-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
    value,
  ])
);

/* The card: shows the cover page first, then the chat. */
export default function ChatWidget() {
  const [chatOpen, setChatOpen] = useState(false);
  const { messages, typing, showStarters, start, ask } = useChat();

  function handleStart(question) {
    setChatOpen(true);
    start(question);
  }

  return (
    <section className="afm-widget" style={colorVars} aria-label={config.labels.widget}>
      {chatOpen ? (
        <ChatScreen messages={messages} typing={typing} showStarters={showStarters} onAsk={ask} />
      ) : (
        <WelcomeScreen onStart={handleStart} />
      )}
    </section>
  );
}
