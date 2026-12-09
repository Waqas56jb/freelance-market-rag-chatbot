import { useState } from "react";
import ConversationDrawer from "../components/ConversationDrawer";
import DataTable from "../components/DataTable";
import Icon from "../components/Icon";
import StatusPill from "../components/StatusPill";
import { useToast } from "../components/Toast";
import useApiData from "../hooks/useApiData";
import { getConversations } from "../services/adminApi";

const RESULTS = ["Answered", "No answer"];
const RATINGS = ["Helpful", "Not helpful", "No rating"];
const DATE_RANGES = ["Last 14 days", "Last 30 days", "This month"];

const COLUMNS = [
  { label: "Time", className: "nowrap", cell: (c) => c.time },
  { label: "First question", className: "q", cell: (c) => c.question },
  { label: "Messages", className: "num", cell: (c) => c.messages },
  { label: "Result", cell: (c) => <StatusPill>{c.result}</StatusPill> },
  { label: "Rating", cell: (c) => <StatusPill>{c.rating}</StatusPill> },
  { label: "Device", cell: (c) => c.device },
];

function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url));
}

export default function Conversations() {
  const [conversations] = useApiData(getConversations);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState("");
  const [rating, setRating] = useState("");
  const [openConversation, setOpenConversation] = useState(null);
  const showToast = useToast();

  if (!conversations) return null;

  const query = search.trim().toLowerCase();
  const shown = conversations.filter(
    (c) => (!query || c.question.toLowerCase().includes(query)) && (!result || c.result === result) && (!rating || c.rating === rating)
  );

  function exportCsv() {
    const header = ["Time", "First question", "Messages", "Result", "Rating", "Device"];
    downloadCsv("conversations.csv", [header, ...shown.map((c) => [c.time, c.question, c.messages, c.result, c.rating, c.device])]);
    showToast(`Exported ${shown.length} conversations`);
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
        {/* Date range has no effect on the sample data; the server will filter by it. */}
        <select className="select" aria-label="Date range">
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
      <p className="hint">Showing {shown.length} of {conversations.length} sample conversations</p>

      {openConversation && (
        <ConversationDrawer key={openConversation.id} conversation={openConversation} onClose={() => setOpenConversation(null)} />
      )}
    </section>
  );
}
