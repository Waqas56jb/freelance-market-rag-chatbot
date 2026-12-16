import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import useApiData from "../hooks/useApiData";
import { getSession } from "../services/adminApi";
import BudgetBanner from "./BudgetBanner";
import { NAV_ITEMS } from "./navigation";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

/* Shell for every page after sign-in: sidebar, top bar, page. */
export default function AdminLayout({ onSignOut }) {
  const [session] = useApiData(getSession);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const page = NAV_ITEMS.find((item) => item.path === pathname) ?? NAV_ITEMS[0];

  /* New page: close the slide-in menu and start at the top. */
  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (!session) return null;

  return (
    <div className="app">
      <Sidebar open={menuOpen} badges={session.navBadges} onSignOut={onSignOut} onNavigate={() => setMenuOpen(false)} />
      {/* Small screens: tapping outside the open menu closes it. */}
      {menuOpen && <div className="side-scrim" onClick={() => setMenuOpen(false)} />}
      <div className="main">
        <Topbar title={page.label} subtitle={page.subtitle} session={session} onMenu={() => setMenuOpen((open) => !open)} />
        <BudgetBanner initial={session.budget} initialProvider={session.provider} />
        <Outlet />
      </div>
    </div>
  );
}
