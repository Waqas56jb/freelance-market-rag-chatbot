/* The assistant's sign: a speech bubble with three dots and a small sparkle, so it reads as an AI chat, not a person.
   tone "light": white bubble with blue dots, for dark backgrounds (the floating button).
   tone "dark": blue bubble with white dots, for light backgrounds (the chat header, the cover page). */
export default function AiIcon({ tone = "dark" }) {
  const bubble = tone === "light" ? "#fff" : "var(--afm-blue, #1B6A96)";
  const dots = tone === "light" ? "var(--afm-blue, #1B6A96)" : "#fff";
  return (
    <svg className="afm-ai-icon" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <path
        d="M21 9.5c9.4 0 17 6.2 17 14S30.4 37.5 21 37.5c-2 0-3.9-.3-5.6-.8L7.5 40.5l2.1-6.6C6.1 31.3 4 27.6 4 23.5c0-7.8 7.6-14 17-14Z"
        fill={bubble}
      />
      <circle cx="13.6" cy="23.6" r="2.7" fill={dots} />
      <circle cx="21" cy="23.6" r="2.7" fill={dots} />
      <circle cx="28.4" cy="23.6" r="2.7" fill={dots} />
      <path d="M38.5 1.5c.7 4.2 2.8 6.3 7 7-4.2.7-6.3 2.8-7 7-.7-4.2-2.8-6.3-7-7 4.2-.7 6.3-2.8 7-7Z" fill="#4CC3FF" />
    </svg>
  );
}
