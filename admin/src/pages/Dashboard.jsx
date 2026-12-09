import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import BarChart from "../components/BarChart";
import { Card, CardHead } from "../components/Card";
import ConversationDrawer from "../components/ConversationDrawer";
import DataTable from "../components/DataTable";
import StatTile from "../components/StatTile";
import StatusPill from "../components/StatusPill";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const COLUMNS = [
  { label: "Time", className: "nowrap", cell: (c) => c.time },
  { label: "First question", className: "q", cell: (c) => c.question },
  { label: "Messages", className: "num", cell: (c) => c.messages },
  { label: "Result", cell: (c) => <StatusPill>{c.result}</StatusPill> },
];

const loadDashboard = () =>
  Promise.all([
    api.getDashboardStats(),
    api.getDailyConversations(),
    api.getUnansweredQuestions(),
    api.getKnowledgeSummary(),
    api.getConversations(),
  ]);

export default function Dashboard() {
  const [data] = useApiData(loadDashboard);
  const [openConversation, setOpenConversation] = useState(null);

  if (!data) return null;
  const [stats, daily, unanswered, knowledge, conversations] = data;

  return (
    <section className="page">
      <div className="grid g4">
        {stats.map((s) => <StatTile key={s.label} {...s} />)}
      </div>

      <div className="grid g21">
        <Card className="card--fill">
          <CardHead title="Conversations per day" hint="Last 14 days">
            <Link className="btn btn--ghost btn--small" to="/analytics">Open analytics</Link>
          </CardHead>
          <BarChart labels={daily.labels} values={daily.values} format={(v) => String(Math.round(v))} unit="conversations" />
        </Card>
        <div className="stack">
          <Card>
            <CardHead title="Needs an answer">
              <Link className="btn btn--ghost btn--small" to="/analytics">See all</Link>
            </CardHead>
            <ul className="list">
              {unanswered.slice(0, 3).map((q) => (
                <li key={q.question}>
                  <span>{q.question}</span>
                  <StatusPill tone="plain">{q.count} times</StatusPill>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHead title="Knowledge base">
              <StatusPill tone="ok">{knowledge.status}</StatusPill>
            </CardHead>
            <dl className="kv">
              {knowledge.facts.map((f) => (
                <Fragment key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </Fragment>
              ))}
            </dl>
          </Card>
        </div>
      </div>

      <Card>
        <CardHead title="Latest conversations">
          <Link className="btn btn--ghost btn--small" to="/conversations">See all</Link>
        </CardHead>
        <DataTable columns={COLUMNS} rows={conversations.slice(0, 5)} onRowClick={setOpenConversation} />
      </Card>

      {openConversation && (
        <ConversationDrawer key={openConversation.id} conversation={openConversation} onClose={() => setOpenConversation(null)} />
      )}
    </section>
  );
}
