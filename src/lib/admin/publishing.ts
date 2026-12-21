import { z } from "zod";
import { blocksSchema, type Block } from "@/lib/content/blocks";
import { describeIssue, str } from "./result";

/** The publishing steps guides and stories share. */
const intentSchema = z.enum(["draft", "publish", "schedule", "unpublish", "archive"]);
export type Intent = z.infer<typeof intentSchema>;

export const readIntent = (form: FormData): Intent | null => intentSchema.safeParse(str(form.get("intent"))).data ?? null;

export function readBlocks(form: FormData, noun: string): { blocks: Block[]; error?: undefined } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(str(form.get("blocks")) || "[]");
  } catch {
    return { error: `The ${noun} content couldn't be read. Reload and try again.` };
  }
  const parsed = blocksSchema.safeParse(raw);
  if (parsed.success) return { blocks: parsed.data };
  const issue = parsed.error.issues[0];
  const n = typeof issue?.path[0] === "number" ? issue.path[0] + 1 : null;
  return { error: `${n ? `Block ${n}: ` : ""}${describeIssue(issue, "Check the content.").replace(/^This field is empty\.$/, "a field is empty — fill it in or remove the block.")}` };
}

/** The status columns to write for a step. Saving a live page ("draft" on an existing row) keeps it live. */
export function statusFor(intent: Intent, form: FormData, isNew: boolean): { row: { status?: string; publish_at?: string | null }; error?: undefined } | { error: string } {
  switch (intent) {
    case "publish":
      return { row: { status: "published", publish_at: null } };
    case "schedule": {
      const at = z.iso.datetime({ offset: true }).safeParse(str(form.get("publish_at")));
      if (!at.success || new Date(at.data) <= new Date()) return { error: "Pick a time in the future to schedule." };
      return { row: { status: "scheduled", publish_at: at.data } };
    }
    case "unpublish":
      return { row: { status: "draft" } };
    case "archive":
      return { row: { status: "archived" } };
    case "draft":
      return { row: isNew ? { status: "draft" } : {} };
  }
}

export const DONE: Record<Intent, string> = {
  draft: "Saved.",
  publish: "Published — it's live now.",
  schedule: "Scheduled.",
  unpublish: "Moved back to draft.",
  archive: "Archived — no longer on the site.",
};
