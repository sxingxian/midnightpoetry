import Link from "next/link";
import { atLeast, requireAdmin } from "@/lib/auth";
import { StatusPill, fmtDate } from "@/components/admin/ui";
import { kindLabel, type StoryKind } from "@/lib/content/stories";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stories" };

const FILTERS = [
  ["all", "All"],
  ["published", "Published"],
  ["draft", "Drafts"],
  ["scheduled", "Scheduled"],
  ["archived", "Archived"],
] as const;

type Row = {
  id: string;
  slug: string;
  title: string;
  kind: StoryKind;
  status: string;
  publish_at: string | null;
  updated_at: string;
  meta_description: string;
  customer_kind: string;
  customer_agreed: boolean;
  products: { name: string; accent_dark: string } | null;
};

const check = (r: Row) => (r.customer_kind !== "none" && !r.customer_agreed ? "Needs the customer’s agreement" : r.meta_description.length < 70 ? "Missing search description" : null);

export default async function StoriesAdminPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const status = FILTERS.some(([k]) => k === sp.status) ? sp.status! : "all";
  const { supabase, profile } = await requireAdmin("viewer", "/admin/stories");
  let q = supabase.from("stories").select("id, slug, title, kind, status, publish_at, updated_at, meta_description, customer_kind, customer_agreed, products(name, accent_dark)").order("updated_at", { ascending: false }).limit(300);
  if (status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  const rows = (data ?? []) as unknown as Row[];
  return (
    <>
      <div className="a-top">
        <h1>Stories</h1>
        {atLeast(profile.role, "editor") ? (
          <Link href="/admin/stories/new" className="a-btn primary">
            New story
          </Link>
        ) : null}
      </div>
      {error ? <p className="a-alert warn a-section">Stories couldn’t be loaded. If the site was just updated, run “Deploy Supabase” in GitHub Actions first.</p> : null}
      <nav aria-label="Filter by status" className="a-row a-section">
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={k === "all" ? "/admin/stories" : `/admin/stories?status=${k}`} className="a-btn sm" aria-current={status === k ? "page" : undefined} style={status === k ? { background: "var(--a-ink)", color: "var(--a-bg)" } : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <div className="a-section a-table-wrap">
        <table className="a-table">
          <thead>
            <tr>
              <th scope="col">Title</th>
              <th scope="col">Type</th>
              <th scope="col">App</th>
              <th scope="col">Status</th>
              <th scope="col">Checks</th>
              <th scope="col">Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const todo = check(r);
              return (
                <tr key={r.id}>
                  <td>
                    <Link href={`/admin/stories/${r.id}`} style={{ color: "var(--a-ink)", textDecoration: "none" }}>
                      {r.title}
                    </Link>
                    <span className="a-sub">/stories/{r.slug}</span>
                  </td>
                  <td data-label="Type" style={{ color: "var(--a-ink2)" }}>
                    {kindLabel(r.kind)}
                  </td>
                  <td data-label="App" style={{ color: "var(--a-ink2)" }}>
                    {r.products?.name ?? "—"}
                  </td>
                  <td data-label="Status">
                    <StatusPill status={r.status} />
                    {r.status === "scheduled" ? <span className="a-sub">{fmtDate(r.publish_at)}</span> : null}
                  </td>
                  <td data-label="Checks" style={{ color: todo ? "var(--a-warn)" : "var(--a-muted)" }}>
                    {todo ?? "Ready"}
                  </td>
                  <td data-label="Updated" className="mono" style={{ fontSize: 12, color: "var(--a-muted)" }}>
                    {fmtDate(r.updated_at)}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ color: "var(--a-muted)" }}>
                  No stories here yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
