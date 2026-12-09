import BarChart from "../components/BarChart";
import { Card, CardHead } from "../components/Card";
import DataTable from "../components/DataTable";
import StatTile from "../components/StatTile";
import StatusPill from "../components/StatusPill";
import Switch from "../components/Switch";
import { useToast } from "../components/Toast";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const USAGE_COLUMNS = [
  { label: "Model", cell: (m) => m.model },
  { label: "Conversations", className: "num", cell: (m) => m.conversations },
  { label: "Tokens", className: "num", cell: (m) => m.tokens },
  { label: "Cost", className: "num", cell: (m) => m.cost },
];

const loadReports = () => Promise.all([api.getCostStats(), api.getDailyCost(), api.getModelUsage()]);

export default function ModelCost() {
  const [settings, setSettings] = useApiData(api.getModelSettings);
  const [reports] = useApiData(loadReports);
  const showToast = useToast();

  if (!settings || !reports) return null;
  const [stats, dailyCost, usage] = reports;

  const change = (patch) => setSettings({ ...settings, ...patch });

  async function save() {
    await api.saveModelSettings(settings);
    showToast("Model settings saved");
  }

  return (
    <section className="page">
      <div className="grid g3">
        {stats.map((s) => <StatTile key={s.label} {...s} />)}
      </div>
      <div className="grid g2">
        <Card className="stack">
          <CardHead title="OpenRouter" hint="You pay per use on your own account." style={{ marginBottom: 0 }}>
            {settings.connected && <StatusPill tone="ok">Connected</StatusPill>}
          </CardHead>
          <div className="field">
            <span>API key</span>
            <div className="row">
              <input className="input" style={{ flex: 1, minWidth: 160 }} value={settings.apiKeyMasked} readOnly aria-label="API key, hidden" />
              <button type="button" className="btn btn--ghost" onClick={() => showToast("Paste the new key, then save")}>Replace key</button>
            </div>
          </div>
          <label className="field">
            <span>Answer model <span className="hint">the list loads from your OpenRouter account</span></span>
            <select className="select" value={settings.model} onChange={(e) => change({ model: e.target.value })}>
              {settings.models.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Creativity <span className="hint">{settings.temperature}, lower sticks closer to the source</span></span>
            <input
              className="range"
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.temperature}
              onChange={(e) => change({ temperature: Number(e.target.value) })}
            />
          </label>
          <div className="grid g2">
            <label className="field">
              <span>Longest answer <span className="hint">tokens</span></span>
              <input className="input" type="number" value={settings.maxTokens} onChange={(e) => change({ maxTokens: e.target.value })} />
            </label>
            <label className="field">
              <span>Monthly budget <span className="hint">USD</span></span>
              <input className="input" type="number" value={settings.monthlyBudget} onChange={(e) => change({ monthlyBudget: e.target.value })} />
            </label>
          </div>
          <Switch
            title="Email me at 80% of the budget"
            hint="The assistant pauses at 100%."
            checked={settings.budgetAlert}
            onChange={(budgetAlert) => change({ budgetAlert })}
          />
          <div className="row">
            <button type="button" className="btn" onClick={save}>Save changes</button>
          </div>
        </Card>

        <div className="stack">
          <Card>
            <CardHead title="Cost per day" hint="Last 14 days, USD" />
            <BarChart labels={dailyCost.labels} values={dailyCost.values} format={(v) => "$" + v.toFixed(2)} unit="" />
          </Card>
          <Card>
            <CardHead title="Use by model" />
            <DataTable columns={USAGE_COLUMNS} rows={usage} />
          </Card>
        </div>
      </div>
    </section>
  );
}
