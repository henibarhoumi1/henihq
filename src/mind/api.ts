import { useQuery, useQueryClient } from "@tanstack/react-query";
import { must, supabase } from "@/lib/supabase";
import type { Checkin, Link, Note } from "./model";

const COLS =
  "id, kind, title, body, tags, people, pinned, status, review_on, outcome, grade, created_at, updated_at, sealed";

export const useNotes = () =>
  useQuery({
    queryKey: ["notes"],
    queryFn: async () =>
      must(await supabase.from("notes").select(COLS).order("created_at", { ascending: false }).limit(3000)) as Note[],
  });

export const useLinks = () =>
  useQuery({
    queryKey: ["note-links"],
    queryFn: async () => must(await supabase.from("note_links").select("a, b, state").limit(10000)) as Link[],
  });

export const useCheckins = (days = 120) =>
  useQuery({
    queryKey: ["checkins", days],
    queryFn: async () => {
      const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
      return (must(await supabase.from("checkins").select("*").gte("day", since).order("day")) as Checkin[]).map(
        (c) => ({ ...c, sleep: c.sleep == null ? null : Number(c.sleep) }),
      );
    },
  });

export interface Suggestion {
  id: string;
  title: string;
  kind: string;
  created_at: string;
  score: number;
  reason: string;
}

export const useSuggestions = (id: string | null) =>
  useQuery({
    enabled: !!id,
    queryKey: ["suggest", id],
    queryFn: async () => must(await supabase.rpc("link_suggestions", { p_note: id, p_limit: 4 })) as Suggestion[],
  });

export const useCollision = () =>
  useQuery({
    queryKey: ["collision"],
    staleTime: 3600e3,
    queryFn: async () => {
      const rows = must(await supabase.rpc("collision", { p_day: new Date().toLocaleDateString("en-CA") })) as {
        a: string;
        b: string;
        sim: number;
      }[];
      return rows[0] ?? null;
    },
  });

/** Fingerprint new or changed notes in the background; quiet if it can't. */
export function embedSoon() {
  setTimeout(() => {
    void supabase.functions.invoke("embed", { body: {} }).catch(() => {});
  }, 300);
}

export function useNoteActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["notes"] });
    qc.invalidateQueries({ queryKey: ["note-links"] });
    qc.invalidateQueries({ queryKey: ["suggest"] });
    qc.invalidateQueries({ queryKey: ["collision"] });
  };
  return {
    /** `isNew` with an id: insert under that id (sealed notes are bound to their id before saving). */
    async save(n: Partial<Note>, isNew = !n.id): Promise<Note> {
      const row: Record<string, unknown> = {
        sealed: n.sealed ?? false,
        kind: n.kind,
        title: n.title ?? "",
        body: n.body ?? "",
        tags: n.tags ?? [],
        people: n.people ?? [],
        pinned: n.pinned ?? false,
        status: n.status ?? "",
        review_on: n.review_on || null,
        outcome: n.outcome ?? "",
        grade: n.grade ?? null,
      };
      const r = (
        !isNew
          ? must(await supabase.from("notes").update(row).eq("id", n.id!).select(COLS).single())
          : must(
              await supabase
                .from("notes")
                .insert(n.id ? { ...row, id: n.id } : row)
                .select(COLS)
                .single(),
            )
      ) as Note;
      refresh();
      embedSoon();
      setTimeout(refresh, 4000);
      return r;
    },
    async remove(id: string) {
      must(await supabase.from("notes").delete().eq("id", id));
      refresh();
    },
    async link(a: string, b: string, state: "linked" | "dismissed" = "linked") {
      must(await supabase.rpc("link_note", { p_a: a, p_b: b, p_state: state }));
      refresh();
    },
    async unlink(a: string, b: string) {
      must(await supabase.rpc("unlink_note", { p_a: a, p_b: b }));
      refresh();
    },
  };
}
