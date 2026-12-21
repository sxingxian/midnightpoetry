"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { BLOCK_LABELS, emptyBlock, type Block, type BlockType } from "@/lib/content/blocks";
import { PictureFields, type Upload } from "./PictureFields";

type Item = { key: string; b: Block };
const newKey = () => Math.random().toString(36).slice(2);
const TYPES = Object.keys(BLOCK_LABELS) as BlockType[];

/** Blocks being edited. Each keeps a stable key, so reordering never mixes up half-typed fields. */
export function useBlocks(initial: Block[]) {
  const [items, setItems] = useState<Item[]>(() => toItems(initial));
  return [items, setItems, items.map((x) => x.b)] as const;
}
export const toItems = (blocks: Block[]): Item[] => blocks.map((b) => ({ key: newKey(), b }));

export const picturesDescribed = (blocks: Block[]) =>
  blocks.every((b) => (b.type === "image" ? b.path && b.alt.trim() : b.type === "gallery" ? b.items.every((i) => i.path && i.alt.trim()) : true));

/** The block list of an article: add, edit, reorder and remove. Used by guides and stories. */
export function BlockListEditor({
  items,
  setItems,
  supabaseUrl,
  upload,
  label,
  help,
  types = TYPES,
  markerBeforeThirdHeading,
}: {
  items: Item[];
  setItems: Dispatch<SetStateAction<Item[]>>;
  supabaseUrl: string;
  upload: Upload;
  label: string;
  help: string;
  types?: BlockType[];
  markerBeforeThirdHeading?: string;
}) {
  const update = (i: number, b: Block) => setItems((all) => all.map((x, j) => (j === i ? { ...x, b } : x)));
  const move = (i: number, d: -1 | 1) =>
    setItems((all) => {
      const j = i + d;
      if (j < 0 || j >= all.length) return all;
      const copy = [...all];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    });
  const remove = (i: number) => setItems((all) => all.filter((_, j) => j !== i));
  const add = (t: BlockType) => setItems((all) => [...all, { key: newKey(), b: emptyBlock(t) }]);

  let headings = 0;
  return (
    <>
      <ol className="blocks" aria-label={label}>
        {items.map(({ key, b }, i) => {
          if (b.type === "heading") headings++;
          return (
            <li key={key} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {markerBeforeThirdHeading && b.type === "heading" && headings === 3 ? <div className="ad-marker">{markerBeforeThirdHeading}</div> : null}
              <div className="block">
                <div className="block-head">
                  <span className="block-type">
                    {i + 1}. {BLOCK_LABELS[b.type]}
                  </span>
                  <span className="a-row">
                    <button type="button" className="a-btn sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move block ${i + 1} up`}>
                      ↑
                    </button>
                    <button type="button" className="a-btn sm" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Move block ${i + 1} down`}>
                      ↓
                    </button>
                    <button type="button" className="a-btn sm danger" onClick={() => remove(i)} aria-label={`Remove block ${i + 1}`}>
                      Remove
                    </button>
                  </span>
                </div>
                <BlockFields block={b} index={i} onChange={(nb) => update(i, nb)} supabaseUrl={supabaseUrl} upload={upload} />
              </div>
            </li>
          );
        })}
      </ol>
      <div className="a-panel" style={{ borderStyle: "dashed" }}>
        <p className="a-label" style={{ margin: "0 0 10px" }}>
          Add a block
        </p>
        <div className="a-row">
          {types.map((t) => (
            <button key={t} type="button" className="a-btn sm" onClick={() => add(t)}>
              {BLOCK_LABELS[t]}
            </button>
          ))}
        </div>
        <p className="a-help" style={{ margin: "10px 0 0" }}>
          {help}
        </p>
      </div>
    </>
  );
}

function BlockFields({ block: b, index, onChange, supabaseUrl, upload }: { block: Block; index: number; onChange: (b: Block) => void; supabaseUrl: string; upload: Upload }) {
  const id = (s: string) => `b${index}-${s}`;
  switch (b.type) {
    case "heading":
      return <input aria-label="Heading text" className="a-input" value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} maxLength={120} style={{ fontFamily: "var(--font-serif)", fontSize: 22 }} />;
    case "paragraph":
      return <textarea aria-label="Paragraph text" className="a-textarea" value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} maxLength={4000} rows={4} />;
    case "list":
      return (
        <>
          <label className="a-check">
            <input type="checkbox" checked={b.ordered} onChange={(e) => onChange({ ...b, ordered: e.target.checked })} />
            Numbered list
          </label>
          <div className="a-field">
            <label htmlFor={id("items")}>One item per line</label>
            <textarea id={id("items")} className="a-textarea" value={b.items.join("\n")} onChange={(e) => onChange({ ...b, items: e.target.value.split("\n").slice(0, 30) })} rows={4} />
          </div>
        </>
      );
    case "callout":
      return (
        <>
          <input aria-label="Callout label" className="a-input" value={b.title} onChange={(e) => onChange({ ...b, title: e.target.value })} maxLength={60} placeholder="e.g. The short version" />
          <textarea aria-label="Callout text" className="a-textarea" value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} maxLength={1000} rows={3} />
        </>
      );
    case "table": {
      const text = [b.header, ...b.rows].map((r) => r.join(" | ")).join("\n");
      return (
        <>
          <div className="a-field">
            <label htmlFor={id("table")}>Rows, cells separated by “ | ” — the first line is the header</label>
            <textarea
              id={id("table")}
              className="a-textarea mono"
              defaultValue={text}
              onBlur={(e) => {
                const lines = e.target.value.split("\n").filter((l) => l.trim());
                const header = (lines[0] ?? "").split("|").map((c) => c.trim()).slice(0, 6);
                const rows = lines.slice(1, 41).map((l) => {
                  const cells = l.split("|").map((c) => c.trim());
                  return header.map((_, k) => cells[k] ?? "");
                });
                onChange({ ...b, header, rows });
              }}
              rows={5}
              style={{ fontSize: 13 }}
            />
          </div>
          <input aria-label="Table caption" className="a-input" value={b.caption} onChange={(e) => onChange({ ...b, caption: e.target.value })} maxLength={200} placeholder="Caption (optional)" />
        </>
      );
    }
    case "faq":
      return (
        <>
          {b.items.map((it, k) => (
            <div key={k} style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 8, borderBottom: "1px solid var(--a-line)" }}>
              <input aria-label={`Question ${k + 1}`} className="a-input" value={it.q} onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === k ? { ...x, q: e.target.value } : x)) })} placeholder="Question" maxLength={200} />
              <textarea aria-label={`Answer ${k + 1}`} className="a-textarea" value={it.a} onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === k ? { ...x, a: e.target.value } : x)) })} placeholder="Answer" maxLength={1500} rows={2} />
              {b.items.length > 1 ? (
                <button type="button" className="a-btn sm danger" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ ...b, items: b.items.filter((_, j) => j !== k) })}>
                  Remove question
                </button>
              ) : null}
            </div>
          ))}
          {b.items.length < 15 ? (
            <button type="button" className="a-btn sm" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ ...b, items: [...b.items, { q: "", a: "" }] })}>
              Add question
            </button>
          ) : null}
        </>
      );
    case "image":
      return <PictureFields picture={b} onChange={(p) => onChange({ ...b, ...p })} supabaseUrl={supabaseUrl} upload={upload} />;
    case "gallery":
      return (
        <>
          {b.items.map((it, k) => (
            <div key={k} role="group" aria-label={`Picture ${k + 1}`} className="block-item">
              <PictureFields picture={it} onChange={(p) => onChange({ ...b, items: b.items.map((x, j) => (j === k ? { ...x, ...p } : x)) })} supabaseUrl={supabaseUrl} upload={upload} />
              {b.items.length > 2 ? (
                <button type="button" className="a-btn sm danger" onClick={() => onChange({ ...b, items: b.items.filter((_, j) => j !== k) })}>
                  Remove picture
                </button>
              ) : null}
            </div>
          ))}
          {b.items.length < 8 ? (
            <button type="button" className="a-btn sm" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ ...b, items: [...b.items, { path: "", alt: "", caption: "" }] })}>
              Add picture
            </button>
          ) : null}
        </>
      );
    case "numbers":
      return (
        <>
          {b.items.map((it, k) => (
            <div key={k} role="group" aria-label={`Number ${k + 1}`} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <input aria-label="Number" className="a-input" style={{ flex: "0 1 130px", fontFamily: "var(--font-serif)", fontSize: 20 }} value={it.value} onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === k ? { ...x, value: e.target.value } : x)) })} maxLength={16} placeholder="e.g. 7" />
              <input aria-label="What it counts" className="a-input" style={{ flex: "1 1 220px" }} value={it.label} onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })} maxLength={120} placeholder="What it counts" />
              {b.items.length > 1 ? (
                <button type="button" className="a-btn sm danger" aria-label={`Remove number ${k + 1}`} onClick={() => onChange({ ...b, items: b.items.filter((_, j) => j !== k) })}>
                  Remove
                </button>
              ) : null}
            </div>
          ))}
          <div className="a-row">
            {b.items.length < 4 ? (
              <button type="button" className="a-btn sm" onClick={() => onChange({ ...b, items: [...b.items, { value: "", label: "" }] })}>
                Add number
              </button>
            ) : null}
            <span className="a-help">Up to four. Only use numbers you can show the source for.</span>
          </div>
        </>
      );
    case "quote":
      return (
        <>
          <textarea aria-label="Quote" className="a-textarea" value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} maxLength={400} rows={2} style={{ fontFamily: "var(--font-serif)", fontSize: 20 }} />
          <div className="a-two">
            <input aria-label="Who said it" className="a-input" value={b.who} onChange={(e) => onChange({ ...b, who: e.target.value })} maxLength={80} placeholder="Who said it (optional)" />
            <input aria-label="Their role" className="a-input" value={b.role} onChange={(e) => onChange({ ...b, role: e.target.value })} maxLength={120} placeholder="Their role (optional)" />
          </div>
        </>
      );
    case "cta":
      return (
        <div className="a-two">
          <input aria-label="Call-to-action title" className="a-input" value={b.title} onChange={(e) => onChange({ ...b, title: e.target.value })} maxLength={80} placeholder="Title" />
          <input aria-label="Call-to-action text" className="a-input" value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} maxLength={200} placeholder="Short line (optional)" />
          <input aria-label="Button label" className="a-input" value={b.label} onChange={(e) => onChange({ ...b, label: e.target.value })} maxLength={30} placeholder="Button label" />
          <input aria-label="Button link" type="url" className="a-input mono" value={b.url} onChange={(e) => onChange({ ...b, url: e.target.value })} placeholder="https://" />
        </div>
      );
  }
}
