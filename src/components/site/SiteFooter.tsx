import Link from "next/link";
import { hasPublishedStories } from "@/lib/content/queries";
import { CookieChoices } from "./CookieChoices";

export async function SiteFooter({ showCookieChoices = false, className = "" }: { showCookieChoices?: boolean; className?: string }) {
  const stories = await hasPublishedStories();
  return (
    <footer className={`site-footer wrap ${className}`} data-foot>
      <span className="glow">© {new Date().getFullYear()} Midnight Poetry Studio · Made after dark.</span>
      <nav aria-label="Footer">
        <a href="https://zyra.midnightpoetry.studio/">Zyra</a>
        <a href="https://zeno.midnightpoetry.studio/">Zeno</a>
        <a href="https://zora.midnightpoetry.studio/">Zora</a>
        <a href="https://zotikos.midnightpoetry.studio/">Zotikos</a>
        <a href="https://niko.midnightpoetry.studio/">Niko</a>
        <a href="https://zorion.midnightpoetry.studio/">Zorion</a>
        <a href="https://morpho.midnightpoetry.studio/">Morpho</a>
        <a href="https://irori.midnightpoetry.studio/">irori</a>
        <a href="https://zia.midnightpoetry.studio/">Zia</a>
        <a href="https://digibook.midnightpoetry.studio/">digibook</a>
        <a href="https://astro.midnightpoetry.studio/">Astro</a>
        <a href="https://zephyr.midnightpoetry.studio/">Zephyr</a>
        <a href="https://zorix.midnightpoetry.studio/">Zorix</a>
        <a href="https://metadosi.midnightpoetry.studio/">Metadosi</a>
        {stories ? <Link href="/stories">Stories</Link> : null}
        <Link href="/guides">Guides</Link>
        <Link href="/about">About</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/about-ads">About ads</Link>
        {showCookieChoices ? <CookieChoices /> : null}
      </nav>
    </footer>
  );
}
