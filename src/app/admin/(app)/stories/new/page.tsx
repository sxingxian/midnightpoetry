import { requireAdmin } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { StoryEditor } from "@/components/admin/StoryEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "New story" };

export default async function NewStoryPage() {
  const { supabase, profile } = await requireAdmin("editor", "/admin/stories/new");
  const { data: products } = await supabase.from("products").select("id, name").order("sort_order");
  const env = publicEnv();
  return <StoryEditor products={products ?? []} canEdit siteUrl={env.siteUrl} supabaseUrl={env.supabaseUrl} myName={profile.display_name} />;
}
