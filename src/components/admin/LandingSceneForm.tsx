"use client";

import { useEffect, useRef, useState } from "react";
import { cancelLandingSchedule, setLandingScene } from "@/app/admin/(app)/landing/actions";
import { SCENES, SCENE_IDS, type SceneId } from "@/worlds/scenes";
import { useKeptForm } from "./useKeptForm";
import { Result } from "./ui";

/** A date and time in the owner's own time zone (the server only knows UTC). */
function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    setText(new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }));
  }, [iso]);
  return <time dateTime={iso}>{text ?? iso.slice(0, 16).replace("T", " ") + " UTC"}</time>;
}

type Props = { live: SceneId; next: SceneId | null; at: string | null; since: string | null; isOwner: boolean };

const previewHref = (id: SceneId, live: SceneId) => (id === live ? "/" : `/?preview=${id}`);

/** Admin › Landing scene: the live scene, every scene as a card, and the make-live confirmation. */
export function LandingSceneForm({ live, next, at, since, isOwner }: Props) {
  const [state, action, pending] = useKeptForm(setLandingScene, {});
  const [cancelState, cancel, cancelling] = useKeptForm(cancelLandingSchedule, {});
  const [pick, setPick] = useState<SceneId | null>(null);
  const [later, setLater] = useState(false);
  const [local, setLocal] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (pick && !d.open) d.showModal();
    if (!pick && d.open) d.close();
  }, [pick]);
  useEffect(() => {
    if (state.ok) setPick(null);
  }, [state]);

  const open = (id: SceneId, from: HTMLElement) => {
    opener.current = from;
    setLater(false);
    setLocal("");
    setPick(id);
  };
  const iso = (() => {
    if (!local) return "";
    const t = new Date(local); // the browser reads it in the owner's own time zone
    return Number.isFinite(t.getTime()) ? t.toISOString() : "";
  })();
  const L = SCENES[live];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {!isOwner ? <p className="a-alert warn">Only owners can make a scene live. You can preview any of them.</p> : null}
      <Result state={state.ok || state.error ? state : cancelState} />

      <section aria-labelledby="live-h" className="a-panel" style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "center" }}>
        <img src={L.thumb} alt="" width={208} height={130} style={{ width: 208, height: "auto", aspectRatio: "16 / 10", objectFit: "cover", borderRadius: 8, border: "1px solid var(--a-line)" }} />
        <div style={{ flex: "1 1 260px", minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          <h2 id="live-h" className="a-label" style={{ margin: 0, fontWeight: 500 }}>
            Live now
          </h2>
          <div className="a-row">
            <span style={{ fontFamily: "var(--font-serif)", fontSize: 30, lineHeight: 1.1 }}>{L.name}</span>
            {live === "classic" ? <span className="pill">Default</span> : <span className="pill">3D</span>}
          </div>
          <span style={{ color: "var(--a-ink2)", lineHeight: 1.5 }}>{L.blurb}</span>
          {since ? (
            <span className="a-sub">
              Live since <LocalTime iso={since} />
            </span>
          ) : null}
        </div>
        {isOwner && live !== "classic" ? (
          <form onSubmit={action}>
            <input type="hidden" name="scene" value="classic" />
            <input type="hidden" name="when" value="now" />
            <button className="a-btn" disabled={pending}>
              Back to today&apos;s page
            </button>
          </form>
        ) : null}
      </section>

      {next && at ? (
        <div className="a-alert" role="status" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, background: "rgba(165,176,255,0.08)", border: "1px solid rgba(165,176,255,0.3)", color: "#c4cbff" }}>
          <span>
            <strong>{SCENES[next].name}</strong> goes live on <LocalTime iso={at} />.
          </span>
          {isOwner ? (
            <form onSubmit={cancel}>
              <button className="a-btn sm" disabled={cancelling}>
                {cancelling ? "Cancelling…" : "Cancel schedule"}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="scenes-h" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="a-row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 id="scenes-h" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--a-ink2)" }}>
            Scenes
          </h2>
          <span className="a-help">{SCENE_IDS.length} scenes · visitors download only the live one</span>
        </div>
        <ul className="a-scenes">
          {SCENE_IDS.map((id) => {
            const s = SCENES[id];
            const isLive = id === live;
            const isNext = id === next && !!at;
            return (
              <li key={id} className="a-scene" data-live={isLive ? "true" : undefined}>
                <div className="a-scene-img">
                  <img src={s.thumb} alt="" width={560} height={350} loading="lazy" />
                  {isLive ? <span className="pill ok">Live</span> : isNext ? <span className="pill info">Scheduled</span> : id === "classic" ? <span className="pill">Default</span> : null}
                </div>
                <div className="a-scene-body">
                  <div className="a-row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "nowrap" }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{s.name}</h3>
                    <span className="a-sub" style={{ marginTop: 0 }}>
                      {s.kind}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--a-muted)" }}>{s.blurb}</p>
                  <div className="a-row" style={{ marginTop: "auto", paddingTop: 10 }}>
                    <a className="a-btn sm" href={previewHref(id, live)} target="_blank" rel="noopener" aria-label={`Preview ${s.name} (opens in a new tab)`}>
                      Preview
                    </a>
                    {isOwner && !isLive ? (
                      <button type="button" className="a-btn sm primary" aria-haspopup="dialog" onClick={(e) => open(id, e.currentTarget)}>
                        Make live…
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <dialog ref={dialog} className="a-dialog" aria-labelledby="dlg-h" onClose={() => { setPick(null); opener.current?.focus(); }}>
        {pick ? (
          <form onSubmit={action} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <input type="hidden" name="scene" value={pick} />
            <h2 id="dlg-h" style={{ margin: 0, fontFamily: "var(--font-serif)", fontWeight: 400, fontSize: 30, lineHeight: 1.1 }}>
              Make {SCENES[pick].name} live?
            </h2>
            <p style={{ margin: 0, color: "var(--a-ink2)", lineHeight: 1.55 }}>
              Visitors will see {SCENES[pick].name} in place of {L.name}. You can switch back at any time.
            </p>
            <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4 }}>
              <legend className="a-label" style={{ padding: "0 0 6px" }}>
                When
              </legend>
              <label className="a-check">
                <input type="radio" name="when" value="now" checked={!later} onChange={() => setLater(false)} />
                Now
              </label>
              <label className="a-check">
                <input type="radio" name="when" value="later" checked={later} onChange={() => setLater(true)} />
                At a set time
              </label>
              {later ? (
                <div className="a-field" style={{ paddingLeft: 28, maxWidth: 300 }}>
                  <label htmlFor="scene-at">Date and time (your time zone)</label>
                  <input id="scene-at" type="datetime-local" className="a-input" value={local} onChange={(e) => setLocal(e.target.value)} required />
                  <input type="hidden" name="at" value={iso} />
                  {next && at ? <span className="a-help">Replaces the switch to {SCENES[next].name} on <LocalTime iso={at} />.</span> : null}
                </div>
              ) : null}
            </fieldset>
            {state.error ? <p className="a-alert err" role="alert">{state.error}</p> : null}
            <div className="a-row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="a-btn" onClick={() => setPick(null)}>
                Cancel
              </button>
              <button className="a-btn primary" disabled={pending || (later && !iso)}>
                {pending ? "Saving…" : later ? "Schedule" : "Make live"}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
