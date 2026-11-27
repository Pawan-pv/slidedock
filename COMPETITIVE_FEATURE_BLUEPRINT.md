# SlideDock — Deep Competitive Audit, Feature Blueprint & `gemini-4-hydrogen` (`xhigh`) Superpower Upgrade

> **Audit Scope:** Monorepo inspection of `apps/extension` (Manifest V3 / WXT / React 19 / TypeScript / Tailwind v4) and `apps/api` (Cloudflare Workers / Hono / D1 / R2 / Cron).
> **Core Constraint:** **$0/month fixed operating cost** (Cloudflare Free Tier + client-side IndexedDB/Canvas 2D + BYOK AI) and **minimal Chrome Web Store permissions**.

---

## 1. Current State Audit (Grounded in Actual Code)

### 1.1 What SlideDock Already Ships Today

| Capability | Current Implementation | Exact File Paths |
|---|---|---|
| **MV3 Extension Packaging & Permissions** | WXT auto-generated MV3 manifest with `sidePanel`, `storage`, `unlimitedStorage`, `tabs`, and scoped host permissions for IG, TikTok, Gemini, OpenAI, local Ollama, and API worker. | [`apps/extension/wxt.config.ts`](apps/extension/wxt.config.ts) |
| **Background Service Worker & CORS Image Proxy** | Opens Side Panel on action click / click gesture (`OPEN_SIDEPANEL_NOW`), proxies cross-origin CDN images (`FETCH_IMAGE_AS_DATA_URL`), persists swipe Blobs into IndexedDB (`SAVE_SWIPE_AND_OPEN`), opens `/studio.html` (`OPEN_STUDIO_TAB`). | [`apps/extension/entrypoints/background.ts`](apps/extension/entrypoints/background.ts) |
| **In-Feed Shadow-DOM Remix Pill** | Injects an isolated `#141418` + `#FF5A36` ✨ Remix pill onto Instagram posts/dialogs and TikTok feed/photo-mode containers via `MutationObserver`, captures up to 5 images, caption, author handle, and best-effort comments. | [`apps/extension/src/lib/contentRemix.ts`](apps/extension/src/lib/contentRemix.ts), [`apps/extension/entrypoints/instagram.content/index.ts`](apps/extension/entrypoints/instagram.content/index.ts), [`apps/extension/entrypoints/tiktok.content/index.ts`](apps/extension/entrypoints/tiktok.content/index.ts) |
| **Side Panel (3-Tab Command Center)** | Self-hosted Geist / Instrument Serif / Geist Mono typography; Remix tab (source topic, 5/7/10 slides, 6 templates, tone, Brand Kit selector, model/aspect badge), Swipes tab, Projects tab (duplicate/delete/open), Settings modal (BYOK keys, banned words, Brand Kits, workspace ZIP backup, license activation), and `UpgradeModal`. | [`apps/extension/entrypoints/sidepanel/App.tsx`](apps/extension/entrypoints/sidepanel/App.tsx), [`apps/extension/entrypoints/sidepanel/main.tsx`](apps/extension/entrypoints/sidepanel/main.tsx), [`apps/extension/src/lib/global.css`](apps/extension/src/lib/global.css) |
| **Multi-Provider AI Engine + Anti-Slop Prompting** | Supports `gemini` (`gemini-4-hydrogen` default, `gemini-4-neon`, `gemini-3.5-flash-lite` with `low`/`medium`/`high` thinking & up to 4 resized multimodal swipe images via `blobToResizedBase64`), `openai` (`gpt-4o-mini`), `ollama`, and `manual-prompt`. Includes `findSlopWords()` and strict JSON sanitizer `parseAiRemixJson()`. | [`apps/extension/src/lib/aiClient.ts`](apps/extension/src/lib/aiClient.ts), [`apps/extension/src/lib/settingsStorage.ts`](apps/extension/src/lib/settingsStorage.ts) |
| **Local Persistence & ZIP Workspace Backup** | IndexedDB `slidedock-db` (v2) storing `projects`, `swipes`, `media` (binary `Blob`s), and `brands` (Brand Kits) with orphan-safe media cleanup; full workspace backup/restore ZIP stripping secret keys. | [`apps/extension/src/db/indexedDb.ts`](apps/extension/src/db/indexedDb.ts), [`apps/extension/src/lib/workspaceBackup.ts`](apps/extension/src/lib/workspaceBackup.ts) |
| **Full-Screen Studio & Pure Canvas 2D Engine** | 3-pane `/studio.html` editor (`StudioHeader`, `SlideList`, `SlidePreview`, `Inspector`, `TemplatePicker`), 6 templates (`tiktok-pill`, `apple-notes`, `editorial-dark`, `split-screen`, `social-quote`, `soft-cta`), `4:5` / `9:16` / `1:1` aspect ratios, Pexels stock search, Ctrl+V image paste, JPEG ZIP export (`jszip`), and Pro watermark gating. | [`apps/extension/entrypoints/studio/App.tsx`](apps/extension/entrypoints/studio/App.tsx), [`apps/extension/src/lib/slideRenderer.ts`](apps/extension/src/lib/slideRenderer.ts), [`apps/extension/src/components/studio/Inspector.tsx`](apps/extension/src/components/studio/Inspector.tsx) |
| **Native Reel Video Export** | 30 FPS offscreen Canvas + `canvas.captureStream(30)` + `MediaRecorder` (`video/mp4;codecs=avc1` / `video/webm`) with 0.35s crossfades and 3% Ken Burns zoom. | [`apps/extension/src/lib/videoExporter.ts`](apps/extension/src/lib/videoExporter.ts) |
| **Zero-Cost Cloud Backend & IG Auto-Publishing** | Cloudflare Worker (Hono) + D1 + R2: Lemon Squeezy / Dodo HMAC webhook (`POST /api/webhooks/payment`), license check (`POST /api/license/verify`) with 7-day extension offline grace (`licenseClient.ts`), Instagram Login OAuth (`GET /api/oauth/instagram/*`), multipart JPEG upload to R2 + 50/day fair-use cap (`POST /api/schedule`), 3-step Graph API v22.0 container polling + publish (`services/instagram.ts`), 5-min Cron publisher, 1-hour R2 auto-cleanup, and daily token refresh. | [`apps/api/src/index.ts`](apps/api/src/index.ts), [`apps/api/src/routes/license.ts`](apps/api/src/routes/license.ts), [`apps/api/src/routes/oauth.ts`](apps/api/src/routes/oauth.ts), [`apps/api/src/routes/schedule.ts`](apps/api/src/routes/schedule.ts), [`apps/api/src/services/instagram.ts`](apps/api/src/services/instagram.ts), [`apps/api/schema.sql`](apps/api/schema.sql) |

