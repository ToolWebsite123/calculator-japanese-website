# 電卓・計算サイト（開発版 v7）

Japanese calculator website, local static build. Brand name 「電卓・計算サイト」 is a
working title only — **brand and domain are undecided** (owner decides later).
No ads/trackers/CDNs/fonts, no backend/database/AI.
Preview deploy (owner-ordered 23 Dec 2026): GitHub repo
ToolWebsite123/calculator-japanese-website, GitHub Pages preview with
`<meta name="robots" content="noindex">` on all pages — **remove noindex at
real domain launch**. v7 (23 Dec 2026): full visual redesign — hero illustration (assets/hero.webp, original generated), gradient/glass header, premium key depth + display glow, per-tool hero bands with SVG icons + accent colours, 14 tool cards, unique-features + 3-step sections, micro-animations (reduced-motion respected). Colour identity: deep blue-teal / emerald dark (blue+green bridge, see colour plan research), dark theme
default (see ../color-plan-2026-12-23.md).

## Run locally (one command)

```sh
cd ~/workspace/new-tool-sites/calculator/site && python3 -m http.server 8000
```

Then open http://localhost:8000/ in a browser.

## Tests

```sh
node tests/engine.test.js
```

## Files

| File | Why |
|---|---|
| `index.html` | 電卓 home — keypad first screen, 税込/税抜 keys, memory, history |
| `keisanki/index.html` | 計算機 — same engine, own H1/intro, cross-links home |
| `shohizei/index.html` | 消費税計算 — both directions, 10%/8%/custom rate, rounding choice |
| `kansu/index.html` | 関数電卓 — sin/cos/tan DEG/RAD, log, ln, √, x², xʸ, π, e, n! |
| `nissu/index.html` | 日数計算 — diff, inclusive, weeks+days, 土日を除く (not holiday-aware) |
| `percent/index.html` | パーセント計算 — 何% / BのA% / 増減率, formula shown |
| `nenrei/index.html` | 年齢計算 — 満年齢, days lived, next birthday (Feb 29 → Mar 1 rule stated) |
| `waribiki/index.html` | 割引計算 — %オフ and 割引き |
| `jikan/index.html` | 時間計算 — add/subtract, h/m/s conversion, work time with break |
| `gasoline/index.html` | ガソリン代計算 — distance/efficiency/price, efficiency reverse |
| `jikyu/index.html` | 時給計算 — hourly pay + target-hours reverse (no tax/手取り) |
| `taishibou/index.html` | 体脂肪率計算 — US Navy estimate + BMI section (no medical advice) |
| `warikan/index.html` | 割り勘計算 — split with 端数 unit + organizer adjustment, parts sum exact |
| `otsuri/index.html` | お釣り計算 — change + fewest bills/coins breakdown + 声かけ文 copy |
| `404.html` | Custom Japanese 404 (root-relative links) |
| `favicon.ico` | Favicon matching icon.svg design |
| `assets/engine.js` | Exact rational arithmetic + safe parser (no eval), tool math; Node-exportable for tests |
| `assets/app.js` | UI: calculator, history (localStorage), dark mode, keyboard, form tools |
| `assets/style.css` | Shared mobile-first styles, system fonts, light/dark themes |
| `tests/engine.test.js` | Node unit tests for engine/tool formulas (117 tests) |
| `manifest.webmanifest` | PWA manifest (name, icon, theme) |
| `sw.js` | Service worker: offline cache of the 13 pages + assets |
| `assets/icon.svg` | Original calculator icon (SVG) |

## v2 features (gap pass, 23 Dec 2026)

- Calculator: live 途中結果 preview, 式を表示/大きい表示/分数表示/自動読み上げ toggles
  (persisted), 00 key, Ans key, exact fraction line (1÷3 → 分数：1/3), 税込/税抜 keys
  with 10%/8% + 端数処理 （切り捨て/四捨五入/切り上げ, persisted, shown in history label),
  paste normalization (full-width digits, commas, 円, 税込/税抜 suffix), share link
  (?expr=), 読み上げ (speechSynthesis ja-JP), short %/memory/keyboard help lines.
- History: memo per entry (persisted, in TXT/CSV export), 式を読み込む / 答えを追加
  (append without wiping current expression) / コピー / 答えだけコピー, 答えの合計,
  undo for delete/clear, copy-all-as-text. Cap 200, localStorage only.
- 消費税計算: multi-item mode (per-row 税抜 amount + 10%/8%, mixed-rate subtotals,
  tax per rate group with rounding, grand total), PAA formula line (×1.1 / ÷1.1),
  copy-result buttons.
- パーセント計算: added 元の数 (reverse percent) mode; 増減率 kept; formula +
  substitution shown; copy-result button. Copy-result also on 日数/年齢/割引/関数.
- PWA: manifest + icon + service worker. **Needs https or localhost to activate**
  (service workers do not run from file://); install prompt not verified.
- 日数計算 stays 土日を除く only — NOT holiday-aware (no verified holiday data source).

## Not done yet

- SEO content + keyword grouping/clustering (owner: at content-writing time)
- Domain purchase / brand name decision
- Real domain launch (remove preview noindex then), Search Console, sitemap,
  legal pages (privacy/terms/contact)
- Real-device (physical phone) test — **not verified**; headless Chrome desktop
  1280px + mobile 375px sweep done 23 Dec 2026 (29/29 checks, screenshots in
  ../screenshots-v2/). Clipboard contents not verified (headless read blocked);
  speech output not verified (API present only); PWA install not verified.
- v5 (23 Dec 2026, owner order "sub fix kry"): fix pack — tan(90°) domain error,
  割引 validation, 日数 reversed-date sign consistency, duplicate Ans removed
  (10ˣ key instead), prefers-color-scheme first visit (saved choice wins),
  focus-visible styles, custom 404 + favicon.ico, exact 100! display.
  Added 時間/ガソリン代/時給/体脂肪率+BMI/割り勘 pages (13 tools total).
  Mobile nav is one swipeable row so the keypad still fits the first screen.
  Cloudflare Worker is dashboard-uploaded: GitHub push alone does not update it.

## v6 unique batch (23 Dec 2026)

- 漢数字・大字表示 toggle on calculator pages + 「金〇〇円也」領収書 copy
  (integer yen results only).
- お釣り計算 page (14 tools total).
- History search (expression / result / memo) with count + clear.
- 年齢 page: 学年・入学/卒業年 section （目安, Apr 1/2 cohort rule).
- 結果カード画像PNG download (canvas, local only). QR share skipped:
  no original QR encoder included (would need copied library code).
- 音声入力 ja-JP (Web Speech API) with Japanese number-word parser;
  unsupported browsers show 音声入力（未対応） disabled. Actual microphone
  recognition not verified in headless testing.
