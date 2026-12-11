import { Card, CardTitle } from "../components/Card";
import RadioGroup from "../components/RadioGroup";
import Switch from "../components/Switch";
import { useToast } from "../components/Toast";
import WidgetPreview from "../components/WidgetPreview";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const TEXT_FIELDS = [
  { key: "assistantName", label: "Assistant name" },
  { key: "coverHeading", label: "Cover heading" },
  { key: "coverText", label: "Cover text" },
  { key: "greeting", label: "Greeting in the chat" },
];

const COLOR_FIELDS = [
  { key: "headerColor", label: "Header color" },
  { key: "buttonColor", label: "Button color" },
];

export default function WidgetSettings() {
  const [settings, setSettings] = useApiData(api.getWidgetSettings);
  const showToast = useToast();

  if (!settings) return null;

  const change = (patch) => setSettings({ ...settings, ...patch });

  function changeQuestion(index, value) {
    change({ popularQuestions: settings.popularQuestions.map((q, i) => (i === index ? value : q)) });
  }

  async function save() {
    try {
      setSettings(await api.saveWidgetSettings(settings));
      showToast("Widget settings saved. Live on the site within a minute.");
    } catch {
      /* already reported */
    }
  }

  async function copyCode(code) {
    try {
      await navigator.clipboard.writeText(code);
      showToast("Code copied");
    } catch {
      showToast("Select the code and copy it by hand");
    }
  }

  return (
    <section className="page">
      <div className="grid g21">
        <div className="stack">
          <Card className="stack">
            <h2>Text</h2>
            {TEXT_FIELDS.map((f) => (
              <label className="field" key={f.key}>
                <span>{f.label}</span>
                <input className="input" value={settings[f.key]} onChange={(e) => change({ [f.key]: e.target.value })} />
              </label>
            ))}
            <div className="field">
              <span>Popular questions</span>
              {settings.popularQuestions.map((q, i) => (
                <input key={i} className="input" value={q} aria-label={`Popular question ${i + 1}`} onChange={(e) => changeQuestion(i, e.target.value)} />
              ))}
            </div>
          </Card>

          <Card className="stack">
            <h2>Look and position</h2>
            <div className="grid g2">
              {COLOR_FIELDS.map((f) => (
                <div className="field" key={f.key}>
                  <span>{f.label}</span>
                  <div className="color">
                    <input type="color" value={settings[f.key]} aria-label={f.label} onChange={(e) => change({ [f.key]: e.target.value })} />
                    <span className="hint">{settings[f.key].toUpperCase()}</span>
                  </div>
                </div>
              ))}
            </div>
            <RadioGroup label="Chat icon position" name="pos" options={settings.positions} value={settings.position} onChange={(position) => change({ position })} />
            <Switch title="Floating chat icon" hint="On every page." checked={settings.floatingIcon} onChange={(floatingIcon) => change({ floatingIcon })} />
            <Switch
              title="AI search field on the site"
              hint={`Shown wherever the site has <div class="afm-search"></div>; opens the same chat.`}
              checked={settings.homepageSearch}
              onChange={(homepageSearch) => change({ homepageSearch })}
            />
            <label className="field">
              <span>Search field text</span>
              <input className="input" maxLength={120} value={settings.searchPlaceholder ?? ""} onChange={(e) => change({ searchPlaceholder: e.target.value })} />
            </label>
            <label className="field">
              <span>Short text, for fields narrower than 260 px (phones, narrow sidebars)</span>
              <input className="input" maxLength={60} value={settings.searchPlaceholderShort ?? ""} onChange={(e) => change({ searchPlaceholderShort: e.target.value })} />
            </label>
            <div className="row">
              <button type="button" className="btn" onClick={save}>Save changes</button>
            </div>
          </Card>

          <Card className="stack">
            <CardTitle title="Embed code" hint="Line 1 once per page, before the closing body tag of the site template (chat icon). Line 2 wherever the AI search field should appear, e.g. in place of the old search form." />
            <span className="hint">Line 1: chat icon and widget</span>
            <div className="code">{settings.embedCode}</div>
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => copyCode(settings.embedCode)}>Copy line 1</button>
            </div>
            <span className="hint">Line 2: AI search field</span>
            <div className="code">{settings.searchCode}</div>
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => copyCode(settings.searchCode)}>Copy line 2</button>
            </div>
          </Card>
        </div>

        <Card style={{ alignSelf: "start", position: "sticky", top: 86 }}>
          <h2>Preview</h2>
          <span className="hint">Updates as you type.</span>
          <WidgetPreview settings={settings} />
        </Card>
      </div>
    </section>
  );
}