---

### 1.2 Real Bugs & Rough Edges Found During Code Audit

1. **Missing `xhigh` Support & API Guardrails (`src/lib/aiClient.ts`, `src/types/index.ts`)**:
   - `GeminiThinkingLevel` only permits `'low' | 'medium' | 'high'`; `normalizeThinkingLevel()` drops anything else to `'low'`.
   - `maxOutputTokens` is hardcoded to `16384` (too low for `high`/`xhigh` thinking + 7-day batch JSON).
   - `postJson()` has no `AbortController` timeout (`120_000` ms needed for `xhigh` reasoning).
   - `generateWithGemini()` calls `buildSystemPrompt({ bannedWords: settings.bannedWords })` **without** `hasBrandKit`, subtly weakening Brand Kit plug adherence when `systemInstruction` runs alongside the user prompt.
2. **Comment Mining Scope Leak (`entrypoints/instagram.content/index.ts`, `entrypoints/tiktok.content/index.ts`, `src/lib/contentRemix.ts`)**:
   - Both content scripts call `mineTopComments(document)` instead of scoping to the clicked post/dialog (`mineTopComments(post)` or active modal), risking mixed comments from adjacent feed posts or navigation lists (`ul li span`).
   - `likes` on captured `ViralSwipeItem` is always `null`—no metric parsing exists yet.
3. **No Default Aspect Ratio / Template Controls in Side Panel (`entrypoints/sidepanel/App.tsx`)**:
   - `createProject()` reads `settings.defaultAspectRatio` (defaults to `'9:16'`), yet Settings has **no UI control** to change `defaultAspectRatio` or `defaultTemplateId` before launching Studio.
4. **Canvas Font Mismatch (`src/lib/slideRenderer.ts`)**:
   - `FONT_STACK` (line 58) is hardcoded to `'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif` instead of using the newly self-hosted `"Geist Variable"` and `"Instrument Serif"` loaded in Studio/Side Panel, and line 1243 watermark renders `'SlideDock'` instead of `'Made with SlideDock'`.
5. **Video Export Background-Tab Drift & Label Mismatch (`src/lib/videoExporter.ts`, `src/components/studio/StudioHeader.tsx`)**:
   - `exportProjectAsVideo()` drives frame timing via `requestAnimationFrame` (`performance.now()`), which Chrome throttles to ~1fps or pauses if the user switches tabs mid-render, stretching video length or freezing frames.
   - `StudioHeader.tsx` always labels the button `Export Reel MP4` even on setups where `getSupportedVideoFormat()` falls back to `video/webm`.
6. **Studio `isPro` & Schedule Modal Copy Desync (`entrypoints/studio/App.tsx`, `src/components/ScheduleModal.tsx`)**:
   - `StudioApp` checks license once on mount and does not subscribe to `chrome.storage.onChanged`, so activating Pro in the Side Panel while Studio is open leaves Studio gated until reload.
   - `ScheduleModal.tsx` lines 252–255 block `tooManySlides` (`> 10`), while lines 571–574 tell the user `"Only the first 10 will be published"`.
   - `ScheduleModal.tsx` line 663 renders `{post.status}` twice (plain text + pill).
7. **Cron Token Refresh Window Fragility & D1 Placeholder (`apps/api/src/index.ts`, `apps/api/wrangler.toml`)**:
   - `handleScheduled()` checks `now.getUTCHours() === 3 && now.getUTCMinutes() < 5` on a `*/5 * * * *` Cron; a single skipped or delayed invocation misses refresh for 24 hours.
   - `Inspector.tsx` fetches Pexels URLs directly from the page (`fetch(photo.full)`) without routing arbitrary web images through `background.ts` or supporting `activeTab` / `contextMenus` capture.

---

### 1.3 SlideDock vs. `slideshow.sh` — 10-Dimension Comparison

