import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { normaliseStory } from "@/lib/content/stories";
import { normaliseProduct } from "@/lib/content/types";
import { StoryArticle } from "@/components/stories/StoryArticle";

export const dynamic = "force-dynamic";
export const metadata = { title: "Preview" };

/** The story exactly as visitors will read it, for signed-in staff only. */
export default async function StoryPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await requireAdmin("viewer", `/admin/stories/${id}/preview`);
  const { data } = await supabase.from("stories").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const story = normaliseStory(data);
  const { data: product } = story.product_id ? await supabase.from("products").select("*").eq("id", story.product_id).maybeSingle() : { data: null };
  return (
    <div className="story-preview">
      <p className="a-alert warn" style={{ marginBottom: 24 }}>
        Preview · {story.status}. {story.status === "published" ? "This is live." : "Visitors only see it once it’s published."}
      </p>
      <StoryArticle story={story} product={product ? normaliseProduct(product) : null} supabaseUrl={publicEnv().supabaseUrl} />
    </div>
  );
}
