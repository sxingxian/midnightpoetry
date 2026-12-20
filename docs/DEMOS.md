# Try it demos and product logos

Every app card on the landing page can have a **Try it** button that opens a small demo in a
panel (a dialog on wide screens, a bottom sheet on phones). Demos use sample data only: they make
no network calls, never ask for the camera, microphone or location, and save nothing.
`tests/demos.test.ts` fails the build if a demo file reaches for any of those.

## In the admin (Admin › Products › a product)

**Logo and placement**
- *Logo*: a built-in logo (shipped in `public/brand/`, taken from each app's own repo) or an
  uploaded one. Uploads are re-saved as square WebP in the browser (which strips location data),
  checked again by their bytes on the server, and stored in the `media` bucket under `products/`.
  SVG uploads are refused because an SVG can carry scripts.
- *Tile behind the logo*: for a dark logo on a see-through background (Zora, Zephyr).
- *Where it shows*: **Apps** (full card) or **Also from the studio** (small link, no demo).
- *Filter group* and *Status label* (Live, New, Invite only, …).

**Try it demo**
- **Built-in interactive**: pick one of the demos shipped in code. The button text, panel title,
  intro line and panel button can be reworded; leave a box empty to use the demo's own words.
- **Step-through, made here**: up to 6 screens, each a picture (required description), a caption
  and an optional tap spot (a button placed on the picture that moves to the next screen).
  Save the product with this option, then add screens in *Step-through demo screens* below the form.
  This needs no code, so a new product can have a demo the same day.
- **No demo**: the card shows the Visit button only.

Every change is logged in the Audit log. Editors and owners can change demos.

## Adding a new built-in (interactive) demo

Interactive demos are code on purpose: letting the admin paste HTML or JavaScript would open a
cross-site scripting hole and break the site's Content Security Policy.

1. Add a component in `src/components/demos/` (`"use client"`, default export, no props). Use the
   shared classes in `src/app/demos.css` (`demo-btn`, `demo-card`, `demo-list`, …) and the product
   colours `var(--pa)` (accent) and `var(--pb)` / `var(--pbf)` (button and its text).
   Respect reduced motion with `useReducedMotion()`.
2. Register it in `src/components/demos/registry.tsx` (one `dynamic(() => import(...))` line, so it
   loads only when its panel opens).
3. Add its entry (key, label, title, intro, three steps) to `src/components/demos/catalog.ts`.
4. `npm test` checks that the catalogue and the registry match and that the demo stays offline.
5. Deploy, then pick it in Admin › Products.

## Adding a built-in logo

Put the file in `public/brand/<slug>.(svg|png|webp)` and add it to `src/lib/content/logos.ts`.
`tests/demos.test.ts` rejects SVGs with scripts, event handlers, outside links or embedded content.