| Dimension | `slideshow.sh` (Competitor) | SlideDock (Today) | Remaining Gap & Winning Move |
|---|---|---|---|
| **1. Platform & Reach** | macOS 13+ desktop binary only (excludes Windows/Linux/Chromebook). | Chrome MV3 (Windows, Mac, Linux, Chromebook) + Edge/Arc/Brave. | **Win:** Already cross-platform; keep Chrome Web Store permission footprint minimal (`contextMenus`, `activeTab`) for instant 2-click install. |
| **2. Social Auto-Publish** | TikTok scheduling/drafts only; **zero** Instagram/Meta publishing. | Instagram Direct Carousel Publish (`graph.instagram.com` v22.0) + 9:16/4:5 MP4/WebM local export. | **Gap:** No TikTok Inbox Drafts or cross-platform schema in `apps/api`. **Move:** Add `platform` column + TikTok Content Posting API readiness (`Feature 6`). |
| **3. AI Quality & Cost** | BYOK via local Claude Code / Codex / Gemini CLI paid/local agent sessions. | BYOK Gemini 4 (`gemini-4-hydrogen` free), OpenAI, Ollama, Copy-Prompt; anti-slop `bannedWords`. | **Gap:** No `xhigh` deep reasoning workflows (multi-swipe synthesis or pre-publish scoring). **Move:** Unlock `gemini-4-hydrogen` (`xhigh`) for 7-Day DNA Batches & 0–100 Audits (`Features 2 & 3`). |
| **4. Visual Asset Sourcing** | Built-in stock/AI redraw ("different image, identical aura") + app media folder. | Pexels search (BYOK), Ctrl+V paste, Brand Kit screenshot upload, in-feed IG/TikTok image capture. | **Gap:** No right-click web clipper on Pinterest/Unsplash/X and no 1-click live web-app tab capture/device framing. **Move:** `contextMenus` + `captureVisibleTab` Mockup Framing (`Feature 4`). |
| **5. Viral Research UX** | Fragile embedded browser + TikTok login + VPN workaround inside desktop app. | Uses user's live logged-in Chrome IG/TikTok tabs + Shadow DOM ✨ Remix pill + top comments. | **Gap:** Doesn't highlight which grid posts actually broke out vs. account baseline. **Move:** In-Feed **Viral Outlier Radar** (`3.2× OUTLIER`) (`Feature 1`). |
| **6. Comment Intelligence** | Mines comments into prompts for next-post ideas. | Captures up to 15 raw comments in `topComments` and injects into remix prompt. | **Gap:** Raw comment list is passive; no instant angle clustering. **Move:** **Live Comment Goldmine** 3 clickable angle pills (`Feature 5`). |
| **7. Automation / MCP** | Local 58-tool MCP server for Claude Code / Codex / Gemini CLI. | None (`apps/api` only accepts JPEG uploads from extension). | **Gap:** AI coding agents cannot push JSON decks into SlideDock. **Move:** Worker JSON deck bridge + lightweight stdio MCP package (`Feature 7`). |
| **8. Studio & Design Polish** | Desktop slide editor + templates. | Pixel-exact HTML5 Canvas 2D (6 templates, live preview, Drag&Drop, Reel MP4/WebM). | **Gap:** No 1-click `4:5` ↔ `9:16` smart reflow, no Canvas Geist/Instrument Serif font parity, no device mockup frame for app plugs. **Move:** Cross-format reflow + device mockup rendering (`Features 4 & 6`). |
| **9. Calendar & Batching** | Built-in weekly content calendar & batch generation. | Flat project list + single-deck generation + single-post `ScheduleModal` queue. | **Gap:** Cannot generate a 7-day non-repetitive batch in one shot. **Move:** `Competitor DNA → 7-Day Batch` (`Feature 2`). |
| **10. Positioning & Unit Economics** | $99–$299 lifetime, organic SaaS growth positioning, $0 AI markup. | $99-style lifetime key (`licenses` D1), $0/mo Cloudflare Free Tier + BYOK AI. | **Keep:** Zero-COGS invariant enforced on every new Worker/R2/D1 table and endpoint. |

---

## 2. The 7 Extension-Exclusive Killer Features (Desktop Apps Cannot Match)

### Global `gemini-4-hydrogen` (`xhigh`) Contract (Applies to Features 2, 3, and Opt-In Remix)

* **Model & Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent` with header `x-goog-api-key: ${apiKey}`.
* **Tiered Thinking Strategy:**
  * `'low'`: Fast ~2s single-deck remixes & quick headline/caption tweaks (`maxOutputTokens: 16384`, `30_000` ms timeout).
  * `'medium'`: Comment-clustered single remixes with multimodal swipe vision (`maxOutputTokens: 16384`, `45_000` ms timeout).
  * `'xhigh'`: Reserved for high-ROI synthesis (`Competitor DNA → 7-Day Batch`, `Pre-Publish Viral Audit 0–100`, and opt-in `"⚡ XHigh Deep Think"` toggle on single remixes).
* **Hard API Guardrails:**
  1. Pass `thinkingConfig: { thinkingLevel }` — **never** pass `thinkingBudget` or `'minimal'`.
  2. Set `maxOutputTokens: 32768` whenever `thinkingLevel` is `'high'` or `'xhigh'`.
  3. Wrap `fetch` in an `AbortController` with `120_000` ms timeout when `'xhigh'` is used; render animated UI status `"Deep Reasoning (Hydrogen XHigh)..."`.
  4. Concatenate **only** non-thought text parts:
     ```ts
     const rawText = data.candidates?.[0]?.content?.parts
       ?.filter((p): p is { text: string; thought?: boolean } => !p.thought && typeof p.text === 'string')
       .map((p) => p.text)
       .join('') ?? '';
     ```

---

### Feature 1 — In-Feed "Viral Outlier Radar" (`instagram.content` & `tiktok.content`)

* **Why Desktop Apps Lose:** `slideshow.sh` forces users to log into TikTok inside an isolated desktop browser (often hitting captchas/region walls). SlideDock runs inside the user's authenticated Chrome session with zero extra logins.
* **Exact UX:** While browsing an Instagram profile/reels grid or TikTok profile/search grid, a passive DOM observer computes the median visible metric (views on TikTok grids, likes/views when visible in IG grid hover/aria/text) across visible grid tiles (`>= 4` tiles with numeric metrics). Any post scoring **`>= 2.0×` median** receives a Shadow-DOM badge in the **top-left** corner (opposite the top-right ✨ Remix pill): `3.2× OUTLIER 🔥` (`#141418` surface, `1px solid #FF5A36/60`, `#FF5A36` coral mono `tabular-nums` label).
* **Technical Spec:**
  * New helper in [`apps/extension/src/lib/contentRemix.ts`](apps/extension/src/lib/contentRemix.ts):
    * `parseCompactMetric(raw: string): number | null` — parses `"14.2K"`, `"1.8M"`, `"942"` cleanly (`K=1e3`, `M=1e6`, `B=1e9`).
    * `computeOutlierMultipliers(items: Array<{ el: HTMLElement; value: number }>): Map<HTMLElement, number>` — requires `>= 4` valid items and `median > 0`; returns `value / median`.
    * `attachOutlierBadge(container: HTMLElement, multiplier: number, rawMetric: number): void` — Shadow DOM pill with `data-slidedock-outlier` marker so re-renders update cleanly without duplication.
  * Extend `ViralSwipeItem` in [`apps/extension/src/types/index.ts`](apps/extension/src/types/index.ts) with optional `views?: number | null` and `outlierRatio?: number | null`, and populate `likes` / `views` during `remixPost()` in both content scripts.
  * **Zero scraping API calls:** Strictly reads already-rendered DOM nodes and aria-labels; fails silently (`return null`) if a host hides counts.

