import { useState } from "react";
import { Card, CardTitle } from "../components/Card";
import Switch from "../components/Switch";
import { useToast } from "../components/Toast";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

export default function PromptTone() {
  const [settings, setSettings] = useApiData(api.getPromptSettings);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState(null);
  const [asking, setAsking] = useState(false);
  const showToast = useToast();

  if (!settings) return null;

  const change = (patch) => setSettings({ ...settings, ...patch });

  async function save() {
    try {
      setSettings(await api.savePromptSettings(settings));
      showToast("Instructions saved");
    } catch {
      /* already reported */
    }
  }

  async function undo() {
    setSettings(await api.getPromptSettings());
    showToast("Restored the last saved version");
  }

  async function tryQuestion(e) {
    e.preventDefault();
    const text = question.trim();
    if (!text) return;
    setAsking(true);
    try {
      setReply(await api.testPrompt(text, settings));
    } catch {
      setReply(null);
    } finally {
      setAsking(false);
    }
  }

  return (
    <section className="page">
      <div className="grid g21">
        <Card className="stack">
          <CardTitle title="Instructions for the assistant" hint="This text is sent to the AI model before every conversation." />
          <label className="field">
            <span className="sr">System prompt</span>
            <textarea className="textarea" rows={11} value={settings.systemPrompt} onChange={(e) => change({ systemPrompt: e.target.value })} />
          </label>
          <div className="grid g2">
            <label className="field">
              <span>Tone</span>
              <select className="select" value={settings.tone} onChange={(e) => change({ tone: e.target.value })}>
                {settings.tones.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Answer length</span>
              <select className="select" value={settings.answerLength} onChange={(e) => change({ answerLength: e.target.value })}>
                {settings.answerLengths.map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Message when no answer is found</span>
            <textarea className="textarea" rows={3} value={settings.notFoundMessage} onChange={(e) => change({ notFoundMessage: e.target.value })} />
          </label>
          <div className="row">
            <button type="button" className="btn" onClick={save}>Save changes</button>
            <button type="button" className="btn btn--ghost" onClick={undo}>Undo changes</button>
          </div>
        </Card>

        <div className="stack">
          <Card className="stack">
            <h2>Answer rules</h2>
            <Switch title="Website content only" hint="Always on. Stops made-up answers." checked disabled />
            <Switch title="Show source links" hint="Under every answer." checked={settings.showSources} onChange={(showSources) => change({ showSources })} />
            <Switch
              title="Suggest freelancers"
              hint="Profile cards with rate and location."
              checked={settings.suggestFreelancers}
              onChange={(suggestFreelancers) => change({ suggestFreelancers })}
            />
          </Card>
          <Card className="stack">
            <CardTitle title="Try it" hint="Test a question with the text on the left before saving." />
            <form className="row" onSubmit={tryQuestion}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="Ask a test question"
                aria-label="Test question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <button className="btn btn--ghost" type="submit" disabled={asking}>{asking ? "Asking…" : "Ask"}</button>
            </form>
            {reply && (
              <div className="msg msg--bot">
                <b>{reply.title}</b> {reply.text}
              </div>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}
