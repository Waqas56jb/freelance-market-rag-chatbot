/* Round sign of the assistant: the same chat bubble with a sparkle as the chat widget (client/src/components/AiIcon.jsx).
   Used in the sidebar, on the sign-in page and in the widget preview. */
export default function AssistantPortrait() {
  return (
    <div className="portrait" aria-hidden="true">
      <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M21 9.5c9.4 0 17 6.2 17 14S30.4 37.5 21 37.5c-2 0-3.9-.3-5.6-.8L7.5 40.5l2.1-6.6C6.1 31.3 4 27.6 4 23.5c0-7.8 7.6-14 17-14Z"
          fill="var(--pv-main, #1B6A96)"
        />
        <circle cx="13.6" cy="23.6" r="2.7" fill="#fff" />
        <circle cx="21" cy="23.6" r="2.7" fill="#fff" />
        <circle cx="28.4" cy="23.6" r="2.7" fill="#fff" />
        <path d="M38.5 1.5c.7 4.2 2.8 6.3 7 7-4.2.7-6.3 2.8-7 7-.7-4.2-2.8-6.3-7-7 4.2-.7 6.3-2.8 7-7Z" fill="#4CC3FF" />
      </svg>
    </div>
  );
}
