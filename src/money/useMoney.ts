import { useMemo } from "react";
import { useAccounts, useBalances, useEntries, useGoals, useScenarios, useSettings } from "@/lib/api";
import { iso, mil, monthBounds, monthTotals, rateOf, safeToSpend } from "@/lib/money";

/** Everything the money overview and Today need, worked out once. */
export function useMoney() {
  const { from, to } = monthBounds();
  const today = iso(new Date());
  const settings = useSettings();
  const accounts = useAccounts();
  const balances = useBalances();
  const entries = useEntries(from, to);
  const goals = useGoals();
  const scenarios = useScenarios();

  const view = useMemo(() => {
    const fx = settings.data?.fx ?? {};
    const accs = (accounts.data ?? [])
      .filter((a) => !a.archived)
      .map((a) => {
        const balance = balances.data?.[a.id] ?? a.opening_balance;
        return { ...a, balance, tnd: mil(balance * rateOf(a.currency, fx)) };
      });
    const totalTnd = mil(accs.reduce((s, a) => s + a.tnd, 0));
    const list = entries.data ?? [];
    const month = monthTotals(list, from, to);
    const planned = list.filter((e) => e.status === "planned");

    // Savings share of this month's income not yet moved into goals.
    const current = scenarios.data?.[0];
    const savingsPct = current?.buckets.find((b) => b.name.toLowerCase() === "savings")?.pct ?? 0;
    const movedThisMonth = (goals.data?.moves ?? [])
      .filter((m) => m.on_date >= from && m.on_date <= to)
      .reduce((s, m) => s + m.amount, 0);
    const savingsStillToSet = mil((month.inn * savingsPct) / 100 - movedThisMonth);

    const safe = safeToSpend({ totalTnd, planned, today, buffer: settings.data?.safe_buffer ?? 0, savingsStillToSet });
    return { accs, totalTnd, month, planned, safe, fx, today, from, to, list };
  }, [settings.data, accounts.data, balances.data, entries.data, goals.data, scenarios.data, from, to, today]);

  const loading = settings.isLoading || accounts.isLoading || balances.isLoading || entries.isLoading;
  const error = settings.error || accounts.error || balances.error || entries.error;
  return { ...view, loading, error, goals: goals.data, scenarios: scenarios.data };
}

export function shortDate(d: string | null): string {
  if (!d) return "";
  return new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
export function weekday(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short" }).toUpperCase();
}