---

### Feature 2 — `gemini-4-hydrogen` (`xhigh`) "Competitor DNA → 7-Day Batch"

* **Why Desktop Apps Lose:** Competitors either run repetitive 1-by-1 prompts or burn expensive paid Claude/OpenAI tokens. `gemini-4-hydrogen` gives free 1M-context multimodal deep reasoning in a single pass.
* **Exact UX:**
  1. In Side Panel **Swipes** tab, add multi-select checkboxes on swipe cards + sticky footer bar when `>= 3` swipes (up to `10`) are selected: `[🧬 Analyze DNA & Generate 7-Day Batch]`.
  2. Clicking opens a compact batch modal/panel (choose Brand Kit, Target Format `4:5` / `9:16`, optional focus topic), fires 1 `xhigh` multimodal call displaying `"Deep Reasoning (Hydrogen XHigh)..."`.
  3. Displays a **Competitor DNA Card** (winning hook patterns, pacing rhythm, comment desires, visual aura) + 7 distinct generated decks (Day 1–Day 7, varied templates & non-overlapping angles, each with Brand Kit plug where natural), all saved into IndexedDB `projects` and tagged with `batchId` / `dnaSummary`.
* **Technical Spec:**
  * **Types (`src/types/index.ts`)**:
    * Expand `GeminiThinkingLevel = 'low' | 'medium' | 'high' | 'xhigh'`.
    * Add `CompetitorDnaBatch` interface (`id`, `createdAt`, `swipeIds`, `dnaSummary: { hookPatterns: string[]; pacingFormula: string; audienceDesires: string[]; visualDirection: string }`, `projectIds: string[]`).
    * Add optional `batchId?: string` and `dayIndex?: number` on `Project`.
  * **IndexedDB (`src/db/indexedDb.ts`)**: Bump `DATABASE_VERSION` to `3`, add `batches` object store (`keyPath: 'id'`), preserving all v1/v2 data.
  * **AI Client (`src/lib/aiClient.ts`)**:
    * Add `generateCompetitorBatchWithGemini(settings, swipes, mediaBlobs, brandKit, slideCount)` forcing `model: 'gemini-4-hydrogen'`, `thinkingLevel: 'xhigh'`, `maxOutputTokens: 32768`, `timeoutMs: 120_000`.
    * Multimodal input: sends text summaries (author, caption, `topComments`, `outlierRatio`) + up to `8` resized keyframe thumbnails (`blobToResizedBase64` at `maxWidth: 640`, `quality: 0.65` to keep request payload fast).
    * Output schema + validator `parseBatchRemixJson()`: `{ dna: { hookPatterns, pacingFormula, audienceDesires, visualDirection }, decks: AiRemixResult[] }` (validates 7 decks, enforces `findSlopWords()` check/retry hint).
  * **Fallback:** When `aiProvider === 'manual-prompt'`, offers `"Copy 7-Day DNA Prompt"` + JSON paste box using the exact same `parseBatchRemixJson()`.

---

### Feature 3 — `gemini-4-hydrogen` (`xhigh`) "Pre-Publish Viral Audit (0–100)" + 1-Click Fix

* **Why Desktop Apps Lose:** Users export mediocre AI copy without realizing Slide 1 is weak, Slide 4 drops tension, or AI-slop leaked in.
* **Exact UX:**
  * Inside `/studio.html` (`StudioHeader` adds a subtle `[⚡ Viral Audit]` ghost button next to `Export ZIP`).
  * Clicking sends all slides (text + Slide 1 rendered canvas JPEG thumbnail + active Brand Kit info + `findSlopWords()` deterministic scan) to `gemini-4-hydrogen` (`thinkingLevel: 'xhigh'`, `maxOutputTokens: 32768`, `120_000` ms timeout).
  * Opens an Obsidian Audit Slide-Over showing:
    * **Overall Score (0–100)** + 4 sub-scores (0–25 each): **Scroll-Stop Hook**, **Swipe Tension**, **Human / Anti-Slop Naturalness**, **Plug Subtlety**.
    * Deterministic slop flags from `findSlopWords()` highlighted immediately.
    * Slide-by-slide critiques + **`[✨ Apply All AI Fixes in 1 Click]`** button that patches headlines, bodies, badgeText, and caption into the active Studio `project` (keeping all background images, colors, and slide IDs intact; plus a single-level **Undo Audit** snapshot in component state!).
