# SLIDEDOCK — MASTER ENGINEERING RULES (LOCKED)

This file is the single source of truth. Every architectural decision, file path,
UI pixel rule, hidden edge case, and database schema is locked in below.
The agent does not "figure out" anything — it executes small, deterministic tasks
one by one, and verifies with `npm run compile` / `npm run build` after each task.

Working name: **SlideDock** (replace with your brand name later).

---

## SECTION 0 — PINNED AGENT GUARDRAILS (READ FIRST, NEVER VIOLATE)

1. **EXTENSION FRAMEWORK:** Use WXT (Manifest V3) with React + TypeScript + Tailwind CSS. NEVER create a manual `manifest.json` — WXT generates it from `wxt.config.ts` and `entrypoints/`.
2. **WXT ENTRYPOINT RULE:** NEVER place helper files directly inside `entrypoints/`. Put shared code inside `src/lib/`, `src/db/`, `src/types/`, and `src/components/`.
3. **NO `html2canvas`, NO `dom-to-image`, NO `ffmpeg.wasm`:**
   - ALL slide previews and JPEG exports MUST use pure native HTML5 `<canvas>` 2D API in `src/lib/slideRenderer.ts`.
   - Video export MUST use native `canvas.captureStream(30)` + `MediaRecorder`.
4. **LOCAL STORAGE RULE:**
   - Store settings and license state in `chrome.storage.local`.
   - Store Projects, Swipes, and Image Blobs in IndexedDB using the `idb` package (`src/db/indexedDb.ts`). NEVER put images in `chrome.storage.local`.
5. **CORS IMAGE RULE:** Never draw external HTTP image URLs directly onto `<canvas>`. Always fetch external images via `background.ts`, save as `Blob` in IndexedDB, and draw via `URL.createObjectURL(blob)`.
6. **DESIGN SYSTEM:** Dark Graphite theme ONLY (`#0B0B0D` bg, `#141418` panel, `#1C1C22` card, `#27272F` border, `#F4F4F6` text, `#9A9AA6` muted, `#FF5A36` coral primary accent). NEVER use purple gradients or default browser `alert()` popups.
7. **CODE QUALITY:** Write complete, runnable code with zero `// TODO` placeholders. Run `npm run compile` (or `tsc --noEmit`) after every change and fix all TypeScript errors before finishing.

---

## SECTION 1 — LOCKED ARCHITECTURE & TECH DECISIONS (ZERO AMBIGUITY)

### Key decisions (made specifically to prevent coding-agent bugs)

- **Framework:** WXT (Manifest V3) + React + TypeScript + Tailwind CSS. WXT auto-generates `manifest.json` from `wxt.config.ts` and `entrypoints/`, preventing classic MV3 bundling bugs.
- **Slide Rendering:** Pure Native HTML5 `<canvas>` 2D Engine (**NO html2canvas**). Weak agents always try `html2canvas`, which breaks constantly in Chrome extensions due to CORS, blurry fonts, and modern Tailwind colors. Our pure Canvas 2D renderer guarantees pixel-perfect **1080×1350 (4:5 IG)** and **1080×1920 (9:16 TikTok/Reels)** JPEGs every time.
- **Video Export (Slideshow → Reel):** Native `canvas.captureStream(30)` + `MediaRecorder` (**NO FFmpeg.wasm**). FFmpeg.wasm breaks Chrome Extensions due to SharedArrayBuffer security headers. Modern Chrome natively records MP4/WebM straight from Canvas in ~40 lines of JS.
- **Local Database:** `idb` (thin IndexedDB wrapper). Images are stored as binary Blobs in IndexedDB — **never** inside `chrome.storage.local` (which crashes at 10MB).
- **Cloud Backend (100% Free Tier):** Cloudflare Workers + Hono + Cloudflare D1 + Cloudflare R2 + Cron Triggers.
- **Instagram API Path:** "Instagram API with Instagram Login" (`graph.instagram.com`). Does **not** require users to link a Facebook Page — just a free Instagram Creator/Business account.

### Exact monorepo folder structure

