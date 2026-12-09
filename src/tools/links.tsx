import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Confirm, Field, Sheet } from "@/components/Sheet";
import { Icon } from "@/components/Icon";
import { IconPicker, Thumb } from "@/components/Thumb";
import { toast } from "@/components/Toast";
import { useRows } from "@/lib/api";
import { must, supabase } from "@/lib/supabase";
import { LinkRow } from "./ui";

// ── Quick links ──────────────────────────────────────────────────────────────────────────────────
export function QuickLinks() {
  const links = useRows<LinkRow>("links", "position", true).data;
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Partial<LinkRow> | null>(null);
  const [arrange, setArrange] = useState(false);
  async function move(i: number, d: number) {
    const l = [...(links ?? [])];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    await Promise.all(l.map((x, k) => supabase.from("links").update({ position: k }).eq("id", x.id)));
    qc.invalidateQueries({ queryKey: ["links"] });
  }
  return (
    <section className="panel">
      <div className="pill-head">
        <h2>Quick links</h2>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn small" onClick={() => setArrange(!arrange)}>
            {arrange ? "Done" : "Edit"}
          </button>
          <button type="button" className="btn small" onClick={() => setEdit({ name: "", url: "https://", icon: "" })}>
            <Icon name="plus" size={15} />
            Add
          </button>
        </div>
      </div>
      {links === undefined ? (
        <div className="skeleton" style={{ height: 96 }} />
      ) : (
        <div className="linkgrid">
          {links.map((l, i) =>
            arrange ? (
              <div key={l.id} className="linktile editing">
                <Thumb name={l.name} icon={l.icon} url={l.url} size={44} />
                <span>{l.name}</span>
                <span style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => move(i, -1)}
                    aria-label={`Move ${l.name} earlier`}
                  >
                    <Icon name="back" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => setEdit(l)}
                    aria-label={`Edit ${l.name}`}
                  >
                    <Icon name="edit" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => move(i, 1)}
                    aria-label={`Move ${l.name} later`}
                  >
                    <Icon name="chevron" size={14} />
                  </button>
                </span>
              </div>
            ) : (
              <a key={l.id} className="linktile" href={l.url} target="_blank" rel="noopener noreferrer">
                <Thumb name={l.name} icon={l.icon} url={l.url} size={52} />
                <span>{l.name}</span>
              </a>
            ),
          )}
        </div>
      )}
      {edit && <LinkSheet link={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

export function LinkSheet({ link, onClose }: { link: Partial<LinkRow>; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState(link);
  const [err, setErr] = useState("");
  async function save() {
    let url = (v.url ?? "").trim();
    if (url && !/^(https?|mailto|tel):/.test(url)) url = "https://" + url;
    if (!v.name?.trim() || !/^(https?|mailto|tel):.+/.test(url)) return setErr("A name and a web address.");
    const row = { name: v.name.trim(), url, icon: v.icon ?? "" };
    must(
      v.id
        ? await supabase.from("links").update(row).eq("id", v.id)
        : await supabase.from("links").insert({ ...row, position: 99 }),
    );
    qc.invalidateQueries({ queryKey: ["links"] });
    toast("Saved");
    onClose();
  }
  return (
    <Sheet
      title={v.id ? "Edit link" : "New link"}
      onClose={onClose}
      foot={
        <>
          {v.id && (
            <Confirm
              onConfirm={async () => {
                must(await supabase.from("links").delete().eq("id", v.id!));
                qc.invalidateQueries({ queryKey: ["links"] });
                toast("Deleted");
                onClose();
              }}
            />
          )}
          <button type="button" className="btn dark" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <Field label="Name">
        <input
          className="input"
          value={v.name ?? ""}
          onChange={(e) => setV({ ...v, name: e.target.value })}
          autoFocus
          placeholder="Behance"
        />
      </Field>
      <Field label="Address">
        <input
          className="input"
          inputMode="url"
          value={v.url ?? ""}
          onChange={(e) => setV({ ...v, url: e.target.value })}
          placeholder="https://"
        />
      </Field>
      <IconPicker
        value={v.icon ?? ""}
        name={v.name ?? ""}
        url={v.url}
        onChange={(icon) => setV({ ...v, icon })}
        label="Icon (the site's own icon is used if you don't add one)"
      />
      {err && <p className="err">{err}</p>}
    </Sheet>
  );
}