* **Technical Spec:**
  * New function `auditDeckWithGemini()` + `parseDeckAuditJson()` in `src/lib/aiClient.ts`.
  * New Studio component `apps/extension/src/components/studio/ViralAuditDrawer.tsx` mounted in `entrypoints/studio/App.tsx`.
  * For non-Gemini providers, allows running local deterministic audit (`findSlopWords`, word-count caps, hook length check) + `"Copy Audit Prompt"` fallback.

---

### Feature 4 — Chrome "Any-Page Clipper" (`contextMenus` + `captureVisibleTab`)

* **Why Desktop Apps Lose:** Desktop apps force users to save files to Finder/Downloads and drag them back in. A Chrome extension lives directly across every tab in the browser.
* **Exact UX:**
  1. **Right-Click Any Web Image:** Right-clicking any `<img>` on Pinterest, Unsplash, X, Reddit, Behance, etc. shows two Chrome context menu entries:
     * `"SlideDock: Save to Moodboard"` → downloads CORS-free via `background.ts`, stores in IndexedDB `media` store, increments a badge/notice.
     * `"SlideDock: Use on Active Slide"` → stores in `media` store and writes `pendingSlideImageRef` (or broadcasts `APPLY_CLIPPED_MEDIA` runtime message) so any open Studio tab immediately applies it to `activeSlide.bgImageId` (or opens Studio if closed).
  2. **1-Click Live Web-App Tab Capture + Device Mockup Framing:**
     * Inside Side Panel **Brand Kits** editor and Studio **Inspector -> Media -> Brand** tab, add `[📸 Capture Active Web Tab]`.
     * Uses `chrome.tabs.captureVisibleTab()` on the last non-extension active browser tab, saves crisp PNG Blob into IndexedDB `media`, and attaches to Brand Kit screenshots or the active slide.
     * Add optional `frameStyle?: 'none' | 'browser' | 'phone'` on `Slide` (auto-enabled on `isProductPlug` slides when a Brand Kit screenshot is used!) so [`slideRenderer.ts`](apps/extension/src/lib/slideRenderer.ts) renders the captured SaaS screenshot inside a sleek dark browser bar or rounded iPhone-style bezel with subtle drop shadow!
* **Technical Spec:**
  * **Permissions (`wxt.config.ts`)**: Add `'contextMenus'` and `'activeTab'` ONLY.
    * *Important CWS Note on Fetching Arbitrary Right-Clicked Images:* Instead of requesting `<all_urls>` (which triggers harsh Chrome Web Store review delays), `background.ts` first attempts `fetch(info.srcUrl)` (works on Unsplash, Pinterest CDN, X/Twitter `pbs.twimg.com`, Reddit `i.redd.it` which serve CORS or public assets); if CORS/cookie-blocked on a strict origin, `background.ts` uses `chrome.tabs.sendMessage` / `activeTab` fallback (with an optional runtime permission `chrome.permissions.request({ origins: [new URL(srcUrl).origin + '/*'] })` triggered from a user-gesture prompt if needed). Zero broad `<all_urls>` install warning!
  * **`background.ts`**: Register `chrome.contextMenus.create` on `chrome.runtime.onInstalled` (`contexts: ['image']`), handle `onClicked`, and handle `{ type: 'CAPTURE_VISIBLE_TAB' }` message from Side Panel / Studio (finds last normal window non-extension active tab via `chrome.tabs.query({ active: true, lastFocusedWindow: true })`, or prompts user if the active tab is `chrome://` / Studio itself, then calls `chrome.tabs.captureVisibleTab()`).
  * **`slideRenderer.ts`**: Add `drawDeviceFramedImage(ctx, img, rect, frameStyle)` helper used when `slide.frameStyle` is `'browser'` or `'phone'`.

---

### Feature 5 — Live Comment Goldmine (3-Angle Instant Remix)

* **Why Desktop Apps Lose:** Desktop apps scrape fragile headless feeds that break or omit nested comment replies. SlideDock reads the live comments already rendered while the user views a post.
* **Exact UX:**
  * When a swipe has `topComments?.length`, the Side Panel **Remix** tab displays a compact **Comment Goldmine** strip right under the captured swipe pill with 3 clickable angle pills:
    1. `💬 Answer #1 Question`
    2. `🔥 Flip Top Skeptic`
    3. `🔁 Part 2 Follow-Up`
  * Clicking any pill highlights the angle and either triggers a 1-click comment-focused remix (using `gemini-4-hydrogen` at `thinkingLevel: 'medium'` when Gemini is active, or instant heuristic fallback + prompt injection for all providers). Users can also expand/preview the top mined comments directly in Side Panel.
* **Technical Spec:**
  * **Fix Scoping (`instagram.content/index.ts`, `tiktok.content/index.ts`, `contentRemix.ts`)**: Pass `mineTopComments(post)` (and fall back to dialog root only when post is inside `[role="dialog"]`), filtering out timestamps, `"Reply"`, `"Like"`, and username-only strings (`!/^@?[\w.]+$/`, length `8..220`).
  * **Local Fast Clustering + AI Angle Hook (`src/lib/aiClient.ts`)**:
    * Add `RemixAngle = 'default' | 'answer-question' | 'flip-skeptic' | 'part-two'` to `BuildRemixPromptInput`.
    * Add lightweight deterministic comment classifier `classifyTopComments(comments: string[])` (detects question marks/interrogatives, skeptical/pushback patterns, and praise/want-more requests) to preview the exact target comment on each pill **instantly at $0 cost**, before injecting `selectedAngle` + matched comment into `buildRemixPrompt()`.

