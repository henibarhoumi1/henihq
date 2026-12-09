import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRecurring, useSettings } from "@/lib/api";
import { iso, nextDate, rateOf } from "@/lib/money";
import { must, supabase } from "@/lib/supabase";

/**
 * Recurring bills and income make their own planned entries up to 30 days ahead, once each. Runs when
 * Money or Today opens.
 */
export function useRecurringSync() {
  const rec = useRecurring().data;
  const fx = useSettings().data?.fx;
  const qc = useQueryClient();
  const ran = useRef(false);
  useEffect(() => {
    if (!rec || !fx || ran.current) return;
    ran.current = true;
    (async () => {
      const horizon = iso(new Date(Date.now() + 30 * 864e5));
      let made = 0;
      for (const r of rec) {
        let next = r.next_on;
        while (next <= horizon) {
          const exists = must(
            await supabase.from("entries").select("id").eq("recurring_id", r.id).eq("due_on", next).limit(1),
          ) as unknown[];
          if (!exists.length) {
            must(
              await supabase
                .from("entries")
                .insert({
                  kind: r.kind,
                  status: "planned",
                  title: r.title,
                  amount: r.amount,
                  currency: r.currency,
                  rate_to_tnd: rateOf(r.currency, fx),
                  account_id: r.account_id,
                  category_id: r.category_id,
                  hat: r.hat,
                  recurring_id: r.id,
                  due_on: next,
                }),
            );
            made++;
          }
          next = nextDate(next, r.every);
        }
        if (next !== r.next_on) must(await supabase.from("recurring").update({ next_on: next }).eq("id", r.id));
      }
      if (made) qc.invalidateQueries();
    })().catch(() => {
      ran.current = false;
    });
  }, [rec, fx, qc]);
}
