"use client";

import { useState } from "react";

type Msg = { me?: boolean; text: string; code?: string };

export default function MetadosiCode() {
  const [msgs, setMsgs] = useState<Msg[]>([{ text: "Hi! To get codes for your shared accounts, share your phone number so I can check you're a member." }]);
  const [verified, setVerified] = useState(false);
  const add = (...m: Msg[]) => setMsgs((x) => [...x, ...m]);

  return (
    <>
      <div className="demo-chat" aria-live="polite">
        {msgs.map((m, i) => (
          <span key={i} className={`demo-bubble${m.me ? " me" : ""}`}>
            {m.text}
            {m.code ? (
              <>
                <br />
                <b className="demo-mono" style={{ fontSize: 20, letterSpacing: "0.2em" }}>
                  {m.code}
                </b>
                <br />
                <span style={{ fontSize: 12, color: "var(--muted)" }}>Protected message: can&apos;t be forwarded or saved.</span>
              </>
            ) : null}
          </span>
        ))}
      </div>
      {!verified ? (
        <button
          type="button"
          className="demo-btn solid"
          style={{ alignSelf: "flex-start" }}
          onClick={() => {
            setVerified(true);
            add({ me: true, text: "Shared a phone number (pretend)" }, { text: "Verified, Alex. You're assigned to: Streaming, Music." });
          }}
        >
          Share phone number
        </button>
      ) : (
        <div className="demo-row">
          <button type="button" className="demo-btn" onClick={() => add({ me: true, text: "Latest from Streaming" }, { text: "Streaming · sign-in code, 2 minutes ago:", code: "4821" })}>
            Latest from Streaming
          </button>
          <button type="button" className="demo-btn" onClick={() => add({ me: true, text: "Latest from Cloud storage" }, { text: "You're not assigned to Cloud storage, so I can't show its emails. Ask your admin to add you." })}>
            Latest from Cloud storage
          </button>
        </div>
      )}
      <p className="demo-note">The real bot only reads the shared inbox, and only hands each email to members assigned to that service.</p>
    </>
  );
}
