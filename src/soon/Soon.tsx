const PLANS: Record<string, { title: string; phase: string; what: string[] }> = {
  leads: { title: "Leads", phase: "Work", what: ["Stages from first message to won", "Outreach sessions with ready messages", "One click from lead to client, project and quote", "Inquiries from henibarhoumi.com land here"] },
  contacts: { title: "Contacts", phase: "Work", what: ["Clients, crew with day rates, agencies, friends, family", "Everything linked to each person", "Keep-in-touch reminders", "Import from your phone"] },
  productions: { title: "Productions", phase: "Studio", what: ["Reels, films, shoots and campaigns", "Pre-production, production, post-production", "Call sheets and an on-set checklist", "Budget lines become expenses, the fee an invoice"] },
  brain: { title: "Brain", phase: "Mind", what: ["The graph: every note, person and goal, linked", "Suggested links between ideas written months apart", "A collision each day: two old notes side by side", "Private notes only your passphrase opens"] },
  journal: { title: "Journal", phase: "Mind", what: ["Daily page and a 10-second check-in", "Decisions you come back to judge", "Goals, dreams and patterns"] },
  training: { title: "Training", phase: "Body", what: ["Every exercise with pictures, plus your gym's machines", "Build your days, then run them on your phone", "Last time's weights, rest timer, new records", "Works without signal"] },
  nutrition: { title: "Nutrition", phase: "Body", what: ["Daily calorie and protein target", "Food search, barcodes, your own staples", "Weight, sleep, habits"] },
  pages: { title: "Pages", phase: "Studio", what: ["Clean documents: briefs, treatments, notes", "Share a page by link, export to PDF"] },
  whiteboards: { title: "Whiteboards", phase: "Studio", what: ["Draw and plan on an open canvas", "Share to view or edit, live cursors"] },
  gallery: { title: "Gallery", phase: "Studio", what: ["Your favourite photographs in albums", "Camera and lens read from each photo"] },
  vault: { title: "Vault", phase: "Vault", what: ["Passwords only your passphrase opens", "Locks itself, clears the clipboard"] },
};

/** A section that's planned but not built yet: says what's coming, nothing more. */
export function Soon({ id }: { id: string }) {
  const p = PLANS[id];
  return (
    <>
      <div className="head"><div className="t"><div className="label">{p.phase} · built next</div><h1 className="big">{p.title}</h1></div></div>
      <div style={{ maxWidth: 560 }}>
        {p.what.map((w) => <div className="row" key={w}><span>{w}</span></div>)}
      </div>
    </>
  );
}
