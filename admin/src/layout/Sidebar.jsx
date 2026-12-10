import { Fragment } from "react";
import { NavLink } from "react-router-dom";
import AssistantPortrait from "../components/AssistantPortrait";
import Icon from "../components/Icon";
import { NAV_GROUPS } from "./navigation";

/* NavLink sets aria-current="page" on the active link. */
export default function Sidebar({ open, badges, onSignOut, onNavigate }) {
  return (
    <aside className={open ? "side is-open" : "side"}>
      <div className="side__brand">
        <AssistantPortrait />
        <div><b>Freelance Market</b><span>Assistant admin</span></div>
      </div>
      <nav className="nav" aria-label="Admin pages">
        {NAV_GROUPS.map((group) => (
          <Fragment key={group.label}>
            <div className="nav__group">{group.label}</div>
            {group.items.map((item) => (
              <NavLink key={item.path} to={item.path} onClick={onNavigate}>
                <Icon name={item.icon} />
                {item.label}
                {badges[item.path] > 0 && <em>{badges[item.path]}</em>}
              </NavLink>
            ))}
          </Fragment>
        ))}
      </nav>
      <div className="side__foot">
        <button type="button" onClick={onSignOut}>
          <Icon name="signOut" />
          Sign out
        </button>
      </div>
    </aside>
  );
}
