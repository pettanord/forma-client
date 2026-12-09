# @forma/client

The shared layer every Forma site frontend is built on. One package, four
jobs — so a bug fixed here is fixed for every church at their next
`npm update`, and a new site starts at "wire the design" instead of
"re-implement the plumbing".

Forma CMS (`forma-cms`) is the backend; this package never sees a service
role key. Reads use the Supabase **anon** key (RLS limits it to published
content by design), writes go through the Forma admin's `/api/*` endpoints.

## Install

Not on npm. Consume it from the repo:

```jsonc
// package.json in a site frontend
"dependencies": {
  "@forma/client": "github:pettanord/forma-client"
  // or during local development:
  // "@forma/client": "file:../forma-client"
}
```

## 1. Typed content queries

```ts
// lib/forma.ts in the site frontend
import { createForma } from "@forma/client";

export const forma = createForma({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  siteId: process.env.NEXT_PUBLIC_FORMA_SITE_ID!,
  formaApiUrl: process.env.NEXT_PUBLIC_FORMA_API_URL!, // https://formacms.se
});
```

```ts
const news = await forma.getPosts({ type: "news", locale: "sv", limit: 6 });
const post = await forma.getPost(slug);
const slides = await forma.getCarousel();               // "homepage-hero"
const courses = await forma.getCourses({ locale: "sv" });
const theme = await forma.getTheme();
const contact = await forma.getSection("contact-info"); // null until set
const many = await forma.getSections(["contact-info", "service-times"]);

// Writes always go through Forma's API, never straight to the database:
await forma.api("/api/contact", { email, message });
```

Every query is filtered on `siteId` inside the package — the shared
database holds other sites' content too, and that filter is not optional.

Resolve section fields over your static copy with the bundled helpers —
"the Forma value when set, else the site's own fallback", per field:

```ts
import { sText, sImage, sRich, sParagraphs } from "@forma/client";

const hero = {
  title: sText(section, "title", copy.hero.title),
  photo: sImage(section, "photo", "/uploads/hero.jpg"), // http(s) or fallback
  body: sRich(section, "body"),                 // Tiptap doc or null
  paragraphs: sParagraphs(section, "body"),     // plain strings or null
};
```

The site renders identically until someone edits, and clearing a field in
Forma restores the original. For `sImage`, give the `<img>` frame
`object-fit: cover` + a fixed aspect ratio so any uploaded image sits in
the design.

## 2. Rendering richtext

Forma's editors store Tiptap JSON. Render it with the shared component
instead of re-implementing the walk per site:

```tsx
import { RichText, richTextToPlainText } from "@forma/client/rich-text";

<RichText content={post.body} className="prose" />;
const metaDescription = richTextToPlainText(post.body).slice(0, 160);
```

Unknown node types render their children as readable text — a Forma
upgrade must never leave a hole in a page that hasn't updated the package.

## 2b. Rendering course & lesson videos

Forma videos live on Vimeo, YouTube, or the site's own Vimeo OTT library.
`videoEmbedSrc` turns any Forma video shape — a `/api/courses/lesson`
response, or an anon-readable lesson/course row — into the iframe src (or
null when there is nothing to play):

```tsx
import { videoEmbedSrc } from "@forma/client";

const src = videoEmbedSrc(lesson);
{src && <iframe src={src} allow="autoplay; fullscreen" allowFullScreen />}
```

It handles the unlisted-Vimeo `id/hash` form (`?h=`), uses YouTube's
nocookie host with `rel=0`, and for OTT returns the API-minted per-viewer
`embed_url` — OTT playback is an expiring authorization, so there is never
a static URL to build client-side. Build new course pages on this helper
and every current and future provider works from day one.

## 3. Declaring editable sections (build-time sync)

The frontend is the thing that knows which editable slots it renders, so
it declares them. Create `forma.sections.mjs` in the site repo:

```js
import { defineSections } from "@forma/client";

export default defineSections([
  {
    key: "home-hero",                 // becomes /pages/home-hero in Forma
    label: "Startsidans hero",
    previewPath: "/",
    fields: [
      { key: "heading", label: "Rubrik", type: "text",
        hint: "Den stora raden överst." },
      { key: "image", label: "Bakgrundsbild", type: "image" },
      // A layout choice editors (and Forma's AI editor) may flip — no code change:
      { key: "layout", label: "Bildens placering", type: "select",
        options: [{ value: "image-left", label: "Bild till vänster" }, { value: "image-right", label: "Bild till höger" }] },
    ],
  },
]);
```

Wire the sync as a build step and add the env:

```jsonc
// package.json
"scripts": { "postbuild": "forma-sync-sections" }
```

```
NEXT_PUBLIC_FORMA_API_URL=https://formacms.se
NEXT_PUBLIC_FORMA_SITE_ID=<site id>
FORMA_SCHEMA_SYNC_SECRET=<Settings → Integrations → Schema sync secret>
```

