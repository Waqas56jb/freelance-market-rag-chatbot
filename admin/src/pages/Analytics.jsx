import { Link } from "react-router-dom";
import { Card } from "../components/Card";
import DataTable from "../components/DataTable";
import HorizontalBars from "../components/HorizontalBars";
import StatTile from "../components/StatTile";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const COLUMNS = [
  { label: "Question", cell: (q) => q.question },
  { label: "Asked", className: "num", cell: (q) => q.count },
  { label: "", className: "actions", cell: () => <Link className="btn btn--ghost btn--small" to="/knowledge">Add content</Link> },
];

const loadAnalytics = () => Promise.all([api.getAnalyticsStats(), api.getTopQuestions(), api.getUnansweredQuestions()]);

export default function Analytics() {
  const [data] = useApiData(loadAnalytics);

  if (!data) return null;
  const [stats, topQuestions, unanswered] = data;

  return (
    <section className="page">
      <div className="grid g3">
        {stats.map((s) => <StatTile key={s.label} {...s} />)}
      </div>
      <div className="grid g2">
        <Card>
          <h2>Top questions</h2>
          <span className="hint">Grouped by topic, last 14 days</span>
          <HorizontalBars items={topQuestions.map((q) => ({ label: q.topic, value: q.count }))} />
        </Card>
        <Card>
          <h2>Questions with no answer</h2>
          <span className="hint">The site has no content for these. Add a page or FAQ to fix them.</span>
          <DataTable columns={COLUMNS} rows={unanswered} />
        </Card>
      </div>
    </section>
  );
}