---

### Feature 6 — Cross-Format Smart Reflow (`4:5` ↔ `9:16`) + TikTok Inbox Drafts Readiness

* **Why Desktop Apps Lose:** `slideshow.sh` only outputs TikTok format; users still have to rebuild for IG Carousels or Reels. SlideDock already has Canvas 2D + `MediaRecorder` + IG Direct Publish.
* **Exact UX:**
  1. **1-Click Smart Reflow (`StudioHeader` / `SlideList`):** Clicking `[Reflow to 9:16 TikTok]` (or `4:5 IG`) duplicates the deck into the target aspect ratio, automatically adjusts `fontSizeScale` (e.g. slightly tighter `0.9` on `4:5` → `1.05` on `9:16` / `1:1`), switches `split-screen` image proportions cleanly, ensures `slide.durationMs` is set (`2500ms`), and opens the reflowed project in Studio ready for Reel export or IG/TikTok posting.
  2. **Reliable Video Export Fix:** Replace `requestAnimationFrame`-only frame stepping in `videoExporter.ts` with a background-tab-safe `setInterval` / `setTimeout` ticker (33ms) synced to `performance.now()`, plus dynamic button label in `StudioHeader.tsx` (`Export Reel MP4` vs `Export Reel WebM` based on `getSupportedVideoFormat()?.ext`).
  3. **TikTok Inbox Drafts Backend Readiness (`apps/api` + `ScheduleModal`):**
     * Extend `social_accounts` and `scheduled_posts` in `apps/api/schema.sql` to support `platform TEXT NOT NULL DEFAULT 'instagram'` (`'instagram' | 'tiktok'`), `media_type TEXT NOT NULL DEFAULT 'carousel_jpeg'` (`'carousel_jpeg' | 'photo_draft' | 'video_mp4'`), and `publish_id TEXT`.
     * Add `apps/api/src/services/tiktok.ts` + OAuth/publish routes (`/api/oauth/tiktok/start`, `/api/oauth/tiktok/callback`) using TikTok Login Kit + Content Posting API (`PULL_FROM_URL` pointing to R2's 1-hour temporary JPEGs/MP4s with `POST /v2/post/publish/inbox/video/init/` or `/v2/post/publish/content/init/` for photo carousels!), so creators land ready-to-sound-sync drafts directly inside their TikTok Inbox!
     * Keep R2 storage strictly temporary (1-hour `cleanup_after` deletion) and enforce the same `50 posts/24h` fair-use cap + max file size check (`<= 25 MB` for MP4 video uploads, `<= 4 MB` per JPEG).

---

### Feature 7 — Zero-COGS Agent Automation Bridge (Worker API + Optional Local MCP Bridge)

* **Why Desktop Apps Lose (and How We Neutralize `slideshow.sh`'s MCP Moat):** `slideshow.sh` gained viral dev-Twitter traction via its local 58-tool MCP server for Claude Code / Codex / Gemini CLI. Running a full local Node daemon inside a Chrome Extension isn't possible natively—**but SlideDock ALREADY has a zero-cost Cloudflare Worker authenticated by `X-License-Key`!**
* **Exact UX:**
  1. Any developer/founder with Claude Code, Cursor, or Codex configures a tiny standalone MCP stdio bridge (`packages/mcp` / `npx slidedock-mcp`) with `SLIDEDOCK_LICENSE_KEY` + `SLIDEDOCK_API_URL`.
  2. Agent calls tools (`create_deck`, `list_decks`, `schedule_instagram_carousel`, `schedule_tiktok_draft`, `list_connected_accounts`) which hit lightweight endpoints on our Cloudflare Worker (`apps/api/src/routes/agent.ts`).
  3. In SlideDock's Side Panel / Studio, a `[↻ Sync Agent Decks]` check pulls queued JSON decks from `GET /api/agent/decks` straight into IndexedDB (`projects` store) for visual tweaking/rendering—or agents can pass pre-rendered JPEGs/plain text templates directly via API!
* **Technical Spec (Zero-COGS Safe):**
  * **New D1 Table (`apps/api/schema.sql`)**: `agent_decks (id, license_key, title, payload_json, status, created_at, expires_at)` where `payload_json <= 64 KB`, capped at 50 active decks per license, auto-purged after 7 days in the existing `cleanupExpiredMedia` Cron.
  * **New Worker Routes (`apps/api/src/routes/agent.ts`)**:
    * `POST /api/agent/decks` (validates `X-License-Key`, validates `Project`-compatible JSON schema, inserts into `agent_decks`).
    * `GET /api/agent/decks` (extension pulls pending agent-created decks).
    * `DELETE /api/agent/decks/:id` (extension acknowledges import into IndexedDB).
  * **Optional Tiny Package (`packages/mcp/`)**: Zero-database stdio MCP server (~150 LOC using `@modelcontextprotocol/sdk` + `fetch`) exposing `create_slideshow_deck`, `list_social_accounts`, `list_scheduled_posts`, and `cancel_scheduled_post`—works identically on Windows, macOS, and Linux!

---

## 3. Exact Architecture, Permissions & Risk Matrix

### 3.1 Minimal `wxt.config.ts` Permissions (Chrome Web Store Friendly)

| Permission / Host | Status | Justification for CWS Review |
|---|---|---|
| `sidePanel`, `storage`, `unlimitedStorage`, `tabs` | **Keep** | Existing Side Panel, settings/license cache, IndexedDB media Blobs, Studio tab opening. |
| `contextMenus` | **Add (P1)** | Enables right-click `"Save to Moodboard"` / `"Use on Active Slide"` on images. Zero extra host prompts. |
| `activeTab` | **Add (P1)** | Enables 1-click `"Capture Current Tab as Product Mockup"` (`captureVisibleTab`) only when the user explicitly clicks the action button. |
| `optional_host_permissions: ['https://*/*']` | **Optional (P1)** | Only requested at runtime if a right-clicked web image blocks `fetch()` due to strict CORS; avoids `<all_urls>` install warning. |
| `https://images.pexels.com/*` (or existing hosts) | **Optional** | Keep existing IG/TikTok/Gemini/OpenAI/Ollama/API host permissions; Pexels already sets CORS headers. |

> **Explicitly Avoided:** Do **not** add `<all_urls>` to static `host_permissions`, do **not** add `cookies`, `webRequest`, or `debugger` permissions.

---

### 3.2 Exact Module & Schema Deltas

| Module / File | Exact Planned Changes |
|---|---|
| `apps/extension/src/types/index.ts` | Add `'xhigh'` to `GeminiThinkingLevel`; add `views?: number \| null`, `outlierRatio?: number \| null` to `ViralSwipeItem`; add `frameStyle?: 'none' \| 'browser' \| 'phone'` to `Slide`; add `batchId?: string`, `dayIndex?: number` to `Project`; add `CompetitorDnaBatch`, `DeckAuditResult`, `RemixAngle`; add `CAPTURE_VISIBLE_TAB` and `APPLY_CLIPPED_MEDIA` to `RuntimeMessage`. |
| `apps/extension/src/db/indexedDb.ts` | Upgrade `DATABASE_VERSION` `2 -> 3`; add `batches` store (`CompetitorDnaBatch`) with `saveBatch`, `listBatches`, `deleteBatch`. |
| `apps/extension/src/lib/aiClient.ts` | Allow `'xhigh'` in `normalizeThinkingLevel()`; pass `hasBrandKit` to `buildSystemPrompt()`; set `maxOutputTokens: 32768` for `high`/`xhigh`; add `AbortController` timeout (`120_000` ms for `xhigh`, `45_000` ms default); add `classifyTopComments()`, `RemixAngle` support, `generateCompetitorBatchWithGemini()`, `parseBatchRemixJson()`, `auditDeckWithGemini()`, `parseDeckAuditJson()`. |
| `apps/extension/src/lib/contentRemix.ts` | Fix `mineTopComments(root)` filtering; add `parseCompactMetric()`, `computeOutlierMultipliers()`, `attachOutlierBadge()`. |
| `apps/extension/entrypoints/instagram.content/index.ts` & `tiktok.content/index.ts` | Scope `mineTopComments(post)` to active post/dialog; extract `likes`/`views` when present; run grid Outlier Radar pass inside `scan()`. |
| `apps/extension/entrypoints/background.ts` | Register `contextMenus` (`Save to Moodboard`, `Use on Active Slide`), implement CORS-safe image clipping + `CAPTURE_VISIBLE_TAB` handler. |
| `apps/extension/src/lib/slideRenderer.ts` | Load/use `"Geist Variable"` & `"Instrument Serif"` cleanly on Canvas (`document.fonts.ready` / fallback stack), add `drawDeviceFramedImage()` for `'browser'`/`'phone'` plug framing, align watermark text. |
| `apps/extension/src/lib/videoExporter.ts` | Replace `rAF`-dependent frame stepping with background-safe timer loop synced to `performance.now()`; respect per-slide `durationMs`. |
| `apps/extension/entrypoints/sidepanel/App.tsx` | Add default Aspect Ratio / Template selectors in Settings; add `⚡ XHigh Deep Think` toggle + 3 Comment Goldmine pills in Remix; add multi-select + `"7-Day DNA Batch"` flow in Swipes; add `Capture Tab` in Brand Kit editor + `"Sync Agent Decks"` in Projects. |
| `apps/extension/entrypoints/studio/App.tsx` + `components/studio/*` | Subscribe `isPro` to `chrome.storage.onChanged`; add `ViralAuditDrawer` (`0–100` score + 1-click fix); add 1-click `4:5 ↔ 9:16` Smart Reflow button; add `Capture Tab` + `frameStyle` toggle in `Inspector`; fix `ScheduleModal` >10 slides copy & duplicate status pill. |
| `apps/api/schema.sql` & `apps/api/src/*` | Add `platform` / `media_type` / `publish_id` to `social_accounts` & `scheduled_posts`; add `agent_decks` table; add `routes/agent.ts` and `services/tiktok.ts` + TikTok OAuth/publish routes; widen token refresh Cron check so jitter never skips a day. |

---

### 3.3 Free-Tier ($0/month) Verification Matrix

| Resource | Free Tier Ceiling | How SlideDock Stays Safely Under Limit |
|---|---|---|
| **Cloudflare Workers** | 100,000 requests/day | All AI calls (`gemini-4-hydrogen` / OpenAI / Ollama), Canvas 2D rendering, ZIP/MP4 export, Viral Outlier Radar, Comment Goldmine, and Any-Page Clipping run **100% client-side in Chrome** (0 Worker requests). Worker only handles license checks (cached 7 days), OAuth, scheduling, and lightweight Agent JSON sync. |
| **Cloudflare D1** | 5M row reads/day, 100k writes/day, 5 GB | `agent_decks` capped at `64 KB`/deck, 50/day fair-use limit on `scheduled_posts`, automatic 7-day purge of expired agent decks. |
| **Cloudflare R2** | 10 GB storage, 1M Class A, 10M Class B, $0 egress | JPEGs/MP4s are stored **only** during the scheduled window and deleted **1 hour** after publish/failure (`cleanup_after = now + 3600`). |
| **Cloudflare Cron Triggers** | Included on Free plan | Single `*/5 * * * *` trigger executes due publishes (5/batch), R2 cleanup (100/batch), and daily token refresh. |
| **Google AI Studio (`gemini-4-hydrogen`)** | Free Tier BYOK (user's own key) | Smart tiering keeps normal edits on `low`/`medium` and reserves `xhigh` for high-value batch/audit flows, with `0` token cost to SlideDock. |

---

### 3.4 Risk Matrix

| Risk | Severity | Mitigation |
|---|---|---|
| **`gemini-4-hydrogen` `xhigh` latency or truncated JSON** | High | Always enforce `maxOutputTokens: 32768`, `AbortController(120_000)`, non-thought part filtering, `parseAiRemixJson()`/`parseBatchRemixJson()` sanitizers, animated progress indicator, and 1-click retry/copy-prompt fallback. |
| **IG/TikTok DOM obfuscation breaking Outlier Radar or Comment Mining** | Medium | Never fail swipe capture if metrics/comments fail (`try/catch`, require `>= 4` valid items for median, pure additive Shadow DOM badges, manual caption/comment paste fallback always available). |
| **Chrome Web Store rejection from broad host permissions** | High | Do **not** add `<all_urls>`; use `contextMenus` + `activeTab` + optional runtime origin permission only when a clipped image rejects `fetch()`. |
| **TikTok Content Posting API app-review / audit delay** | Medium | Ship TikTok **Inbox Drafts** (`video.upload` / `photo.upload` to Drafts Inbox, lower friction than direct public feed) and keep Instagram Direct Publish working independently so nothing blocks IG users. |
| **Canvas vs. UI font discrepancy during export** | Low | Await `document.fonts.ready` before final export renders and update `FONT_STACK` in `slideRenderer.ts` to include `"Geist Variable"` and `"Instrument Serif"`. |

---

## 4. Prioritized Build Order (`P0` → `P1` → `P2`)

Each phase is scoped to be small, independently testable via `npm run compile` + `npm run build` / `npm run typecheck`, and preserves the upgraded Side Panel & Studio UI.

### **P0 — Core Intelligence, Reliability & Immediate Competitive Edge**
1. **Phase 1: `gemini-4-hydrogen` (`xhigh`) Core Upgrade + Existing Bug Fixes**
   * Update `types/index.ts` (`'xhigh'`), `aiClient.ts` (`maxOutputTokens: 32768` for `high`/`xhigh`, `120_000` ms `AbortController`, `hasBrandKit` system-prompt fix, `RemixAngle` + `classifyTopComments()`).
   * Scope `mineTopComments(post)` in `instagram.content` / `tiktok.content`, add `defaultAspectRatio` / `defaultTemplateId` controls in Side Panel Settings, fix Studio `isPro` storage listener, `videoExporter.ts` background-tab timing, and `ScheduleModal.tsx` copy/duplicate pill.
2. **Phase 2: Live Comment Goldmine (3-Angle Pills) + `xhigh` Pre-Publish Viral Audit (`0–100`)**
   * Add the 3 clickable Comment Goldmine pills (`Answer #1 Question`, `Flip Top Skeptic`, `Part 2 Follow-Up`) in Side Panel Remix tab.
   * Add `auditDeckWithGemini()` (`xhigh`) + `ViralAuditDrawer` in `/studio.html` with 4-axis `0–100` scoring and 1-click deck fix (with undo).
3. **Phase 3: `gemini-4-hydrogen` (`xhigh`) Competitor DNA → 7-Day Batch**
   * Bump `indexedDb.ts` to v3 (`batches` store), add multi-select in Side Panel Swipes tab, and ship 1-click 7-day multimodal batch generation + DNA summary card.

### **P1 — Chrome Extension Superpowers (No Desktop App Can Copy)**
4. **Phase 4: In-Feed Viral Outlier Radar (`instagram.content` & `tiktok.content`)**
   * Implement compact metric parsing, median outlier math (`>= 2.0×`), and top-left Shadow DOM `OUTLIER` badges on IG/TikTok grids, persisting `likes`/`views`/`outlierRatio` into `ViralSwipeItem`.
5. **Phase 5: Chrome Any-Page Clipper (`contextMenus` + `captureVisibleTab`) & Device Mockup Framing**
   * Add `contextMenus` + `activeTab` to `wxt.config.ts`, image clipping handlers in `background.ts`, 1-click tab capture in Brand Kit & Studio Inspector, and `'browser'`/`'phone'` device frames + Geist/Instrument Serif font parity in `slideRenderer.ts`.

### **P2 — Multi-Platform Publishing & Developer/Agent Ecosystem**
6. **Phase 6: Cross-Format Smart Reflow (`4:5` ↔ `9:16`) + TikTok Inbox Drafts Readiness**
   * Add 1-click project reflow in Studio (`4:5` ↔ `9:16` ↔ `1:1`), and extend `apps/api` (`schema.sql`, `oauth.ts`, `schedule.ts`, `services/tiktok.ts`) + `ScheduleModal.tsx` for multi-platform Instagram + TikTok Inbox Drafts.
7. **Phase 7: Zero-COGS Agent Automation Bridge (`POST /api/agent/decks` + `packages/mcp`)**
   * Add `agent_decks` D1 table + `apps/api/src/routes/agent.ts`, Side Panel/Studio `[Sync Agent Decks]` pull, and lightweight stdio MCP client wrapper for Claude Code / Cursor / Codex.
