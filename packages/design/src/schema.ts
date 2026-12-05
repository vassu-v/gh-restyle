import { z } from 'zod';
import { isVarName, VAR_NAME, VAR_VALUE_MAX, varValueProblem, VARS_MAX } from './vars';

/** Everything a user can customize lives in one versioned, validated document. */

export const TabId = z.enum(['home', 'feed', 'inbox', 'repos', 'studio']);
export type TabId = z.infer<typeof TabId>;

/**
 * Built-in Home sections. Each appears at most once; a design keeps every one (hidden ones are the "add to Home"
 * list in Studio). Append new ids at the end: older designs get them added, switched off (withAllSections).
 */
export const SectionId = z.enum(['status', 'shortcuts', 'needs', 'feed', 'inbox', 'recent', 'reviews', 'my-prs', 'assigned', 'mentions', 'starred', 'checks']);
export type SectionId = z.infer<typeof SectionId>;

export const BuiltInSection = z.object({ id: SectionId, visible: z.boolean() });
/** A Home section listing the results of any GitHub issue/PR search. Unlike built-ins, there can be several. */
export const SearchSection = z.object({
  id: z.string().regex(/^q-[a-z0-9]{1,16}$/),
  visible: z.boolean(),
  title: z.string().min(1).max(40),
  q: z.string().min(1).max(256),
});
export const HomeSection = z.union([BuiltInSection, SearchSection]);
export type HomeSection = z.infer<typeof HomeSection>;
export type SearchSection = z.infer<typeof SearchSection>;
export const isSearchSection = (s: HomeSection): s is SearchSection => 'q' in s;
/** Search sections a design may hold (Studio refuses more; the schema's array cap leaves room for built-ins). */
export const MAX_SEARCH_SECTIONS = 12;

export const InboxFilter = z.enum(['all', 'review_requested', 'mention', 'assign', 'author', 'comment', 'ci_activity']);
export type InboxFilter = z.infer<typeof InboxFilter>;

/**
 * Schemes that run code or content inside the page that opens them. On web, a shared design or a crafted /ask
 * link could otherwise hand one to window.open, and script on Gitling's origin could read the token vault.
 * Everything else may open, including app links people put in tiles (obsidian://, tel:, sms:, slack://…):
 * those only hand off to another app.
 */
const DANGEROUS_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'blob:', 'file:', 'about:', 'filesystem:', 'view-source:']);

/** True when Gitling may open this link. Parsed with URL, so "java\tscript:", case and leading spaces normalize. */
export function isSafeLink(url: string): boolean {
  try { return !DANGEROUS_SCHEMES.has(new URL(url.trim().replace(/\{query\}/g, 'q')).protocol); } catch { return false; }
}

/**
 * An ask-tile link template: safe, and its scheme is written out before any {query}, so what someone types can't
 * change it ("{query}script:…" + "java" would otherwise become javascript:).
 */
export function isSafeTemplate(t: string): boolean {
  return /^\s*[a-z][a-z0-9+.-]*:/i.test(t) && isSafeLink(t);
}

export const TileTarget = z.discriminatedUnion('type', [
  z.object({ type: z.literal('search'), q: z.string().min(1) }),
  z.object({
    type: z.literal('repo'),
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'Use owner/name'),
    tab: z.enum(['overview', 'issues', 'prs', 'code', 'commits']).default('overview'),
  }),
  z.object({ type: z.literal('user'), login: z.string().min(1) }),
  z.object({ type: z.literal('file'), repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/), path: z.string() }),
  z.object({ type: z.literal('inbox'), filter: InboxFilter }),
  z.object({ type: z.literal('link'), url: z.string().url().refine(isSafeLink, 'This kind of link can run code, so Gitling won’t open it') }),
  z.object({
    type: z.literal('ask'),
    prompt: z.string().min(1),
    template: z.string().includes('{query}'),
    dest: z.enum(['issues', 'repos', 'link']),
  }).refine((a) => a.dest !== 'link' || isSafeTemplate(a.template), { message: 'This kind of link can run code, so Gitling won’t open it', path: ['template'] }),
]);
export type TileTarget = z.infer<typeof TileTarget>;
export type TileTargetType = TileTarget['type'];

/**
 * The default design's sample tiles point at the sample account "you" (you/trail-notes). Signed in, those
 * don't exist, so the app opens the tile's editor instead of a "Not found" screen.
 */
