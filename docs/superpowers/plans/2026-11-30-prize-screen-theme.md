# Prize Screen Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the prize screen follow the Telegram app's light or dark setting, with today's light look and one fixed dark look.

**Architecture:** `prizePage` keeps returning one HTML string. A script in the head reads `Telegram.WebApp.colorScheme`, sets `data-theme` on `<html>`, and paints the Telegram header, background, and bottom bar. CSS variables supply the two palettes. The prize API and the database stay unchanged.

**Tech Stack:** TypeScript, Node.js 22, the prize page HTML string in `src/prize-screen.ts`, Node's built-in test runner.

## Global Constraints

- No switch on the screen.
- No stored preference in Postgres, and no change to the prize API.
- `Telegram.WebApp.colorScheme === "dark"` selects dark. Every other value, including a missing WebApp, selects light.
- The page loads `telegram-web-app.js`, then the theme script in the head sets the theme before the body is shown.
- That script sets the header, the page background, and the bottom bar to the page color. The calls that paint those three white today are replaced by this step. They do not run again with white.
- If Telegram rejects one of those calls, the page colors still apply.
- `themeChanged` runs that same step again.
- Light and dark colors are exactly the table in `docs/superpowers/specs/2026-11-30-prize-screen-theme-design.md`.
- The layout, the Russian copy, and the rows stay as they are. The maintenance text uses the same colors.
- A tinted Telegram theme still gets the light column or the dark column, from `colorScheme` alone. Chat messages stay as they are.
- Update `docs/state.md` in the same change: move this behavior from Planned to Has.
- Do not commit unless the user explicitly asked the agent to commit. The user commits and pushes.

## File structure

- `src/prize-screen.ts` — `prizePage` HTML. The theme CSS and the head script live here. `prizeApi` is untouched.
- `test/prize-screen.test.ts` — one new page test. The API tests stay as they are.
- `docs/state.md` — the built behavior moves from Planned to Has.

---

### Task 1: Prize screen follows Telegram light and dark

