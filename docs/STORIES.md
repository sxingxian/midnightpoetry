# Stories

Case studies, behind-the-build pieces and studio notes at `/stories`. Written in **Admin › Stories**
(editors and owners), read by anyone once published. The link in the menu and footer, and the row on
the landing page, appear by themselves when the first story is published.

## Writing one

1. **New story**, pick a type, and use the outline or add blocks one at a time. Stories and guides share
   the same block editor (`BlockListEditor`), so a new block type works in both.
2. Blocks you haven't filled in are left out when you save, so a half-written draft is fine.
3. **Preview** shows exactly what visitors will see. Then **Publish**, or set a date and **Schedule**.

- *Cover*: optional. Without one the story gets a drawn night sky (`StoryCover`).
- *Byline*: "Midnight Poetry Studio" unless you type another name. A person's name is also given to
  search engines as a person rather than an organisation.
- *Lead story*: the large one at the top of `/stories`. If several are marked, the newest wins.
- *About an app*: adds a link to the app and uses its colour.

## Stories about a customer

Choose **Named customer** (name, and optionally a logo, website and one line about them) or **Unnamed
customer** (a description only). Either way the story can't be published or scheduled until someone
ticks **They've agreed in writing**.

These rules are database checks, not only form checks (`20261221000200_stories.sql`):

- no customer story goes live, or stays live, without that agreement;
- an unnamed customer's row can't hold a name, website or logo;
- the agreement and the note about it are readable by staff only, and every change to it is in the Audit log.

If a customer changes their mind: **Unpublish** first, then untick the box. Earlier versions stay in
`story_revisions`, which only staff can read; remove them in the SQL editor if the customer asks for that.

## No ads

Stories never carry ads, so `/stories` keeps the site's strict security policy.