export function isSampleTarget(t: TileTarget): boolean {
  if (t.type === 'repo' || t.type === 'file') return t.repo.split('/')[0] === 'you';
  if (t.type === 'user') return t.login === 'you';
  if (t.type === 'link') { try { const u = new URL(t.url); return u.hostname === 'github.com' && u.pathname.split('/')[1] === 'you'; } catch { return false; } }
  return false;
}

export const Tile = z.object({
  id: z.string(),
  label: z.string().min(1).max(40),
  /** icon name from the app's icon set */
  icon: z.string(),
  tint: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  count: z.boolean(),
  size: z.enum(['half', 'full']),
  target: TileTarget,
});
export type Tile = z.infer<typeof Tile>;

export const Background = z.enum(['graphite', 'black', 'paper']);
export type Background = z.infer<typeof Background>;

const Hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a colour like #1A2B3C');

/** Colours a custom theme can set. Each one replaces what the background + accent would give. Order = editor order. */
export const CUSTOM_COLORS = ['bg', 'surface', 'surfaceAlt', 'border', 'text', 'muted', 'accent', 'success', 'danger', 'warning'] as const;
export type CustomColor = (typeof CUSTOM_COLORS)[number];
/** Bundled fonts only (shipped with the app and the extension, or the device's own): never a URL. */
export const CUSTOM_FONTS = {
  body: ['geist', 'geist-mono', 'system'],
  mono: ['geist-mono', 'system-mono'],
  numbers: ['doto', 'geist-mono', 'geist'],
} as const;
export const CUSTOM_RADIUS = { min: 0, max: 24 } as const;
/** Extension-only custom CSS, in characters (UTF-16 code units, about bytes for CSS). */
export const CUSTOM_CSS_MAX = 20 * 1024;

export const CustomTheme = z.object({
  name: z.string().trim().min(1).max(40, 'Theme name: up to 40 characters').optional(),
  author: z.string().trim().min(1).max(40, 'Author: up to 40 characters').optional(),
  mode: z.enum(['dark', 'light']).optional(),
  radius: z.number().int('Corner radius must be a whole number').min(CUSTOM_RADIUS.min).max(CUSTOM_RADIUS.max, `Corner radius: ${CUSTOM_RADIUS.min} to ${CUSTOM_RADIUS.max} px`).optional(),
  colors: z.object(Object.fromEntries(CUSTOM_COLORS.map((k) => [k, Hex.optional()])) as Record<CustomColor, z.ZodOptional<typeof Hex>>).strict().optional(),
  fonts: z.object({
    body: z.enum(CUSTOM_FONTS.body).optional(),
    mono: z.enum(CUSTOM_FONTS.mono).optional(),
    numbers: z.enum(CUSTOM_FONTS.numbers).optional(),
  }).strict().optional(),
  /** Extension only: extra CSS for github.com. The app ignores it. */
  css: z.string().max(CUSTOM_CSS_MAX, 'Custom CSS: up to 20 KB').optional(),
  /** Extension only: your own values for the variables Gitling writes into github.com (src/vars.ts). */
  vars: z.record(z.string().regex(VAR_NAME, 'Variable names look like --bgColor-default'),
    z.string().min(1).max(VAR_VALUE_MAX).refine((v) => varValueProblem(v) === null, 'That variable value isn’t allowed'))
    .refine((v) => Object.keys(v).length <= VARS_MAX, `Up to ${VARS_MAX} variables`).optional(),
}).strict();
export type CustomTheme = z.infer<typeof CustomTheme>;

export const Design = z.object({
  version: z.literal(1),
  skin: z.literal('signal'),
  theme: z.object({
    accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    background: Background,
    numbers: z.enum(['dot', 'mono', 'sans']),
    tiles: z.enum(['window', 'plain']),
    density: z.number().int().min(1).max(5),
    textScale: z.number().min(0.85).max(1.3),
    /** Optional: a theme of your own on top of the fields above. Designs without it look exactly as before. */
    custom: CustomTheme.optional(),
  }),
  nav: z.object({
    tabs: z.array(TabId).min(2).max(5).refine((t) => t.includes('studio'), 'Studio must stay in the tab bar')
      .refine((t) => new Set(t).size === t.length, 'Each tab can be in the tab bar once'),
  }),
  home: z.object({
    sections: z.array(HomeSection).max(SectionId.options.length + MAX_SEARCH_SECTIONS)
      .refine((s) => new Set(s.map((x) => x.id)).size === s.length, 'Each Home section can appear once')
      .refine((s) => s.filter(isSearchSection).length <= MAX_SEARCH_SECTIONS, `Up to ${MAX_SEARCH_SECTIONS} search sections`)
      .refine((s) => s.some((x) => x.visible), 'Keep at least one section on Home'),
  }),
  tiles: z.array(Tile).max(24),
});
export type Design = z.infer<typeof Design>;

