import { SavedVersion } from "@/components/admin/SavedVersion";
import { notFound } from "next/navigation";
import { z } from "zod";
import { atLeast, requireAdmin } from "@/lib/auth";
import { normaliseProduct, type Category, type DemoStep } from "@/lib/content/types";
import { publicEnv } from "@/lib/env";
import { DemoStepsEditor } from "@/components/admin/DemoStepsEditor";
import { ProductForm } from "@/components/admin/ProductForm";
import { CategoryEditor } from "@/components/admin/CategoryEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit product" };

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, profile } = await requireAdmin("viewer", `/admin/products/${id}`);
  const [{ data }, { data: cats }, { data: steps }] = await Promise.all([
    supabase.from("products").select("*").eq("id", id).maybeSingle(),
    supabase.from("categories").select("*").eq("product_id", id).order("sort_order"),
    supabase.from("product_demo_steps").select("*").eq("product_id", id).order("position"),
  ]);
  if (!data) notFound();
  const product = normaliseProduct(data);
  const canEdit = atLeast(profile.role, "editor");
  const supabaseUrl = publicEnv().supabaseUrl;
  return (
    <>
      <div className="a-top">
        <h1>{product.name}</h1>
        {sp.saved ? (
          <span className="pill ok" role="status">
            Created
          </span>
        ) : null}
      </div>
      <div className="a-layout">
        <div className="main">
          <SavedVersion version={String(data.updated_at)}>
            <ProductForm product={product} canEdit={canEdit} supabaseUrl={supabaseUrl} />
          </SavedVersion>
          <div style={{ marginTop: 18 }}>
            <DemoStepsEditor productId={product.id} steps={(steps ?? []) as DemoStep[]} canEdit={canEdit} supabaseUrl={supabaseUrl} active={product.demo_kind === "steps"} />
          </div>
        </div>
        <div className="aside">
          <CategoryEditor productId={product.id} categories={(cats ?? []) as Category[]} canEdit={canEdit} />
        </div>
      </div>
    </>
  );
}
