// Pages are a list of blocks. Typing shortcuts turn a line into a heading, a list, a to-do or a quote.

export type BlockType =
  "h1" | "h2" | "h3" | "text" | "todo" | "bullet" | "number" | "quote" | "callout" | "divider" | "image" | "code";
export interface Block {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
  url?: string;
}

export const TYPES: { id: BlockType; name: string; hint: string }[] = [
  { id: "text", name: "Text", hint: "" },
  { id: "h1", name: "Title", hint: "#" },
  { id: "h2", name: "Heading", hint: "##" },
  { id: "h3", name: "Small heading", hint: "###" },
  { id: "bullet", name: "List", hint: "-" },
  { id: "number", name: "Numbered list", hint: "1." },
  { id: "todo", name: "To-do", hint: "[]" },
  { id: "quote", name: "Quote", hint: ">" },
  { id: "callout", name: "Callout", hint: "!" },
  { id: "code", name: "Code", hint: "```" },
  { id: "divider", name: "Divider", hint: "---" },
  { id: "image", name: "Image link", hint: "" },
];

export const newId = () => Math.random().toString(36).slice(2, 10);
export const block = (type: BlockType = "text", text = ""): Block => ({ id: newId(), type, text });

/** "## " at the start of a text block turns it into a heading, and so on. */
export function shortcut(text: string): { type: BlockType; text: string } | null {
  const rules: [RegExp, BlockType][] = [
    [/^### $/, "h3"],
    [/^## $/, "h2"],
    [/^# $/, "h1"],
    [/^[-*] $/, "bullet"],
    [/^1[.)] $/, "number"],
    [/^\[ ?\] $/, "todo"],
    [/^> $/, "quote"],
    [/^! $/, "callout"],
    [/^```$/, "code"],
    [/^---$/, "divider"],
  ];
  for (const [re, type] of rules) if (re.test(text)) return { type, text: "" };
  return null;
}

/** The number a numbered-list block shows: counts back through the run it sits in. */
export function numberOf(blocks: Block[], i: number): number {
  let n = 1;
  for (let j = i - 1; j >= 0 && blocks[j].type === "number"; j--) n++;
  return n;
}

/** Plain text of a page, for search and the Brain. */
export function plain(blocks: Block[]): string {
  return blocks
    .filter((b) => b.type !== "divider" && b.type !== "image")
    .map((b) => b.text)
    .join("\n");
}

export const TEMPLATES: Record<string, { title: string; blocks: Block[] }> = {
  blank: { title: "", blocks: [block()] },
  brief: {
    title: "Brief",
    blocks: [
      block("h2", "The brand"),
      block(),
      block("h2", "What it's for"),
      block(),
      block("h2", "Who it speaks to"),
      block(),
      block("h2", "What it should feel like"),
      block(),
      block("h2", "Deliverables"),
      block("bullet"),
      block("h2", "Timing and budget"),
      block(),
    ],
  },
  treatment: {
    title: "Treatment",
    blocks: [
      block("quote", "One line that says what this film is."),
      block("h2", "The idea"),
      block(),
      block("h2", "The story"),
      block(),
      block("h2", "Look and feel"),
      block(),
      block("h2", "Sound"),
      block(),
      block("h2", "Casting"),
      block(),
      block("h2", "Locations"),
      block(),
    ],
  },
  meeting: {
    title: "Meeting notes",
    blocks: [
      block("h3", "Who"),
      block(),
      block("h3", "What we decided"),
      block("bullet"),
      block("h3", "Next steps"),
      block("todo"),
    ],
  },
  callsheet: {
    title: "Call sheet",
    blocks: [
      block("h2", "Day 1"),
      block("text", "Date · call time · location"),
      block("h3", "Schedule"),
      block("bullet", "06:30 Call"),
      block("h3", "Crew"),
      block("bullet"),
      block("h3", "Notes"),
      block("callout", "Parking, weather, emergency contact."),
    ],
  },
};
