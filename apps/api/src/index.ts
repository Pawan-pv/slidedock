import { Hono } from 'hono';
import licenseRoutes from './routes/license';
import oauthRoutes from './routes/oauth';
import { parseR2Keys, scheduleRoutes } from './routes/schedule';
import {
  publishInstagramCarousel,
  refreshExpiringInstagramTokens,
} from './services/instagram';
import { nowSeconds, type Env } from './types';

const app = new Hono<{ Bindings: Env }>();

app.use('*', async (c, next) => {
  const origin = c.req.header('Origin') ?? '';
  const configuredOrigin = c.env.ALLOWED_ORIGIN ?? '';
  const allowed =
    Boolean(origin) &&
    (origin.startsWith('chrome-extension://') ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
      (Boolean(configuredOrigin) && origin === configuredOrigin));

  if (allowed) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Vary', 'Origin');
  }
  c.header(
    'Access-Control-Allow-Headers',
    'Content-Type, X-License-Key, X-Signature',
  );
  c.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  c.header('Access-Control-Max-Age', '86400');

  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204);
  }
  await next();
});

app.get('/health', (c) =>
  c.json({ ok: true, service: 'slidedock-api', time: nowSeconds() }),
);

app.get('/api/config', (c) => {
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json({
    version: 1,
    bannedWords: [
      'stop scrolling',
      'unlock',
      'game-changer',
      'elevate',
      'dive in',
      'transform your',
      'secret hack',
      'supercharge',
      'revolutionize',
      'seamless',
      'unleash',
      "here's why",
      "let's break it down",
      'master the art',
    ],
    selectors: {},
  });
});

app.route('/', licenseRoutes);
app.route('/', oauthRoutes);
app.route('/', scheduleRoutes);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((error, c) => {
  console.error('Unhandled Worker error:', error.message);
  return c.json({ error: 'Internal server error' }, 500);
});

function logTaskError(task: string, error: unknown): void {
  console.error(
    `Cron ${task} failed:`,
    error instanceof Error ? error.message : String(error),
  );
}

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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function publicUrls(keys: string[], baseUrl: string): string[] {
  const base = baseUrl.replace(/\/+$/, '');
  return keys.map((key) => `${base}/${key.replace(/^\/+/, '')}`);
}

/** Task B: delete R2 JPEGs one hour after publish/failure (LIMIT 20, batched deletes). */
async function cleanupExpiredMedia(env: Env): Promise<void> {
  const expired = await env.DB.prepare(
    `SELECT id, r2_keys_json FROM scheduled_posts
     WHERE r2_cleaned = 0 AND cleanup_after IS NOT NULL AND cleanup_after <= ?
     LIMIT 20`,
  )
    .bind(nowSeconds())
    .all<{ id: string; r2_keys_json: string }>();

  for (const row of expired.results) {
    const keys = parseR2Keys(row.r2_keys_json);
    if (keys.length > 0) {
      await env.MEDIA_BUCKET.delete(keys);
    }
    await env.DB.prepare(
      'UPDATE scheduled_posts SET r2_cleaned = 1 WHERE id = ? AND r2_cleaned = 0',
    )
      .bind(row.id)
      .run();
  }
}

export async function handleScheduled(
  _event: ScheduledEvent,
  env: Env,
  _ctx: ExecutionContext,
): Promise<void> {
  // Workers Free caps at 50 subrequests/run; a carousel publish uses ~30.
  // Publish at most ONE due post per tick.
  let postWasDue = false;
  let claimed = false;

  try {
    const due = await env.DB.prepare(
      `SELECT id FROM scheduled_posts
       WHERE status = 'pending' AND scheduled_at <= ?
       ORDER BY scheduled_at ASC LIMIT 1`,
    )
      .bind(nowSeconds())
      .first<{ id: string }>();

    if (due) {
      postWasDue = true;

      // Atomically claim the post so overlapping Cron invocations can't double-publish.
      const claim = await env.DB.prepare(
        "UPDATE scheduled_posts SET status = 'publishing' WHERE id = ? AND status = 'pending'",
      )
        .bind(due.id)
        .run();

      if (claim.meta.changes === 1) {
        claimed = true;

        const post = await env.DB.prepare(
          'SELECT * FROM scheduled_posts WHERE id = ?',
        )
          .bind(due.id)
          .first<ScheduledPostRow>();

        try {
          if (!post) {
            throw new Error('Scheduled post not found');
          }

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
            .bind(mediaId, nowSeconds() + 3600, due.id)
            .run();
        } catch (error) {
          await env.DB.prepare(
            `UPDATE scheduled_posts
             SET status = 'failed', error_message = ?, cleanup_after = ?
             WHERE id = ?`,
          )
            .bind(errorMessage(error), nowSeconds() + 3600, due.id)
            .run();
        }
      }
    }
  } catch (error) {
    logTaskError('publish', error);
  }

  // If 1 post was claimed/published in this tick, RETURN EARLY immediately
  // (do not run cleanup or token refresh in the same tick).
  if (claimed) {
    return;
  }

  // Only if NO post was due: run R2 cleanup.
  if (!postWasDue) {
    try {
      await cleanupExpiredMedia(env);
    } catch (error) {
      logTaskError('cleanup', error);
    }
  }

  // Run during 03:00–03:14 UTC when no post was published in this tick so Cron
  // jitter or a busy 03:00 publish doesn't skip daily 60-day token refreshes.
  const now = new Date();
  if (now.getUTCHours() === 3 && now.getUTCMinutes() < 15) {
    try {
      await refreshExpiringInstagramTokens(env.DB);
    } catch (error) {
      logTaskError('token-refresh', error);
    }
  }
}

export default {
  fetch: app.fetch,
  scheduled: handleScheduled,
};
