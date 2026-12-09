// Block appearance — how an editor placed a block on the page in Forma
// (Pages → a block → Appearance): a background colour or a darkened image,
// how far the background reaches, the content width and the space above and
// below. Stored on the block as `style`; this turns it into what a site
// needs to draw it. Mirrors forma-cms lib/page-blocks/rules.ts — change both
// in one breath.
//
// A site opts a kind of block in with `appearance: true` in its manifest;
// Forma only offers the panel for those kinds.

import type { PageBlock } from "./types.js";

export type BlockSpace = "none" | "small" | "normal" | "large";

export interface BlockStyle {
  background?: "color" | "image";
  /** #rrggbb */
  color?: string;
  image?: string;
  /** How much a background image is darkened, 0–90 (percent). Default 40. */
  dim?: number;
  /** "full" = the background reaches the whole window; absent = around the content. */
  extent?: "full";
  /** Content width; absent = the site's normal width. */
  width?: "narrow" | "wide";
  spaceTop?: Exclude<BlockSpace, "normal">;
  spaceBottom?: Exclude<BlockSpace, "normal">;
  /** Text colour on the background; absent = chosen from the background. */
  text?: "light" | "dark";
}

export interface BlockFrame {
  /** Has a background at all. */
  background: boolean;
  /** Where the background goes: the outer band (full) or a panel around the content. */
  extent: "content" | "full";
  width: "narrow" | "normal" | "wide";
  spaceTop: BlockSpace;
  spaceBottom: BlockSpace;
  /** Text colour to use on the background; null without one. */
  tone: "light" | "dark" | null;
  /**
   * The background as inline CSS (colour, or the image with its darkening
   * baked in as a gradient layer) — put it on the band (extent "full") or on
   * the content panel (extent "content"). Empty without a background.
   */
  backgroundStyle: Record<string, string>;
  /** Class names for the wrapper: forma-block, --full, --w-wide, --top-large, --tone-light … */
  className: string;
}

const DEFAULT_DIM = 40;

function isDark(hex: string): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
}

/** What a site needs to draw a block's appearance. Tolerant: odd values fall back to the defaults. */
export function blockFrame(block: Pick<PageBlock, "style"> | { style?: unknown }): BlockFrame {
  const s = (typeof block.style === "object" && block.style !== null ? block.style : {}) as BlockStyle;
  const color = typeof s.color === "string" && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : null;
  const image = typeof s.image === "string" && /^https?:\/\//i.test(s.image) ? s.image : null;
  const kind = s.background === "color" && color ? "color" : s.background === "image" && image ? "image" : null;
  const dim = Math.min(90, Math.max(0, Number.isFinite(Number(s.dim)) && s.dim !== undefined ? Number(s.dim) : DEFAULT_DIM)) / 100;
  const space = (v: unknown): BlockSpace => (v === "none" || v === "small" || v === "large" ? v : "normal");

  const backgroundStyle: Record<string, string> =
    kind === "color"
      ? { backgroundColor: color! }
      : kind === "image"
        ? {
            backgroundColor: "#333",
            backgroundImage: `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim})), url(${JSON.stringify(image)})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }
        : {};
  const tone: BlockFrame["tone"] = kind
    ? s.text === "light" || s.text === "dark"
      ? s.text
      : kind === "image" || isDark(color!)
        ? "light"
        : "dark"
    : null;
  const extent = kind && s.extent === "full" ? "full" : "content";
  const width = s.width === "narrow" || s.width === "wide" ? s.width : "normal";
  const spaceTop = space(s.spaceTop);
  const spaceBottom = space(s.spaceBottom);

  const className = [
    "forma-block",
    kind ? "forma-block--bg" : "",
    kind ? `forma-block--${extent}` : "",
    width !== "normal" ? `forma-block--w-${width}` : "",
    `forma-block--top-${spaceTop}`,
    `forma-block--bottom-${spaceBottom}`,
    tone ? `forma-block--tone-${tone}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return { background: Boolean(kind), extent, width, spaceTop, spaceBottom, tone, backgroundStyle, className };
}
