import { Hono } from 'hono';
import { publishInstagramCarousel } from '../services/instagram';
import { hasActiveLicense, nowSeconds, type Env } from '../types';

export const scheduleRoutes = new Hono<{ Bindings: Env }>();

/** Max bytes per uploaded slide JPEG. */
const MAX_SLIDE_BYTES = 4 * 1024 * 1024;
/** Daily fair-use cap: posts created per license_key in a rolling 24h window. */
const DAILY_POST_LIMIT = 50;
const DAY_SECONDS = 86400;

interface ScheduledPostRow {
  id: string;
  license_key: string;
  social_account_id: string;
  caption: string;
  r2_keys_json: string;
  scheduled_at: number;
  status: string;
  published_media_id: string | null;
  error_message: string | null;
  cleanup_after: number | null;
  r2_cleaned: number;
  created_at: number;
}

export function parseR2Keys(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((entry): entry is string => typeof entry === 'string');
  } catch {
    return [];
  }
}

function publicUrls(keys: string[], baseUrl: string): string[] {
  const base = baseUrl.replace(/\/+$/, '');
  return keys.map((key) => `${base}/${key.replace(/^\/+/, '')}`);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Claims a post atomically, publishes it via Instagram, and marks the result.
 * The conditional UPDATE guarantees a post can never be published twice, even
 * if several Cron invocations overlap.
 */
export async function processSingleScheduledPost(
  env: Env,
  postId: string,
): Promise<void> {
  const claimed = await env.DB.prepare(
    "UPDATE scheduled_posts SET status = 'publishing' WHERE id = ? AND status = 'pending'",
  )
    .bind(postId)
    .run();
  if (claimed.meta.changes !== 1) {
    return;
  }

  const post = await env.DB.prepare('SELECT * FROM scheduled_posts WHERE id = ?')
    .bind(postId)
    .first<ScheduledPostRow>();

  if (!post) {
    await env.DB.prepare(
      "UPDATE scheduled_posts SET status = 'failed', error_message = ?, cleanup_after = ? WHERE id = ?",
    )
      .bind('Scheduled post not found', nowSeconds() + 3600, postId)
      .run();
    return;
  }

  try {
    const account = await env.DB.prepare(
      'SELECT platform, platform_user_id, access_token FROM social_accounts WHERE id = ? AND license_key = ?',
    )
      .bind(post.social_account_id, post.license_key)
      .first<{
        platform: string;
        platform_user_id: string;
        access_token: string;
      }>();

    if (!account || account.platform !== 'instagram') {
      throw new Error('Linked Instagram account is unavailable');
    }

    const keys = parseR2Keys(post.r2_keys_json);
    if (keys.length === 0) {
      throw new Error('Scheduled post has no attached slide images');
    }

    const mediaId = await publishInstagramCarousel(
      account.platform_user_id,
      account.access_token,
      publicUrls(keys, env.R2_PUBLIC_BASE_URL),
      post.caption,
    );

    await env.DB.prepare(
      `UPDATE scheduled_posts
       SET status = 'published', published_media_id = ?, error_message = NULL, cleanup_after = ?
       WHERE id = ?`,
    )
      .bind(mediaId, nowSeconds() + 3600, postId)
      .run();
  } catch (error) {
    await env.DB.prepare(
      `UPDATE scheduled_posts
       SET status = 'failed', error_message = ?, cleanup_after = ?
       WHERE id = ?`,
    )
      .bind(errorMessage(error), nowSeconds() + 3600, postId)
      .run();
  }
}

function parseScheduledAt(raw: string): number | null {
  const numeric = Number(raw);
  if (raw.trim() && Number.isFinite(numeric) && numeric > 0) {
    return Math.floor(numeric > 1e12 ? numeric / 1000 : numeric);
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
}

scheduleRoutes.post('/api/schedule', async (c) => {
  const licenseKey = c.req.header('X-License-Key') ?? '';
  if (!(await hasActiveLicense(c.env.DB, licenseKey))) {
    return c.json({ error: 'Invalid or inactive license' }, 403);
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json({ error: 'Expected multipart/form-data' }, 400);
  }

  const socialAccountId = String(form.get('socialAccountId') ?? '').trim();
  const caption = String(form.get('caption') ?? '');
  const scheduledAt = parseScheduledAt(String(form.get('scheduledAt') ?? ''));
  const slides = form
    .getAll('slides')
    .filter((entry): entry is File => entry instanceof File);

  if (!socialAccountId || scheduledAt === null) {
    return c.json({ error: 'socialAccountId and scheduledAt are required' }, 400);
  }
  if (slides.length < 1 || slides.length > 10) {
    return c.json({ error: 'Provide between 1 and 10 slide JPEGs' }, 400);
  }
  if (slides.some((slide) => slide.type !== 'image/jpeg')) {
    return c.json({ error: 'All slides must be image/jpeg' }, 400);
  }
  if (slides.some((slide) => slide.size > MAX_SLIDE_BYTES)) {
    return c.json(
      { error: 'Each slide must be <= 4 * 1024 * 1024 bytes' },
      400,
    );
  }

  const account = await c.env.DB.prepare(
    'SELECT id FROM social_accounts WHERE id = ? AND license_key = ?',
  )
    .bind(socialAccountId, licenseKey)
    .first<{ id: string }>();
  if (!account) {
    return c.json({ error: 'Social account not found' }, 404);
  }

  // Daily fair-use limit: count posts created by this license_key in the last
  // 24 hours. scheduled_posts.created_at is INTEGER Unix seconds (schema.sql).
  // Checked before uploading anything to R2.
  const dailyWindowStart = nowSeconds() - DAY_SECONDS;
  const dailyCountRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count FROM scheduled_posts
     WHERE license_key = ? AND created_at >= ?`,
  )
    .bind(licenseKey, dailyWindowStart)
    .first<{ count: number }>();
  if (Number(dailyCountRow?.count ?? 0) >= DAILY_POST_LIMIT) {
    return c.json(
      { error: 'Daily fair-use limit reached (50 posts/24h).' },
      429,
    );
  }

  const postId = crypto.randomUUID();
  const r2Keys: string[] = [];

  for (let index = 0; index < slides.length; index += 1) {
    const slide = slides[index];
    if (!slide) {
      continue;
    }
    const key = `posts/${postId}/slide-${String(index + 1).padStart(2, '0')}.jpg`;
    await c.env.MEDIA_BUCKET.put(key, await slide.arrayBuffer(), {
      httpMetadata: { contentType: 'image/jpeg' },
    });
    r2Keys.push(key);
  }

  await c.env.DB.prepare(
    `INSERT INTO scheduled_posts
     (id, license_key, social_account_id, caption, r2_keys_json, scheduled_at,
      status, published_media_id, error_message, cleanup_after, r2_cleaned, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, 0, ?)`,
  )
    .bind(
      postId,
      licenseKey,
      socialAccountId,
      caption,
      JSON.stringify(r2Keys),
      scheduledAt,
      nowSeconds(),
    )
    .run();

  if (scheduledAt <= nowSeconds() + 30) {
    c.executionCtx.waitUntil(processSingleScheduledPost(c.env, postId));
  }

  return c.json({ id: postId, status: 'pending' }, 201);
});

scheduleRoutes.get('/api/schedule', async (c) => {
  const licenseKey = c.req.header('X-License-Key') ?? '';
  if (!(await hasActiveLicense(c.env.DB, licenseKey))) {
    return c.json({ error: 'Invalid or inactive license' }, 403);
  }

  const rows = await c.env.DB.prepare(
    `SELECT id, social_account_id, caption, scheduled_at, status,
            published_media_id, error_message, cleanup_after, r2_cleaned, created_at
     FROM scheduled_posts
     WHERE license_key = ? AND status IN ('pending', 'publishing', 'published', 'failed')
     ORDER BY scheduled_at DESC LIMIT 30`,
  )
    .bind(licenseKey)
    .all<Record<string, string | number | null>>();

  return c.json({ posts: rows.results });
});

scheduleRoutes.delete('/api/schedule/:id', async (c) => {
  const licenseKey = c.req.header('X-License-Key') ?? '';
  const postId = c.req.param('id');

  if (!(await hasActiveLicense(c.env.DB, licenseKey))) {
    return c.json({ error: 'Invalid or inactive license' }, 403);
  }

  const post = await c.env.DB.prepare(
    "SELECT id, r2_keys_json FROM scheduled_posts WHERE id = ? AND license_key = ? AND status = 'pending'",
  )
    .bind(postId, licenseKey)
    .first<{ id: string; r2_keys_json: string }>();

  if (!post) {
    return c.json(
      { error: 'Pending scheduled post not found' },
      404,
    );
  }

  const keys = parseR2Keys(post.r2_keys_json);
  if (keys.length > 0) {
    await c.env.MEDIA_BUCKET.delete(keys);
  }
  await c.env.DB.prepare(
    'DELETE FROM scheduled_posts WHERE id = ? AND license_key = ? AND status = ?',
  )
    .bind(postId, licenseKey, 'pending')
    .run();

  return c.json({ deleted: true });
});

export default scheduleRoutes;
