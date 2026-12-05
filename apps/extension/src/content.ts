import { modeOf, numbersOf } from '@gitling/design/src/tokens';
import { primerVars, safeCss } from './primer';
import { effectiveVars } from '@gitling/design/src/vars';
import { CLEAN_KEYS, loadCss, loadSettings, loadVars, onSettingsChange } from './storage';

/*
 * Applies the design in two layers:
 *  1. GitHub's own color mode follows the design (dark or light), so everything we don't override (code syntax
 *     colors, segmented controls, diff colors, …) uses GitHub's palette tuned for that mode. Signed-out GitHub
 *     defaults to light; without this, light-tuned syntax colors landed on our dark backgrounds (stress test).
 *  2. Our CSS variables on <html>, set through the CSSOM (GitHub's Content-Security-Policy allows that).
 * Turning Gitling off restores GitHub's original attributes.
 */
const root = document.documentElement;
const MODE_ATTRS = ['data-color-mode', 'data-light-theme', 'data-dark-theme'] as const;
// While Gitling is on, two attributes on <html> remember what it changed, so a fresh copy of this script
// (injected into open tabs after an extension update, see background.ts) can undo the old copy's work:
// GitHub's own mode attributes, and the names of the CSS variables set. Both are removed when it's off.
const ORIG = 'data-gitling-orig';
const VARS = 'data-gitling-vars';
// Which copy of this script owns the page now (see the end of this file).
const OWNER = 'data-gitling-owner';
const me = Math.random().toString(36).slice(2);
const readJson = <T,>(a: string, fallback: T): T => { try { const v = root.getAttribute(a); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; } };
let original: Record<string, string | null> = readJson(ORIG, Object.fromEntries(MODE_ATTRS.map((a) => [a, root.getAttribute(a)])));
const NUM_CLASSES = ['gitling-num-dot', 'gitling-num-mono', 'gitling-num-sans'];
let applied: string[] = readJson<string[]>(VARS, []);
let wantMode: Record<string, string> | null = null;
let ourClasses: string[] = [];

function setModeAttrs() {
  if (!wantMode) return;
  for (const [k, v] of Object.entries(wantMode)) if (root.getAttribute(k) !== v) root.setAttribute(k, v);
}

function clear() {
  styleEl?.remove(); styleEl = null;
  document.getElementById('gitling-custom-css')?.remove();
  for (const k of applied) root.style.removeProperty(k);
  applied = [];
  root.classList.remove('gitling-on', ...NUM_CLASSES, ...CLEAN_KEYS.map((k) => `gitling-clean-${k}`));
  wantMode = null;
  ourClasses = [];
  for (const a of MODE_ATTRS) { const v = original[a]; if (v === null) root.removeAttribute(a); else root.setAttribute(a, v); }
  root.removeAttribute(ORIG); root.removeAttribute(VARS); root.removeAttribute(OWNER);
  if (!root.getAttribute('style')) root.removeAttribute('style');
  if (!root.getAttribute('class')) root.removeAttribute('class');
}

let applyRun = 0;
async function apply() {
  const run = ++applyRun;
  const [s, custom, mine] = await Promise.all([loadSettings(), loadCss(), loadVars()]);
  if (run !== applyRun) return; // a newer change is being applied; this read may be older
  clear();
  if (!s.enabled) return;
  // A custom theme's mode decides; otherwise the background does (modeOf).
  const mode = modeOf(s.design);
  wantMode = { 'data-color-mode': mode, 'data-light-theme': 'light', 'data-dark-theme': 'dark' };
  // Re-read GitHub's own values: clear() just put them back, and GitHub may have changed them while we were off.
  original = Object.fromEntries(MODE_ATTRS.map((a) => [a, root.getAttribute(a)]));
  root.setAttribute(ORIG, JSON.stringify(original));
  root.setAttribute(OWNER, me);
  setModeAttrs();
  // The controls' values, with the person's own (settings page → Variables) on top.
  const vars = effectiveVars(primerVars(s.design), mine);
  for (const [k, v] of Object.entries(vars)) { root.style.setProperty(k, v, 'important'); applied.push(k); }
  root.setAttribute(VARS, JSON.stringify(applied));
  root.classList.add('gitling-on');
  // Our classes on <html>, which content.css acts on: the number style (so it can size the dot-matrix face up,
  // unreadable at GitHub's 12px) and one per developer-mode part that's on.
  ourClasses = [`gitling-num-${numbersOf(s.design)}`, ...CLEAN_KEYS.filter((k) => s.clean[k]).map((k) => `gitling-clean-${k}`)];
  root.classList.add(...ourClasses);
  // Extension-only custom CSS, once the person has seen the notice for it (options page). Text only: no @import.
  const css = custom.on && custom.accepted ? safeCss(custom.css) : '';
  if (css) { styleEl = document.createElement('style'); styleEl.id = 'gitling-custom-css'; styleEl.textContent = css; (document.head ?? root).append(styleEl); }
}
let styleEl: HTMLStyleElement | null = null;

apply();
onSettingsChange(apply);
// GitHub rewrites <html> attributes on theme changes and some navigations; put ours back.
// After the extension is reloaded or updated, this copy is cut off from settings (no live changes) while a fresh
// copy takes over; it must stop re-adding its own classes, or it would undo the new copy's changes.
const alive = () => { try { return !!(globalThis as unknown as { chrome?: { runtime?: { id?: string } } }).chrome?.runtime?.id; } catch { return false; } };
const watcher = new MutationObserver(() => {
  if (!alive()) return retire();
  if (!applied.length) return;
  for (const c of ['gitling-on', ...ourClasses]) if (!root.classList.contains(c)) root.classList.add(c);
  setModeAttrs();
});
watcher.observe(root, { attributes: true, attributeFilter: ['class', ...MODE_ATTRS] });
// If the extension is turned off or removed in chrome://extensions, no new copy comes: put GitHub back ourselves,
// unless a newer copy has taken the page over (it marks itself as the owner).
function retire() {
  watcher.disconnect(); clearInterval(heartbeat);
  if (root.getAttribute(OWNER) === me) clear();
}
const heartbeat = setInterval(() => { if (!alive()) setTimeout(retire, 1500); }, 2000);
