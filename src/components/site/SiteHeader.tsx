import Link from "next/link";
import { hasPublishedStories } from "@/lib/content/queries";
import { ThemeToggle } from "./ThemeToggle";
import { SceneToggle } from "./SceneToggle";
import { MobileMenu } from "./MobileMenu";
import { HeaderScroll } from "./HeaderScroll";

export function MoonMark({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round">
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
    </svg>
  );
}

/** Stories joins the menu when the first story is published, so the link never opens an empty page. */
export async function SiteHeader({ current, overlay = false, sceneToggle = false }: { current?: "products" | "stories" | "guides"; overlay?: boolean; sceneToggle?: boolean }) {
  const stories = await hasPublishedStories();
  return (
    <header className={`site-header${overlay ? " overlay" : ""}`}>
      <Link href="/" className="brand">
        <MoonMark />
        midnight poetry
      </Link>
      <nav aria-label="Main" className="nav">
        <div className="nav-links">
          <Link href="/#made" aria-current={current === "products" ? "page" : undefined}>
            Products
          </Link>
          {stories ? (
            <Link href="/stories" aria-current={current === "stories" ? "page" : undefined}>
              Stories
            </Link>
          ) : null}
          <Link href="/guides" aria-current={current === "guides" ? "page" : undefined}>
            Guides
          </Link>
          {sceneToggle ? <SceneToggle /> : null}
        </div>
        <ThemeToggle />
        <MobileMenu current={current} stories={stories} sceneToggle={sceneToggle} />
      </nav>
      <HeaderScroll />
    </header>
  );
}
