/** Shown for the moment a demo is still downloading: the rough shape of a demo, gently shimmering. */
export function DemoSkeleton() {
  return (
    <div className="demo-skeleton" role="status" aria-label="Loading the demo">
      <span className="sk sk-block" />
      <span className="sk sk-line" style={{ width: "72%" }} />
      <span className="sk sk-line" style={{ width: "54%" }} />
      <span className="demo-row" aria-hidden="true">
        <span className="sk sk-pill" />
        <span className="sk sk-pill" />
        <span className="sk sk-pill" />
      </span>
    </div>
  );
}