Add a `<Section>` slot to the template, deploy, and the field appears in
the customer's Forma admin by itself. No secret in the env = the sync
skips with a warning (local builds don't need production credentials); a
configured sync that fails **fails the build** — a slot that silently
never registers is a slot nobody can edit.

Sections removed from the manifest are flagged as orphaned in Forma,
never deleted — the customer's written content survives refactors.

Each section may declare `page: "Om oss"` (the display name of the page
it sits on — Forma groups /pages by it) and `locale: "sv"` (the language
of its copy — a bilingual site declares one section per locale, and Forma
turns the tags into language tabs). Both optional: without them the
section lists flat, like before the fields existed.

## 3b. Pages editors build from blocks

Sections are fixed slots. Blocks let an editor make NEW pages in Forma
(Pages → New page) and fill them with blocks of the kinds your site knows
how to draw. Declare the kinds in the manifest; the design stays in your
components.

```js
// forma.sections.mjs
import { defineManifest } from "@forma/client";

export default defineManifest({
  sections: [/* … */],
  blocks: [
    { key: "text", label: "Text", fields: [
      { key: "heading", label: "Heading", type: "text" },
      { key: "body", label: "Text", type: "richtext" },
    ] },
    { key: "image-text", label: "Image and text", fields: [
      { key: "heading", label: "Heading", type: "text" },
      { key: "body", label: "Text", type: "richtext" },
      { key: "image", label: "Image", type: "image" },
      { key: "side", label: "Image on", type: "select",
        options: [{ value: "left", label: "Left" }, { value: "right", label: "Right" }] },
    ] },
  ],
});
```

Render them from one catch-all route that only answers addresses no other
route owns:

```tsx
// app/[...slug]/page.tsx
const page = await forma.getPage(slug.join("/"));
if (!page) notFound();
return page.blocks.map((b) => {
  const Block = BLOCKS[b.type];          // your own components
  return Block ? <Block key={b.id} content={b.content} /> : null;  // unknown kind → skip
});
```

**Zones** put blocks on your OWN pages too: declare where, and render it.

```js
zones: [
  { key: "home-after-events", label: "Under the events", page: "Home",
    previewPath: "/", blocks: ["text", "image-text"] },   // omit blocks = every kind
],
```

```tsx
const extra = await forma.getZone("home-after-events");   // [] until an editor adds something
{extra.map((b) => { const Block = BLOCKS[b.type]; return Block ? <Block key={b.id} content={b.content} /> : null; })}
```

The sync never touches what editors put in a zone; a zone you stop
declaring is flagged in Forma and keeps its blocks.

**The menu**: editors tick "Show in the site's menu" on a built page.
Append those after your own menu items (fetch it in the layout — the menu
is on every page, and Forma revalidates the whole site when it changes):

```tsx
const extra = await forma.getMenuPages({ locale });   // [{ label, path }]
{extra.map((p) => <a key={p.path} href={`/${p.path}`}>{p.label}</a>)}
```

**Appearance** — background, width, spacing per block. Add
`appearance: true` to a kind in the manifest and Forma's page builder offers
an Appearance panel on those blocks: no background / a colour / an image
(darkened by a slider), whether the background reaches the whole window or
sits around the content, content width (narrow / normal / wide), and space
above and below (none / small / normal / large). It is stored on the block
as `style`; `blockFrame(block)` turns it into what you draw — your design
still decides the actual sizes:

```tsx
import { blockFrame } from "@forma/client";

function Frame({ block, children }) {
  const f = blockFrame(block);       // { className, backgroundStyle, extent, tone, … }
  return (
    <div className={f.className} style={f.extent === "full" ? f.backgroundStyle : undefined}>
      <div className="container">
        <div className="forma-block-panel" style={f.extent === "content" ? f.backgroundStyle : undefined}>
          {children}
        </div>
      </div>
    </div>
  );
}
```

Put the frame OUTSIDE your page container so a full-width background really
reaches the edges, and let the spacing classes (`forma-block--top-large` …)
replace any gap between blocks — otherwise two coloured bands get a white
stripe between them. `tone` ("light" / "dark") says which text colour to
use on the background; override your text/background variables on
`.forma-block--tone-light`. A kind without `appearance` never gets the panel,
and a block's `style` is simply absent until an editor chooses something.

Omitting `blocks` from the manifest leaves Forma's stored block types as
they are; a kind you stop declaring is flagged in Forma, never deleted, and
the pages that use it keep their content. Saving a page revalidates
`/{path}` (`kind: "page"`).

## 4. Receiving revalidation

When an editor saves in Forma, Forma POSTs to the site so the change shows
immediately instead of after the next cache expiry:

```ts
// app/api/revalidate/route.ts
import { createRevalidateHandler } from "@forma/client/revalidate";

export const POST = createRevalidateHandler({
  secret: process.env.FORMA_REVALIDATE_SECRET!, // Settings → Integrations
  paths: { post: ["/nyheter"] },                // optional per-kind extras
});
```

The layout root always revalidates; `paths` adds precision per kind
(`post`, `page-section`, `theme`, `carousel`, `course`, `product`).

## The rule that makes self-service real

When building a site on this package: **no copy and no image goes into
JSX except structural chrome** (nav labels, footer legal text). Everything
else renders through a section or a content query. A slot skipped here is
a slot the customer emails about for the next three years.

## Contracts this package pins

- Section manifest shape ⇄ `forma-cms/lib/page-sections/schema.ts`
- Revalidation POST shape ⇄ `forma-cms/lib/revalidate.ts`
- Content columns ⇄ `forma-cms/schema.sql`
- Video shape & embed URLs ⇄ `forma-cms/lib/video-embed.ts` +
  `/api/courses/lesson` (`video_provider`/`video_id`/`embed_url`)

A change on either side of any of these updates both repos in one breath.
