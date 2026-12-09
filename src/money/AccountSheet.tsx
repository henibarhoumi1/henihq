import { useState } from "react";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { useRemove } from "@/lib/api";
import { useSave } from "@/lib/api";
import type { Account } from "@/lib/money";
import { IconPicker } from "@/components/Thumb";

export function AccountSheet({ account, onClose }: { account?: Account | null; onClose: () => void }) {
  const save = useSave("accounts");
  const remove = useRemove("accounts");
  const [a, setA] = useState<Partial<Account>>(
    account ?? { name: "", detail: "", kind: "bank", currency: "TND", opening_balance: 0 },
  );
  const [err, setErr] = useState("");
  const set = (p: Partial<Account>) => setA((x) => ({ ...x, ...p }));
  async function submit() {
    if (!a.name?.trim()) return setErr("Name the account.");
    try {
      await save.mutateAsync({
        id: a.id,
        name: a.name.trim(),
        detail: a.detail ?? "",
        kind: a.kind,
        currency: a.currency,
        opening_balance: Number(a.opening_balance) || 0,
        archived: a.archived ?? false,
        icon: a.icon ?? "",
      });
      onClose();
    } catch (x) {
      setErr((x as Error).message);
    }
  }
  return (
    <Sheet
      title={account ? account.name : "New account"}
      onClose={onClose}
      foot={
        <>
          {account && (
            <Confirm
              ask="Tap again: delete (entries stay, without an account)"
              onConfirm={async () => {
                await remove.mutateAsync(account.id);
                onClose();
              }}
            />
          )}
          {account && (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await save.mutateAsync({ id: account.id, archived: !account.archived });
                onClose();
              }}
            >
              {account.archived ? "Bring back" : "Hide"}
            </button>
          )}
          <button type="button" className="btn dark" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      {!account && (
        <div className="chips">
          {[
            ["Bank", "bank", "Current account"],
            ["Cash", "cash", "Pocket"],
            ["Wafacash", "wallet", "Transfers"],
            ["D17", "wallet", "La Poste"],
            ["Flouci", "wallet", "Wallet"],
            ["Savings", "savings", "Put aside"],
            ["EUR account", "foreign", "Euros"],
          ].map(([n, k, d]) => (
            <button
              key={n}
              type="button"
              className={"chip" + (a.name === n ? " on" : "")}
              onClick={() =>
                set({ name: n, kind: k as Account["kind"], detail: d, currency: k === "foreign" ? "EUR" : "TND" })
              }
            >
              {n}
            </button>
          ))}
        </div>
      )}
      <Field label="Name">
        <input
          className="input"
          value={a.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Bank, Cash, Wafacash, D17…"
          autoFocus
        />
      </Field>
      <Field label="Detail">
        <input
          className="input"
          value={a.detail}
          onChange={(e) => set({ detail: e.target.value })}
          placeholder="Current account"
        />
      </Field>
      <div className="grid2">
        <Field label="Kind">
          <select className="input" value={a.kind} onChange={(e) => set({ kind: e.target.value as Account["kind"] })}>
            <option value="bank">Bank</option>
            <option value="cash">Cash</option>
            <option value="wallet">Wallet</option>
            <option value="foreign">Foreign currency</option>
            <option value="savings">Savings</option>
          </select>
        </Field>
        <Field label="Currency">
          <select className="input" value={a.currency} onChange={(e) => set({ currency: e.target.value })}>
            <option>TND</option>
            <option>EUR</option>
            <option>USD</option>
          </select>
        </Field>
      </div>
      <IconPicker
        value={a.icon ?? ""}
        name={a.name ?? ""}
        onChange={(icon) => set({ icon })}
        label="Card picture (logo or photo)"
      />
      <Field label="Balance when you start tracking">
        <input
          className="input num"
          inputMode="decimal"
          value={a.opening_balance ?? ""}
          onChange={(e) => set({ opening_balance: Number(e.target.value.replace(",", ".")) || 0 })}
        />
      </Field>
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}