```
slidedock/
├── RULES.md                          # Master instructions for your coding agent
├── apps/
│   ├── extension/                    # WXT Chrome Extension
│   │   ├── wxt.config.ts             # Manifest permissions & config
│   │   ├── entrypoints/
│   │   │   ├── background.ts         # Service worker (CORS image fetch, sidepanel toggle, OAuth)
│   │   │   ├── instagram.content/    # In-feed "Remix" button on instagram.com
│   │   │   │   ├── index.ts
│   │   │   │   └── style.css
│   │   │   ├── tiktok.content/       # In-feed "Remix" button on tiktok.com
│   │   │   │   ├── index.ts
│   │   │   │   └── style.css
│   │   │   ├── sidepanel/            # Chrome Side Panel (Swipe File + Quick AI Remix)
│   │   │   │   ├── index.html
│   │   │   │   ├── main.tsx
│   │   │   │   └── App.tsx
│   │   │   └── studio/               # Unlisted Full-Screen Editor Tab (/studio.html)
│   │   │       ├── index.html
│   │   │       ├── main.tsx
│   │   │       └── App.tsx
│   │   └── src/
│   │       ├── types/index.ts        # Locked shared TypeScript interfaces
│   │       ├── db/indexedDb.ts       # IndexedDB wrapper (projects, swipes, media blobs)
│   │       ├── lib/
│   │       │   ├── slideRenderer.ts  # Pure HTML5 Canvas 2D engine + 6 viral templates
│   │       │   ├── videoExporter.ts  # Canvas -> MediaRecorder MP4/WebM Reel exporter
│   │       │   ├── aiClient.ts       # Gemini / OpenAI / Ollama / Copy-Prompt engine
│   │       │   ├── licenseClient.ts  # License activation + 7-day offline cache
│   │       │   └── apiClient.ts      # Calls Cloudflare Worker for OAuth & scheduling
│   │       └── components/           # Shared React UI components
│   └── api/                          # Cloudflare Worker (Hono)
│       ├── wrangler.toml
│       ├── schema.sql                # D1 SQLite database tables
│       └── src/
│           ├── index.ts              # Hono router + Cron handler
│           ├── routes/
│           │   ├── license.ts        # Verify license + Lemon Squeezy/Dodo webhook
│           │   ├── oauth.ts          # Instagram Login OAuth callback
│           │   └── schedule.ts       # Upload JPEGs to R2 + queue scheduled post
│           └── services/
│               └── instagram.ts      # 3-step container publish + polling + token refresh
```

---

## SECTION 2 — COMPLETE DESIGN SYSTEM & 6 VIRAL SLIDE TEMPLATES

### UI visual identity (Pro Studio Dark Theme — zero "AI Purple Slop")

| Token | Hex | Usage |
|---|---|---|
| App Background | `#0B0B0D` | Deep Graphite, page background |
| Panel / Surface | `#141418` | Panels, floating buttons |
| Elevated Card / Input | `#1C1C22` | Cards, inputs |
| Subtle Borders | `#27272F` | `1px solid` everywhere |
| Primary Text | `#F4F4F6` | Headings, body |
| Secondary / Muted Text | `#9A9AA6` | Labels, captions |
| Primary Brand Accent | `#FF5A36` | Crisp Electric Coral — stands out cleanly against Instagram/TikTok UIs and feels premium |
| Success / Live Green | `#22C55E` | Success states |
| Warning / Pro Badge Amber | `#F59E0B` | Warning, Pro badge |

- **UI Font:** Inter, system-ui, sans-serif
- **Border Radius:** `8px` (buttons/inputs), `12px` (cards)
- Never use purple gradients. Never use default browser `alert()` popups.

### Layout geometry

**In-Feed Floating Button (Instagram / TikTok):**
- Compact dark pill: `#141418` background, `1px solid #27272F` border, `#FFFFFF` text, Coral spark icon ✨ Remix.
- Appears cleanly in the **top-right corner** of carousel/post containers.
- `z-index: 9999`, Shadow DOM isolated so host CSS never breaks it.

**Side Panel (360px–400px wide):**
- Top header: Logo + `[Open Full Studio ↗]` button + Settings gear icon.
- 3 Tabs: **Remix** (active extracted post + AI prompt box) | **Swipes** (saved viral hooks) | **Projects** (saved decks).

