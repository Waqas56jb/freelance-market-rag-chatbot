import { Card, CardHead, CardTitle } from "../components/Card";
import DataTable from "../components/DataTable";
import RadioGroup from "../components/RadioGroup";
import StatusPill from "../components/StatusPill";
import Switch from "../components/Switch";
import TagList from "../components/TagList";
import { useToast } from "../components/Toast";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const HISTORY_COLUMNS = [
  { label: "Started", cell: (r) => r.started },
  { label: "Duration", cell: (r) => r.duration },
  { label: "Pages read", className: "num", cell: (r) => r.pagesRead },
  { label: "New", className: "num", cell: (r) => r.added },
  { label: "Updated", className: "num", cell: (r) => r.updated },
  { label: "Removed", className: "num", cell: (r) => r.removed },
  { label: "Result", cell: (r) => <StatusPill>{r.result}</StatusPill> },
];

export default function CrawlSettings() {
  const [settings, setSettings] = useApiData(api.getCrawlSettings);
  const [history] = useApiData(api.getCrawlHistory);
  const showToast = useToast();

  if (!settings || !history) return null;

  const change = (patch) => setSettings({ ...settings, ...patch });
  const removeAt = (list, index) => list.filter((_, i) => i !== index);

  async function save() {
    try {
      setSettings(await api.saveCrawlSettings(settings));
      showToast("Schedule saved");
    } catch {
      /* already reported */
    }
  }

  async function runNow() {
    try {
      await api.startCrawl();
      showToast("Crawl started. This takes about 15 minutes.");
    } catch {
      /* already reported */
    }
  }

  return (
    <section className="page">
      <div className="grid g2">
        <Card className="stack">
          <CardTitle title="Schedule" hint="How often the website is read again for new and changed pages." />
          <RadioGroup label="Frequency" name="freq" options={settings.frequencies} value={settings.frequency} onChange={(frequency) => change({ frequency })} />
          <label className="field">
            <span>Start time <span className="hint">Sydney time, any minute; quiet night hours are best</span></span>
            <input
              className="input"
              type="time"
              step="60"
              list="crawl-start-times"
              value={settings.startTime}
              onChange={(e) => e.target.value && change({ startTime: e.target.value })}
            />
            <datalist id="crawl-start-times">
              {settings.startTimes.map((t) => <option key={t} value={t} />)}
            </datalist>
          </label>
          <div className="row">
            <button type="button" className="btn" onClick={save}>Save schedule</button>
            <button type="button" className="btn btn--ghost" onClick={runNow}>Run crawl now</button>
          </div>
        </Card>

        <Card className="stack">
          <CardTitle title="What to read" hint="Only public pages are read." />
          <label className="field">
            <span>Start URL</span>
            <input className="input" value={settings.startUrl} onChange={(e) => change({ startUrl: e.target.value })} />
          </label>
          <div className="field">
            <span>Include paths</span>
            <TagList tags={settings.includePaths} onRemove={(i) => change({ includePaths: removeAt(settings.includePaths, i) })} />
          </div>
          <div className="field">
            <span>Skip paths <span className="hint">from the site's robots.txt</span></span>
            <TagList tags={settings.skipPaths} onRemove={(i) => change({ skipPaths: removeAt(settings.skipPaths, i) })} />
          </div>
          <Switch title="Follow robots.txt" hint="Always on. Blocked paths are never read." checked disabled />
          <Switch
            title="Leave out birth year and gender"
            hint="These show on profiles but are not used in answers."
            checked={settings.leaveOutPersonalData}
            onChange={(leaveOutPersonalData) => change({ leaveOutPersonalData })}
          />
        </Card>
      </div>

      <Card>
        <CardHead title="Crawl history" />
        <DataTable columns={HISTORY_COLUMNS} rows={history} />
      </Card>
    </section>
  );
}