**Files:**
- Modify: `src/prize-screen.ts` (`prizePage`, the `<head>` and the bottom script's white color calls)
- Modify: `test/prize-screen.test.ts` (after the test `the prize page lists saved prizes and a blue create row under the current prize`)
- Modify: `docs/state.md` (intro sentence, Has, Planned)

**Interfaces:**
- Consumes: `prizePage(maintenance: boolean): string` from `src/prize-screen.ts`. No new export.
- Produces: the same function. The HTML head contains both palettes, reads `colorScheme`, listens for `themeChanged`, and calls `setHeaderColor`, `setBackgroundColor`, and `setBottomBarColor`. The body script does not call those three.

- [ ] **Step 1: Write the failing test**

Add this test to `test/prize-screen.test.ts` immediately after the test `the prize page lists saved prizes and a blue create row under the current prize`:

```ts
test("the prize page follows the Telegram light or dark theme", () => {
  const page = prizePage(false);
  const head = page.slice(0, page.indexOf("<body>"));
  const body = page.slice(page.indexOf("<body>"));
  assert.ok(head.includes("telegram-web-app.js"));
  assert.ok(head.indexOf("telegram-web-app.js") < head.indexOf("colorScheme"));
  assert.match(head, /colorScheme === "dark"/);
  assert.match(head, /themeChanged/);
  assert.match(head, /setHeaderColor/);
  assert.match(head, /setBackgroundColor/);
  assert.match(head, /setBottomBarColor/);
  assert.match(head, /#ffffff/);
  assert.match(head, /#000000/);
  assert.match(head, /#8e8e93/);
  assert.match(head, /#f2f2f7/);
  assert.match(head, /#e5e5ea/);
  assert.match(head, /#007aff/);
  assert.match(head, /#1c1c1e/);
  assert.match(head, /#2c2c2e/);
  assert.match(head, /#38383a/);
  assert.match(head, /#0a84ff/);
  assert.equal(body.includes("setHeaderColor"), false);
  assert.equal(body.includes("setBackgroundColor"), false);
  assert.equal(body.includes("setBottomBarColor"), false);
  assert.match(prizePage(true), /#1c1c1e/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
node --import tsx --test --test-concurrency=1 --test-name-pattern "follows the Telegram light or dark theme" test/prize-screen.test.ts
```

Expected: FAIL. `colorScheme` is not in the head, so `head.indexOf("telegram-web-app.js") < head.indexOf("colorScheme")` is false. Exit code is 1.

- [ ] **Step 3: Write the minimal implementation**

In `src/prize-screen.ts`, replace the `<head>` style and add the theme script immediately after `telegram-web-app.js`. Replace this:

```html
<meta name="color-scheme" content="light">
<title>Приз</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: #000; max-width: 100%; overflow-x: hidden; }
  body { font: 16px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 12px 16px 24px; }
  h1 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.2; text-align: center; }
  #current { margin: 2px 0 14px; min-height: 1.2em; color: #8e8e93; font-size: 13px; line-height: 1.3; text-align: center; }
  input { display: block; width: 100%; min-width: 0; margin: 0 0 8px; padding: 10px 12px; border: 0; border-radius: 10px; background: #f2f2f7; color: #000; font: inherit; outline: none; }
  input::placeholder { color: #8e8e93; }
  #notice { margin: 0 0 8px; color: #8e8e93; font-size: 13px; }
  #notice:empty { display: none; }
  button.row { display: block; width: 100%; max-width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; border-bottom: 1px solid #e5e5ea; border-radius: 0; background: transparent; color: #000; font: inherit; line-height: 1.3; text-align: left; white-space: normal; cursor: pointer; -webkit-appearance: none; appearance: none; }
  button.row:active { background: #f2f2f7; }
  button.row .line { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 100%; min-width: 0; padding: 12px 2px; white-space: normal; }
  button.row .name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; white-space: normal; line-height: 1.3; }
  button.row .meta { flex: 0 0 auto; color: #8e8e93; font-size: 13px; line-height: 1.2; white-space: nowrap; }
  button.row.create, button.row.create .meta { color: #007aff; }
</style>
```

with this:

```html
<meta name="color-scheme" content="light">
<title>Приз</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  :root {
    color-scheme: light;
    --bg: #ffffff;
    --text: #000000;
    --muted: #8e8e93;
    --field: #f2f2f7;
    --line: #e5e5ea;
    --press: #f2f2f7;
    --create: #007aff;
  }
  :root[data-theme="dark"] {
    color-scheme: dark;
    --bg: #1c1c1e;
    --text: #ffffff;
    --muted: #8e8e93;
    --field: #2c2c2e;
    --line: #38383a;
    --press: #2c2c2e;
    --create: #0a84ff;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--text); max-width: 100%; overflow-x: hidden; }
  body { font: 16px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 12px 16px 24px; }
  h1 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.2; text-align: center; }
  #current { margin: 2px 0 14px; min-height: 1.2em; color: var(--muted); font-size: 13px; line-height: 1.3; text-align: center; }
  input { display: block; width: 100%; min-width: 0; margin: 0 0 8px; padding: 10px 12px; border: 0; border-radius: 10px; background: var(--field); color: var(--text); font: inherit; outline: none; }
  input::placeholder { color: var(--muted); }
  #notice { margin: 0 0 8px; color: var(--muted); font-size: 13px; }
  #notice:empty { display: none; }
  button.row { display: block; width: 100%; max-width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--text); font: inherit; line-height: 1.3; text-align: left; white-space: normal; cursor: pointer; -webkit-appearance: none; appearance: none; }
  button.row:active { background: var(--press); }
  button.row .line { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 100%; min-width: 0; padding: 12px 2px; white-space: normal; }
  button.row .name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; white-space: normal; line-height: 1.3; }
  button.row .meta { flex: 0 0 auto; color: var(--muted); font-size: 13px; line-height: 1.2; white-space: nowrap; }
  button.row.create, button.row.create .meta { color: var(--create); }
</style>
<script>
(function () {
  var app = window.Telegram && window.Telegram.WebApp;
  function applyTheme() {
    var dark = !!(app && app.colorScheme === "dark");
    var bg = dark ? "#1c1c1e" : "#ffffff";
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", dark ? "dark" : "light");
    if (!app) return;
    try {
      if (app.setHeaderColor) app.setHeaderColor(bg);
      if (app.setBackgroundColor) app.setBackgroundColor(bg);
      if (app.setBottomBarColor) app.setBottomBarColor(bg);
    } catch (error) {}
  }
  applyTheme();
  if (app && app.onEvent) app.onEvent("themeChanged", applyTheme);
})();
</script>
```

In the bottom script, delete the white paint. Remove this block and leave `app.ready()`, the maintenance branch, and the prize fetch as they are:

```js
if (app) {
  try {
    if (app.setHeaderColor) app.setHeaderColor("#ffffff");
    if (app.setBackgroundColor) app.setBackgroundColor("#ffffff");
    if (app.setBottomBarColor) app.setBottomBarColor("#ffffff");
  } catch (error) {}
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:

```bash
node --import tsx --test --test-concurrency=1 --test-name-pattern "prize page" test/prize-screen.test.ts
```

Expected: PASS for `the prize page follows the Telegram light or dark theme` and `the prize page lists saved prizes and a blue create row under the current prize`.

- [ ] **Step 5: Update `docs/state.md`**

In the intro, replace:

```markdown
`2026-11-30-prize-screen-theme-design.md` is approved and not built.
```

with:

```markdown
`2026-11-30-prize-screen-theme-design.md` is built.
```

Add this bullet under Has, after the prize-screen bullet that mentions `Найти или создать`:

```markdown
- The prize screen follows the Telegram app's light or dark theme. Light is the white screen. Dark is the same layout on a dark background. Changing the Telegram theme while the screen is open updates it.
```

Remove this bullet from Planned:

```markdown
- The prize screen follows the Telegram app's light or dark theme. Light stays the white screen. Dark is the same layout on `#1c1c1e`. Changing Telegram's theme while the screen is open updates it. Spec: `docs/superpowers/specs/2026-11-30-prize-screen-theme-design.md`.
```

- [ ] **Step 6: Run the full test file**

Run:

```bash
node --import tsx --test --test-concurrency=1 test/prize-screen.test.ts
```

Expected: PASS. The prize API tests are unchanged.

- [ ] **Step 7: Commit only if the user asked**

Skip this step unless the user explicitly asked the agent to commit. Otherwise leave the files uncommitted.

When committing, stage only the three files above. Message:

```bash
git add src/prize-screen.ts test/prize-screen.test.ts docs/state.md
git commit -m "$(cat <<'EOF'
feat: follow Telegram light and dark on the prize screen

EOF
)"
```

If that commit adds a `Co-authored-by` trailer, replace it so the author and committer stay the git config user, as `AGENTS.md` describes. Read `git log -1 --format=%B` and confirm the trailer is absent. Do not push.