**Full-Screen Studio (`/studio.html`):** Fixed 3-pane layout (`100vh`, no page scroll):
- **Top Bar (56px):** Editable project title | Aspect Ratio Toggle (`4:5 IG` | `9:16 TikTok/Reel` | `1:1 Square`) | `[Export ZIP]` | `[Export Reel Video]` | `[Schedule / Post]` (Coral primary button).
- **Left Panel (210px):** Vertical scrollable slide strip with thumbnails, slide numbers (`01`, `02`...), `+ Add Slide`, duplicate, delete, Move Up/Down arrows.
- **Center Canvas (flex-1, `#070709` dot-grid bg):** Live rendered HTML5 Canvas scaled cleanly to fit viewport height with zoom controls.
- **Right Inspector (320px):** Template picker (6 visual cards), Headline input, Body text input, Accent word highlighter, Background Photo picker (Upload local image / Solid color / Gradient), Font size slider, Vertical alignment (Top / Center / Bottom).

### Exact geometry of the 6 built-in viral templates (coded in `slideRenderer.ts`)

1. **`tiktok-pill` (Classic Viral Faceless Carousel):** Full-bleed background photo + subtle dark radial vignette (`rgba(0,0,0,0.35)`). Centered heavy bold white text (72px bold) wrapped inside rounded white or dark translucent pills (`borderRadius: 16px`, `padding: 12px 24px`) mimicking native TikTok/IG typography.
2. **`apple-notes` (High-Retention Notes App Look):** Warm off-white paper `#FAF8F5` with subtle noise/lines, top macOS/iOS Notes header bar (`< Notes` in `#EAB308` yellow + timestamp), bold black title (`#111111`), clean body bullet points (`#262626`).
3. **`editorial-dark` (Viral Founder / SaaS Aesthetic):** Pure dark `#0A0A0C` canvas, faint grid lines, top-left pill badge (e.g., `01 / 07`), massive tight-tracked white headline (84px), keywords wrapped in `*asterisks*` automatically highlighted in `#FF5A36` coral, bottom subtle handle `@yourhandle`.
4. **`split-screen` (Storytelling / Before-After):** Top 55% displays the background image cleanly; bottom 45% is a crisp `#141418` card with a 3px top accent divider, bold headline, and concise 2-line caption.
5. **`social-quote` (Fake Tweet / Threads Card):** Dark gradient backdrop with a centered elevated white/dark rounded card (`borderRadius: 28px`, subtle shadow), circular avatar placeholder, display name + verified blue checkmark SVG path, `@handle`, and crisp readable tweet text.
6. **`soft-cta` (Slide #Last Conversion Closer):** Heavily blurred/darkened background photo (`blur(16px)`), centered clean glassmorphic box (`rgba(255,255,255,0.08)` with `1px solid rgba(255,255,255,0.2)`), big CTA headline (e.g., "Comment SLIDE for the link"), and a bright Coral pill button graphic at bottom.

---

## SECTION 3 — COMPLETE USER FLOW (EXPLICIT + IMPLICIT HIDDEN LOGIC)

### Explicit user flows (what the user sees and does)

**First-Time Onboarding (30 seconds):**
1. User installs Chrome extension → clicks icon → Chrome Side Panel opens.
2. Compact 2-step welcome card:
   - Step 1: Enter your Brand/Niche (e.g., "AI fitness app for busy devs", handle `@fitdev`).
   - Step 2: Pick AI mode → Google Gemini API Key (with 1-click link to Google AI Studio free key), OpenAI Key, Local Ollama, or "No API Key (Copy Prompt Mode)".

**Scroll & 1-Click Capture:**
1. User scrolls Instagram or TikTok normally. Sees a viral carousel/slideshow.
2. Clicks the injected ✨ Remix button on the post.
3. Side Panel opens automatically displaying extracted caption, visible text, and thumbnails of the post's images, saved to Swipes.

**1-Click AI Remix:**
1. In Side Panel, user clicks `Generate 7-Slide Remix for My Brand`.
2. AI outputs structured JSON (Slide 1 Hook → Slides 2–6 Value/Story → Slide 7 CTA + Instagram Caption + Hashtags).
3. User clicks `Open in Full Studio`.

**Visual Polish in Full-Screen Studio:**
- `/studio.html` opens with all 7 slides already rendered using their chosen template.
- User swaps template in 1 click (e.g., `editorial-dark` → `tiktok-pill`), drags/drops background photos from their computer (or reuses saved aesthetics), tweaks a word, toggles 4:5 or 9:16.

**Export (Free & Pro):**
- **Export ZIP:** Renders every slide at full 1080×1350 (or 1080×1920) JPEG and downloads `project-name-slides.zip` locally.
- **Export Reel Video (Pro):** Plays each slide for 2.5 seconds with smooth crossfade on an offscreen canvas and downloads a ready-to-upload MP4/WebM Reel.

**Schedule & Official Auto-Post (Pro):**
1. User clicks `Schedule / Post` → if not connected, clicks `Connect Instagram` (opens Meta Instagram Login OAuth popup → saves token on Cloudflare D1 tied to their License Key).
2. User picks Date/Time (or "Post Now"), edits caption, clicks `Schedule Carousel`.
3. Extension renders final JPEGs locally → uploads directly to Cloudflare Worker → stored in R2 → Cloudflare Cron publishes via official Meta Graph API at scheduled time → auto-deletes R2 files 1 hour later.

### Implicit hidden logic (critical engineering rules the agent MUST follow)

- **CORS-Safe Image Pipeline:** Extension pages cannot draw `https://scontent.cdninstagram.com/...` URLs onto `<canvas>` directly without throwing a `SecurityError` (tainted canvas). Whenever capturing an external image URL, send `{ type: 'FETCH_IMAGE_BASE64', url }` to `background.ts`. The service worker fetches it (bypassing CORS via `host_permissions`), converts it to a Blob/DataURL, and saves the binary Blob in IndexedDB (`media` store). The Canvas ALWAYS loads images via `URL.createObjectURL(blob)` — zero CORS crashes ever.
- **DOM Selector Resilience (Instagram/TikTok change class names monthly):** Never rely solely on obfuscated Instagram class names like `._aagv` or `.x1lliihq`. Content scripts locate posts via semantic anchors (`article`, `img[srcset]`, `role="button"`, nearby time/caption text blocks) AND always include a Manual Fallback in the Side Panel ("Paste caption/topic manually") so the app never becomes unusable if Instagram changes its HTML tomorrow.
- **AI JSON Sanitizer:** Small/free AI models often wrap JSON in ` ```json ... ``` ` or add conversational text before/after. `aiClient.ts` MUST extract the substring between the first `{` and last `}`, strip trailing commas, validate slide array structure, and show a clean retry button if malformed.
- **Free vs. Pro Watermark Gating:** `slideRenderer.ts` checks `isPro: boolean`. If `!isPro`, the last 5 lines of `renderSlideToCanvas()` draw a clean semi-transparent pill at bottom-right: `Made with SlideDock`. When a valid Pro license is active, this block is skipped.
- **7-Day Offline License Grace Cache:** Valid license checks save `{ valid: true, checkedAt: Date.now() }` in `chrome.storage.local`. Only re-verify with the Cloudflare Worker if `Date.now() - checkedAt > 7 days` (or on explicit refresh).
- **Instagram API Asynchronous Container Polling (Fixes Error 9007):** Instagram rejects immediate publish calls before its servers finish downloading JPEGs. The Cloudflare backend MUST:
  1. Create child container for each slide (`is_carousel_item=true`, `image_url=https://r2-public-url/slide.jpg`).
  2. Poll `GET /{container_id}?fields=status_code` every 3 seconds (max 15 attempts) until `FINISHED`.
  3. Create parent container (`media_type=CAROUSEL`, `children=...`, `caption=...`).
  4. Poll parent container until `FINISHED`.
  5. `POST /{ig_user_id}/media_publish` with `creation_id`.
  6. Mark job `PUBLISHED` in D1 and record `cleanup_after = now + 3600` (1 hour) so the hourly Cron deletes the JPEGs from R2.
- **Auto-Refreshing 60-Day Instagram Tokens:** Long-lived Instagram Login tokens expire after 60 days. The Cloudflare Cron runs daily to check any connected account whose `token_expires_at` is within 7 days and calls `GET https://graph.instagram.com/refresh_access_token` automatically.

---

## SECTION 4 — LOCKED DATA SCHEMAS

### Shared TypeScript types (`apps/extension/src/types/index.ts`)

```ts
export type AspectRatio = '4:5' | '9:16' | '1:1';

export type TemplateId =
  | 'tiktok-pill'
  | 'apple-notes'
  | 'editorial-dark'
  | 'split-screen'
  | 'social-quote'
  | 'soft-cta';

export interface Slide {
  id: string;
  order: number;
  headline: string;        // Supports *accent* words wrapped in asterisks
  body: string;
  badgeText?: string;      // e.g. "01 / 07" or "PRO TIP"
  bgImageId?: string;      // Key referencing Blob in IndexedDB 'media' store
  bgColor: string;         // Fallback solid color hex
  textColor: string;
  accentColor: string;
  fontSizeScale: number;   // 0.7 to 1.4 (default 1.0)
  verticalAlign: 'top' | 'center' | 'bottom';
  overlayOpacity: number;  // 0 to 0.85
}

export interface Project {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  templateId: TemplateId;
  caption: string;
  handle: string;
  slides: Slide[];
  sourceSwipeId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ViralSwipeItem {
  id: string;
  platform: 'instagram' | 'tiktok' | 'manual';
  sourceUrl: string;
  authorHandle: string;
  extractedCaption: string;
  imageIds: string[];      // Keys in IndexedDB 'media' store
  savedAt: number;
}

export type AIProvider = 'gemini' | 'openai' | 'ollama' | 'manual-prompt';

export interface AppSettings {
  brandName: string;
  brandNiche: string;
  defaultHandle: string;
  aiProvider: AIProvider;
  geminiApiKey: string;
  openaiApiKey: string;
  ollamaUrl: string;       // Default: "http://localhost:11434"
  ollamaModel: string;     // Default: "llama3.1"
  apiBaseUrl: string;      // Cloudflare Worker URL
}

export interface LicenseState {
  licenseKey: string;
  isPro: boolean;
  email?: string;
  lastVerifiedAt: number;
}
```

### Cloudflare D1 database schema (`apps/api/schema.sql`)

```sql
CREATE TABLE IF NOT EXISTS licenses (
  license_key TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'revoked'
  plan TEXT NOT NULL DEFAULT 'lifetime',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS social_accounts (
  id TEXT PRIMARY KEY,
  license_key TEXT NOT NULL,
  platform TEXT NOT NULL,                -- 'instagram'
  platform_user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  access_token TEXT NOT NULL,
  token_expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (license_key) REFERENCES licenses(license_key)
);

CREATE TABLE IF NOT EXISTS scheduled_posts (
  id TEXT PRIMARY KEY,
  license_key TEXT NOT NULL,
  social_account_id TEXT NOT NULL,
  caption TEXT NOT NULL,
  r2_keys_json TEXT NOT NULL,            -- JSON array of R2 object keys (2 to 10 JPEGs)
  scheduled_at INTEGER NOT NULL,         -- Unix timestamp (seconds)
  status TEXT NOT NULL DEFAULT 'pending',-- 'pending' | 'publishing' | 'published' | 'failed'
  published_media_id TEXT,
  error_message TEXT,
  cleanup_after INTEGER,                 -- Unix timestamp when R2 files should be deleted
  r2_cleaned INTEGER NOT NULL DEFAULT 0, -- 0 or 1
  created_at INTEGER NOT NULL,
  FOREIGN KEY (social_account_id) REFERENCES social_accounts(id)
);

CREATE INDEX IF NOT EXISTS idx_scheduled_due ON scheduled_posts(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_r2_cleanup ON scheduled_posts(r2_cleaned, cleanup_after);
```

---

## SECTION 5 — EXECUTION DISCIPLINE (COPY-PASTE PROMPT WORKFLOW)

**How to use this with a coding agent:**

1. Always tell the agent: **"Read RULES.md first and obey every constraint."**
2. Run **one prompt at a time**. Test it manually in Chrome → `npm run compile` → commit to Git.
3. Only move to the next prompt once the current one runs cleanly with **zero TypeScript errors**.
4. **Never combine two prompts.**
5. After every change: fix all TypeScript errors before finishing. No `// TODO` placeholders.

### Step 0 (this file) — Pinned Agent Guardrails

The 7 guardrails at the top of this document are pinned and apply to every prompt,
without exception.

---

## LOCKED AI GENERATION CONTRACT (from the remix engine prompt)

- Strict JSON only: `{ "title": string, "caption": string, "slides": [{ "headline": string, "body": string, "badgeText": string }] }`.
- Slide 1: scroll-stopping viral hook, **under 10 words**, 1–2 power words wrapped in `*asterisks*`.
- Slides 2..(N-1): punchy standalone value, **max 25 words per slide**.
- Final slide: strong CTA (follow / comment / save / share / link), using the brand handle.
- Providers: Gemini `gemini-2.5-flash`, OpenAI `gpt-4o-mini`, Ollama (`stream: false`), or manual copy-prompt mode.
- Malformed output must produce a friendly error + clean retry path; never crash the side panel.
