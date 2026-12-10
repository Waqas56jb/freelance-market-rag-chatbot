import { useRef, useState } from "react";
import { Card, CardHead } from "../components/Card";
import DataTable from "../components/DataTable";
import Icon from "../components/Icon";
import StatTile from "../components/StatTile";
import StatusPill from "../components/StatusPill";
import { useToast } from "../components/Toast";
import useApiData from "../hooks/useApiData";
import * as api from "../services/adminApi";

const loadKnowledge = () => Promise.all([api.getKnowledgeStats(), api.getPageTypes(), api.getKnowledgePages()]);

export default function KnowledgeBase() {
  const [data, setData] = useApiData(loadKnowledge);
  const [url, setUrl] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const urlRef = useRef(null);
  const showToast = useToast();

  if (!data) return null;
  const [stats, types, pages] = data;

  /* Errors are shown by the API layer as a toast; the list stays as it was. */
  async function update(request, message) {
    try {
      const updated = await request;
      setData([await api.getKnowledgeStats(), types, updated]);
      showToast(message);
    } catch {
      /* already reported */
    }
  }

  function handleAdd(e) {
    e.preventDefault();
    const value = url.trim();
    if (!value) {
      urlRef.current.focus();
      return;
    }
    setUrl("");
    update(api.addKnowledgePage(value), "Page added and indexed");
  }

  function toggleExcluded(page) {
    const exclude = page.status !== "Excluded";
    update(api.setKnowledgePageExcluded(page.id, exclude), exclude ? "Page excluded from answers" : "Page included again");
  }

  const query = search.trim().toLowerCase();
  const shown = pages.filter((p) => (!query || (p.title + p.path).toLowerCase().includes(query)) && (!type || p.type === type));

  const columns = [
    { label: "Page", cell: (p) => <>{p.title}<span className="sub">{p.path}</span></> },
    { label: "Type", cell: (p) => <StatusPill tone="plain">{p.type}</StatusPill> },
    { label: "Chunks", className: "num", cell: (p) => (p.status === "Excluded" ? 0 : p.chunks) },
    { label: "Last synced", className: "nowrap", cell: (p) => p.lastSynced },
    { label: "Status", cell: (p) => <StatusPill>{p.status}</StatusPill> },
    {
      label: "",
      className: "actions",
      cell: (p) => {
        const excluded = p.status === "Excluded";
        return (
          <>
            <button type="button" className="btn btn--ghost btn--small" disabled={excluded} onClick={() => update(api.resyncKnowledgePage(p.id), "Page re-synced")}>
              Re-sync
            </button>{" "}
            <button type="button" className={excluded ? "btn btn--small btn--ghost" : "btn btn--small btn--danger"} onClick={() => toggleExcluded(p)}>
              {excluded ? "Include" : "Exclude"}
            </button>
          </>
        );
      },
    },
  ];

  return (
    <section className="page">
      <div className="grid g4">
        {stats.map((s) => <StatTile key={s.label} {...s} />)}
      </div>

      <Card>
        <CardHead title="Add a page" hint="Paste any public URL from the website. It is read, split and indexed." />
        <form className="row" onSubmit={handleAdd}>
          <input
            ref={urlRef}
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            type="url"
            placeholder="https://www.australiafreelancemarket.com.au/…"
            aria-label="Page URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <button className="btn" type="submit">Add page</button>
        </form>
      </Card>

      <div className="toolbar">
        <input className="input input--search" type="search" placeholder="Search pages" aria-label="Search pages" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="select" aria-label="Page type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {types.map((t) => <option key={t}>{t}</option>)}
        </select>
        <button type="button" className="btn btn--ghost spacer" onClick={() => update(api.resyncAllKnowledgePages(), "Re-sync started. The whole site is read again in the background (about 10 minutes).")}>
          <Icon name="sync" />
          Re-sync all
        </button>
      </div>

      <DataTable columns={columns} rows={shown} empty="No pages match. Clear the search or add the page by URL." />
    </section>
  );
}