/**
 * Loads a stored design as fully as possible. A design saved by an older version (or edited by hand) may have a
 * tile or a section a newer schema rejects; dropping the whole design for that would wipe someone's setup.
 * Keeps every part that validates, falls back to `fallback` for the parts that don't, and says what was dropped.
 */
/**
 * Every Home section exactly once: sections a design leaves out are added at the end, switched off, so Studio can
 * still switch them on (it only lists the sections in the design).
 */
export function withAllSections(d: Design): Design {
  const have = new Set<string>(d.home.sections.map((s) => s.id));
  const missing = SectionId.options.filter((id) => !have.has(id));
  return missing.length ? { ...d, home: { sections: [...d.home.sections, ...missing.map((id) => ({ id, visible: false }))] } } : d;
}

/** A tile's label for "left out" messages. It comes from untrusted JSON, so only a string is used. */
const labelOf = (t: unknown) => { const l = (t as { label?: unknown } | null)?.label; return typeof l === 'string' && l ? l.slice(0, 40) : '?'; };

export function salvageDesign(input: unknown, fallback: Design): { design: Design; dropped: string[] } | null {
  const whole = Design.safeParse(input);
  if (whole.success) return { design: withAllSections(whole.data), dropped: [] };
  if (!input || typeof input !== 'object') return null;
  const src = input as Record<string, unknown>;
  const dropped: string[] = [];
  const part = <K extends keyof Design>(k: K): Design[K] => {
    let r = Design.shape[k].safeParse(src[k]);
    // Variables this version rejects are left out one by one (and named); the rest of the custom theme stays.
    if (!r.success && k === 'theme') {
      const t = src.theme as { custom?: { vars?: unknown } } | undefined;
      const vars = t?.custom?.vars;
      if (vars && typeof vars === 'object') {
        const kept: Record<string, string> = {};
        const bad: string[] = [];
        for (const [name, v] of Object.entries(vars as Record<string, unknown>)) {
          if (Object.keys(kept).length < VARS_MAX && isVarName(name) && typeof v === 'string' && v.length <= VAR_VALUE_MAX && varValueProblem(v) === null) kept[name] = v;
          else bad.push(name);
        }
        const custom = { ...t!.custom, vars: Object.keys(kept).length ? kept : undefined };
        if (!custom.vars) delete custom.vars;
        const retry = Design.shape[k].safeParse({ ...(src.theme as object), custom });
        if (retry.success) {
          r = retry;
          // Named one by one up to 10; a file with thousands of junk keys gets one summary line, not a wall.
          for (const name of bad.slice(0, 10)) dropped.push(`variable ${name.slice(0, 60)}`);
          if (bad.length > 10) dropped.push(`${bad.length - 10} more variables`);
        }
      }
    }
    // A custom theme this version rejects is left out on its own; the rest of the look still loads.
    if (!r.success && k === 'theme' && src.theme && typeof src.theme === 'object' && 'custom' in src.theme) {
      const { custom: _drop, ...rest } = src.theme as Record<string, unknown>;
      r = Design.shape[k].safeParse(rest);
      if (r.success) dropped.push('custom theme');
    }
    if (r.success) return r.data as Design[K];
    if (k !== 'tiles') dropped.push(String(k));
    return fallback[k];
  };
  const tiles = Array.isArray(src.tiles)
    ? src.tiles.flatMap((t) => { const r = Tile.safeParse(t); if (r.success) return [r.data]; dropped.push(`tile “${labelOf(t)}”`); return []; })
    : (dropped.push('tiles'), fallback.tiles);
  if (tiles.length > 24) dropped.push(`${tiles.length - 24} tile${tiles.length - 24 === 1 ? '' : 's'} over the 24-tile limit`);
  tiles.splice(24);
  const out = Design.safeParse({ ...fallback, theme: part('theme'), nav: part('nav'), home: part('home'), tiles });
  return out.success ? { design: withAllSections(out.data), dropped } : null;
}
