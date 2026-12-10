import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { getSession } from "../services/adminApi";

const usd = (n) => `$${Number(n).toFixed(2)}`;

/* Warning at the top of every page once this month's AI spending passes 80% of the budget; red when the assistant has
   paused at 100%. Checked again on every page change, so a raised budget clears it. */
export default function BudgetBanner({ initial }) {
  const [budget, setBudget] = useState(initial);
  const { pathname } = useLocation();

  useEffect(() => {
    let active = true;
    getSession().then((s) => active && setBudget(s?.budget ?? null));
    return () => {
      active = false;
    };
  }, [pathname]);

  if (!budget || budget.level === "ok") return null;
  const stopped = budget.level === "stopped";
  return (
    <div className={stopped ? "budget-banner budget-banner--stopped" : "budget-banner"} role="alert">
      <strong>{stopped ? "The monthly AI budget is used up." : `${budget.percent}% of the monthly AI budget is used.`}</strong>{" "}
      {usd(budget.spentUsd)} of {usd(budget.monthlyBudget)} this month.{" "}
      {stopped
        ? "The assistant is paused and shows a short-break message to visitors until next month or until the budget is raised."
        : "At 100% the assistant pauses until next month."}{" "}
      {pathname !== "/model" && <Link to="/model">Change the budget</Link>}
    </div>
  );
}
