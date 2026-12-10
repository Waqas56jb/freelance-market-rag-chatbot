import { useEffect, useState } from "react";
import ConversationDrawer from "../components/ConversationDrawer";
import DataTable from "../components/DataTable";
import Icon from "../components/Icon";
import StatusPill from "../components/StatusPill";
import { useToast } from "../components/Toast";
import { exportConversations, getConversations } from "../services/adminApi";

const RESULTS = ["Answered", "Clarifying", "No answer"];
const RATINGS = ["Helpful", "Not helpful", "No rating"];
const DATE_RANGES = ["Last 14 days", "Last 30 days", "This month", "All time"];

const COLUMNS = [
  { label: "Time", className: "nowrap", cell: (c) => c.time },
  { label: "First question", className: "q", cell: (c) => c.question },
  { label: "Messages", className: "num", cell: (c) => c.messages },
  { label: "Result", cell: (c) => <StatusPill>{c.result}</StatusPill> },
  { label: "Rating", cell: (c) => <StatusPill>{c.rating}</StatusPill> },
  { label: "Device", cell: (c) => c.device },
];

export default function Conversations() {
  const [range, setRange] = useState(DATE_RANGES[0]);
  const [conversations, setConversations] = useState(null);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState("");
  const [rating, setRating] = useState("");
  const [openConversation, setOpenConversation] = useState(null);
  const showToast = useToast();

  /* The date range is filtered by the server; search, result and rating filter the loaded list at once. */
  useEffect(() => {
    let active = true;
    getConversations({ range }).then((list) => active && setConversations(list)).catch(() => active && setConversations([]));
    return () => {
      active = false;
    };
  }, [range]);

  if (!conversations) return null;

  const query = search.trim().toLowerCase();
  const shown = conversations.filter(
    (c) => (!query || c.question.toLowerCase().includes(query)) && (!result || c.result === result) && (!rating || c.rating === rating)
  );

  async function exportCsv() {
    try {
      const count = await exportConversations({ q: search.trim(), result, rating, range });
      showToast(`Exported ${count} conversations`);
    } catch {
      /* already reported */
    }
  }

  return (
    <section className="page">
      <div className="toolbar">
        <input className="input input--search" type="search" placeholder="Search questions" aria-label="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="select" aria-label="Result" value={result} onChange={(e) => setResult(e.target.value)}>
          <option value="">All results</option>
          {RESULTS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select className="select" aria-label="Rating" value={rating} onChange={(e) => setRating(e.target.value)}>
          <option value="">All ratings</option>
          {RATINGS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select className="select" aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value)}>
          {DATE_RANGES.map((r) => <option key={r}>{r}</option>)}
        </select>
        <button type="button" className="btn btn--ghost spacer" onClick={exportCsv}>
          <Icon name="download" />
          Export CSV
        </button>
      </div>

      <DataTable
        columns={COLUMNS}
        rows={shown}
        onRowClick={setOpenConversation}
        empty="No conversations match these filters. Clear the search or pick another filter."
      />
      <p className="hint">Showing {shown.length} of {conversations.length} conversations</p>

      {openConversation && (
        <ConversationDrawer key={openConversation.id} conversation={openConversation} onClose={() => setOpenConversation(null)} />
      )}
    </section>
  );
}
