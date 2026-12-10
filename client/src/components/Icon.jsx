/* Line icons from the design. All share a 24x24 box and use currentColor. */
const PATHS = {
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  cost: <path d="M12 3v18M16.5 7.5c-.6-1.4-2.3-2.3-4.5-2.3-2.5 0-4.3 1.2-4.3 3.2 0 4.6 9.2 2.2 9.2 6.9 0 2-1.9 3.4-4.9 3.4-2.5 0-4.3-1-5-2.7" />,
  people: <><circle cx="8" cy="8.5" r="3.2" /><path d="M2.5 19c.4-3.2 2.6-5 5.5-5s5.1 1.8 5.5 5" /><circle cx="17.5" cy="9.5" r="2.5" /><path d="M15.8 14.300c2.9-.5 5.2 1.3 5.7 4.2" /></>,
  chevron: <path d="m9 6 6 6-6 6" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.100L4 20l1-4.600A8 8 0 1 1 21 12Z" />,
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  thumbUp: <path d="M7 11v9H4v-9h3Zm0 0 4-8a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1 6A2 2 0 0 1 17 20H7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  thumbDown: <path d="M17 13V4h3v9h-3Zm0 0-4 8a2 2 0 0 1-2-2v-4H6a2 2 0 0 1-2-2.3l1-6A2 2 0 0 1 7 4h10" />,
};

const BOLD = new Set(["chevron", "send", "close", "plus"]);

export default function Icon({ name }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={BOLD.has(name) ? 2.2 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
