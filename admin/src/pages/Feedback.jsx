import { Card, CardHead } from "../components/Card";
import DataTable from "../components/DataTable";
import StatTile from "../components/StatTile";
import { useToast } from "../components/Toast";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const loadFeedback = () => Promise.all([api.getRatingSummary(), api.getUnhelpfulAnswers()]);

export default function Feedback() {
  const [data, setData] = useApiData(loadFeedback);
  const showToast = useToast();

  if (!data) return null;
  const [ratings, answers] = data;
  const total = ratings.helpful + ratings.notHelpful;
  const percent = (n) => (total ? Math.round((n / total) * 100) : 0);

  async function markReviewed(id) {
    try {
      const remaining = await api.markFeedbackReviewed(id);
      setData([ratings, remaining]);
      showToast("Marked as reviewed");
    } catch {
      /* already reported */
    }
  }

  const columns = [
    { label: "Question", className: "q", cell: (a) => a.question },
    { label: "Answer given", className: "q", cell: (a) => <span className="sub">{a.answer}</span> },
    { label: "Date", className: "nowrap", cell: (a) => a.date },
    {
      label: "",
      className: "actions",
      cell: (a) => <button type="button" className="btn btn--ghost btn--small" onClick={() => markReviewed(a.id)}>Mark reviewed</button>,
    },
  ];

  return (
    <section className="page">
      <div className="grid g21">
        <Card>
          <h2>Ratings</h2>
          <span className="hint">{total} answers rated in the last 14 days</span>
          <div className="split" role="img" aria-label={`${ratings.helpful} helpful, ${ratings.notHelpful} not helpful`}>
            <i style={{ flex: ratings.helpful }} />
            <i style={{ flex: ratings.notHelpful }} />
          </div>
          <div className="legend">
            <span>Helpful, {ratings.helpful} ({percent(ratings.helpful)}%)</span>
            <span>Not helpful, {ratings.notHelpful} ({percent(ratings.notHelpful)}%)</span>
          </div>
        </Card>
        <StatTile label="Waiting for review" value={answers.length} note="Answers rated not helpful" />
      </div>
      <Card>
        <CardHead title="Answers rated not helpful" hint="Read the answer, fix the source page or the prompt, then mark it reviewed." />
        <DataTable columns={columns} rows={answers} empty="Nothing to review. New not-helpful ratings will show here." />
      </Card>
    </section>
  );
}
