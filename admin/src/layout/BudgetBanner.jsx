import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { getSession } from "../services/adminApi";

const usd = (n) => `$${Number(n).toFixed(2)}`;
const when = (iso) =>
  new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/* Warnings at the top of every page, checked again on every page change:
   - the AI provider (OpenRouter) refused a request because the key's daily spending limit or the account's credit is
     used up; cleared by the next answer that works;
   - this month's AI spending passed 80% of the budget; red when the assistant has paused at 100%. */
export default function BudgetBanner({ initial, initialProvider }) {
  const [budget, setBudget] = useState(initial);
  const [provider, setProvider] = useState(initialProvider);
  const { pathname } = useLocation();

  useEffect(() => {
    let active = true;
    getSession().then((s) => {
      if (!active) return;
      setBudget(s?.budget ?? null);
      setProvider(s?.provider ?? null);
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  const stopped = budget?.level === "stopped";
  return (
    <>
      {provider?.level === "refused" && (
        <div className="budget-banner budget-banner--stopped" role="alert" data-testid="provider-banner">
          <strong>{provider.provider} refused the last AI request: the key&apos;s daily spending limit or the account&apos;s credit is used up.</strong>{" "}
          Since {when(provider.refusedAt)} (Sydney time), visitors see a short-break message instead of answers. Raise the key&apos;s
          limit or add credit at openrouter.ai (Settings → API Keys, or Credits). This warning goes away after the next answer that works.
        </div>
      )}
      {budget && budget.level !== "ok" && (
        <div className={stopped ? "budget-banner budget-banner--stopped" : "budget-banner"} role="alert">
          <strong>{stopped ? "The monthly AI budget is used up." : `${budget.percent}% of the monthly AI budget is used.`}</strong>{" "}
          {usd(budget.spentUsd)} of {usd(budget.monthlyBudget)} this month.{" "}
          {stopped
            ? "The assistant is paused and shows a short-break message to visitors until next month or until the budget is raised."
            : "At 100% the assistant pauses until next month."}{" "}
          {pathname !== "/model" && <Link to="/model">Change the budget</Link>}
        </div>
      )}
    </>
  );
}
