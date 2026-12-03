import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../fieldwork/host.css", import.meta.url), "utf8");

const block = (head) => { const i = css.indexOf(head); assert.ok(i >= 0, `no rule ${head}`); const j = css.indexOf("}", i); return css.slice(css.indexOf("{", i) + 1, j); };
const decls = (body) => Object.fromEntries([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const rootDark = decls(block(":root {"));
const lightBlock = css.slice(css.indexOf("@media (prefers-color-scheme: light)"));
const rootLight = { ...rootDark, ...decls(block.call(null, ":root {").length ? lightBlock.slice(lightBlock.indexOf("{", lightBlock.indexOf(":root")) + 1, lightBlock.indexOf("}")) : "") };
const schemes = { dark: rootDark, light: rootLight };
assert.notEqual(rootLight["--bg"], rootDark["--bg"], "the light scheme's values were read");

const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const resolve = (v, vars) => { const m = /var\(--([\w-]+)\)/.exec(v); return m ? vars[`--${m[1]}`] : v; };

const states = {
  rest: 'button, select {',
  hover: 'button:hover:not([aria-disabled="true"]), select:hover {',
  selected: 'button[aria-pressed="true"] {',
  "selected+hover": 'button[aria-pressed="true"]:hover {',
  disabled: 'button[aria-disabled="true"] {',
};

for (const [scheme, vars] of Object.entries(schemes)) {
  const rest = decls(block(states.rest));
  for (const [name, head] of Object.entries(states)) {
    test(`${scheme}: ${name} button text is at least 4.5:1 and its border at least 3:1`, () => {
      const d = { ...rest, ...decls(block(head)) };
      const bg = resolve(d.background, vars), fg = resolve(d.color, vars), edge = resolve(d["border-color"] ?? rest.border.split(" ").at(-1), vars);
      assert.ok(ratio(bg, fg) >= 4.5, `text ${ratio(bg, fg).toFixed(2)}`);
      assert.ok(ratio(edge, bg) >= 3 || edge === bg, `border against its own background ${ratio(edge, bg).toFixed(2)}`);
      assert.ok(ratio(edge, vars["--bg"]) >= 3 || edge === bg, `border against the page ${ratio(edge, vars["--bg"]).toFixed(2)}`);
    });
  }
  test(`${scheme}: the status text, the focus ring and the page's own text`, () => {
    assert.ok(ratio(vars["--muted"], vars["--bg"]) >= 4.5, "muted text");
    assert.ok(ratio(vars["--fg"], vars["--bg"]) >= 4.5, "text");
    assert.ok(ratio(vars["--focus"], vars["--bg"]) >= 3 && ratio(vars["--focus"], vars["--btn"]) >= 3, "focus ring");
  });
}
