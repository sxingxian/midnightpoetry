import "@/app/stories.css";
import Link from "next/link";
import { readingDate } from "@/lib/content/dates";
import { storyDate, type StoryListItem } from "@/lib/content/queries";
import { kindLabel } from "@/lib/content/stories";
import { StoryCover } from "./StoryCover";

/** One story in a list. `lead` is the large one at the top of /stories; `glass` sits on the landing page's sky. */
export function StoryCard({ story: s, supabaseUrl, look = "plain", as: Heading = "h2" }: { story: StoryListItem; supabaseUrl: string; look?: "plain" | "lead" | "glass"; as?: "h2" | "h3" }) {
  const date = storyDate(s);
  return (
    <article className={`story-card ${look}`}>
      <StoryCover story={s} supabaseUrl={supabaseUrl} eager={look === "lead"} />
      <div className="story-card-text">
        <p className="story-meta">
          <span className="story-kind">{kindLabel(s.kind)}</span>
          {s.customer_kind === "named" ? <span>{s.customer_name}</span> : null}
          <time dateTime={date}>{readingDate(date)}</time>
        </p>
        <Heading>
          <Link href={`/stories/${s.slug}`}>{s.title}</Link>
        </Heading>
        {s.standfirst ? <p className="story-standfirst">{s.standfirst}</p> : null}
      </div>
    </article>
  );
}
