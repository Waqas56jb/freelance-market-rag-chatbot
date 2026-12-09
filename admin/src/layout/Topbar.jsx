import Icon from "../components/Icon";
import StatusPill from "../components/StatusPill";

export default function Topbar({ title, subtitle, session, onMenu }) {
  return (
    <header className="top">
      <button type="button" className="top__menu" aria-label="Open menu" onClick={onMenu}>
        <Icon name="menu" />
      </button>
      <div className="top__title">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {/* Remove when adminApi.js calls the real server. */}
      <StatusPill tone="warn">Sample data</StatusPill>
      <select className="select" aria-label="Market">
        {session.markets.map((market) => (
          <option key={market.name} disabled={!market.available}>{market.name}</option>
        ))}
      </select>
      <div className="top__me" title={session.user.title}>{session.user.initials}</div>
    </header>
  );
}
