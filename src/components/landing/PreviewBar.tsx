import Link from "next/link";
import { SCENES, type SceneId } from "@/worlds/scenes";

/** Shown only to signed-in staff who opened a preview from Admin › Landing scene. */
export function PreviewBar({ scene, live }: { scene: SceneId; live: SceneId }) {
  return (
    <div role="region" aria-label="Staff preview" className="preview-bar">
      <span className="preview-dot" aria-hidden="true" />
      <span>
        Previewing <strong>{SCENES[scene].name}</strong>
        <span className="preview-sub"> · only you can see this · visitors see {SCENES[live].name}</span>
      </span>
      <span className="preview-actions">
        <Link href="/">Exit preview</Link>
        <Link href="/admin/landing" className="primary">
          Back to admin
        </Link>
      </span>
    </div>
  );
}
