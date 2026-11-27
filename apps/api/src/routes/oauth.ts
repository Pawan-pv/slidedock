import { Hono } from 'hono';
import {
  fromBase64Url,
  hasActiveLicense,
  hmacSha256Hex,
  nowSeconds,
  timingSafeEqual,
  toBase64Url,
  type Env,
} from '../types';

const oauthRoutes = new Hono<{ Bindings: Env }>();

const STATE_MAX_AGE_MS = 15 * 60 * 1000;
const OAUTH_SCOPE =
  'instagram_business_basic,instagram_business_content_publish';

interface ShortTokenResponse {
  access_token?: string;
  user_id?: string;
  error_message?: string;
}

interface LongTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: { message?: string };
}

interface MeResponse {
  id?: string;
  username?: string;
  error?: { message?: string };
}

function confirmationPage(username: string, success: boolean): string {
  const heading = success ? 'Instagram connected' : 'Connection failed';
  const message = success
    ? `<strong>${escapeHtml(username)}</strong> is ready to publish. This window will close automatically.`
    : 'Please return to SlideDock and try connecting again.';
  const accent = success ? '#22C55E' : '#FF5A36';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SlideDock — ${heading}</title>
  <style>
    html, body { height: 100%; margin: 0; }
    body { background: #0B0B0D; color: #F4F4F6; font-family: Inter, system-ui, sans-serif;
      display: flex; align-items: center; justify-content: center; text-align: center; }
    main { background: #141418; border: 1px solid #27272F; border-radius: 12px;
      padding: 40px 48px; max-width: 420px; box-shadow: 0 24px 60px rgba(0,0,0,0.55); }
    h1 { font-size: 22px; margin: 0 0 12px; }
    h1::before { content: ''; display: block; width: 40px; height: 4px; border-radius: 2px;
      background: ${accent}; margin: 0 auto 20px; }
    p { color: #9A9AA6; font-size: 14px; line-height: 1.6; margin: 0; }
    strong { color: #F4F4F6; }
  </style>
</head>
<body>
  <main><h1>${heading}</h1><p>${message}</p></main>
  <script>setTimeout(function () { window.close(); }, 2000);</script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

oauthRoutes.get('/api/oauth/instagram/start', async (c) => {
  const licenseKey = c.req.query('licenseKey') ?? '';
  if (!(await hasActiveLicense(c.env.DB, licenseKey))) {
    return c.json({ error: 'Invalid or inactive license' }, 403);
  }

  const timestamp = Date.now().toString();
  const signature = await hmacSha256Hex(
    c.env.WEBHOOK_SECRET,
    `${licenseKey}.${timestamp}`,
  );
  const state = toBase64Url(`${licenseKey}.${timestamp}.${signature}`);

  const params = new URLSearchParams({
    client_id: c.env.META_APP_ID,
    redirect_uri: c.env.META_REDIRECT_URI,
    response_type: 'code',
    scope: OAUTH_SCOPE,
    state,
  });

  return c.redirect(
    `https://www.instagram.com/oauth/authorize?${params.toString()}`,
  );
});

oauthRoutes.get('/api/oauth/instagram/callback', async (c) => {
  const code = c.req.query('code') ?? '';
  const encodedState = c.req.query('state') ?? '';

  let licenseKey = '';
  let timestamp = '';
  let signature = '';

  try {
    const decoded = fromBase64Url(encodedState);
    const firstDot = decoded.indexOf('.');
    const secondDot = decoded.indexOf('.', firstDot + 1);
    if (firstDot > 0 && secondDot > firstDot) {
      licenseKey = decoded.slice(0, firstDot);
      timestamp = decoded.slice(firstDot + 1, secondDot);
      signature = decoded.slice(secondDot + 1);
    }
  } catch {
    // Invalid base64url state is handled by the shared failure below.
  }

  const expectedSignature = signature
    ? await hmacSha256Hex(
        c.env.WEBHOOK_SECRET,
        `${licenseKey}.${timestamp}`,
      )
    : '';
  const issuedAt = Number(timestamp);
  const age = Date.now() - issuedAt;
  const stateValid =
    Boolean(signature) &&
    Boolean(code) &&
    Number.isFinite(issuedAt) &&
    age >= -60_000 &&
    age <= STATE_MAX_AGE_MS &&
    timingSafeEqual(signature, expectedSignature) &&
    (await hasActiveLicense(c.env.DB, licenseKey));

  if (!stateValid) {
    return c.html(confirmationPage('', false), 400);
  }

  try {
    const tokenForm = new FormData();
    tokenForm.set('client_id', c.env.META_APP_ID);
    tokenForm.set('client_secret', c.env.META_APP_SECRET);
    tokenForm.set('grant_type', 'authorization_code');
    tokenForm.set('redirect_uri', c.env.META_REDIRECT_URI);
    tokenForm.set('code', code);

    const shortTokenResponse = await fetch(
      'https://api.instagram.com/oauth/access_token',
      { method: 'POST', body: tokenForm },
    );
    const shortToken = (await shortTokenResponse.json().catch(
      () => ({}),
    )) as ShortTokenResponse;
    if (!shortTokenResponse.ok || !shortToken.access_token || !shortToken.user_id) {
      throw new Error(
        shortToken.error_message ?? 'Instagram code exchange failed',
      );
    }

    const longTokenUrl =
      'https://graph.instagram.com/access_token' +
      `?grant_type=ig_exchange_token` +
      `&client_secret=${encodeURIComponent(c.env.META_APP_SECRET)}` +
      `&access_token=${encodeURIComponent(shortToken.access_token)}`;
    const longTokenResponse = await fetch(longTokenUrl);
    const longToken = (await longTokenResponse.json().catch(
      () => ({}),
    )) as LongTokenResponse;
    if (!longTokenResponse.ok || !longToken.access_token) {
      throw new Error(
        longToken.error?.message ?? 'Instagram long-lived token exchange failed',
      );
    }

    const meUrl =
      `${'https://graph.instagram.com/v22.0'}/me` +
      `?fields=id,username&access_token=${encodeURIComponent(longToken.access_token)}`;
    const meResponse = await fetch(meUrl);
    const me = (await meResponse.json().catch(() => ({}))) as MeResponse;
    if (!meResponse.ok || !me.id || !me.username) {
      throw new Error(me.error?.message ?? 'Could not read Instagram profile');
    }

    const expiresAt =
      nowSeconds() + (longToken.expires_in ?? 60 * 86400);
    const existing = await c.env.DB.prepare(
      `SELECT id FROM social_accounts
       WHERE license_key = ? AND platform = ? AND platform_user_id = ?`,
    )
      .bind(licenseKey, 'instagram', me.id)
      .first<{ id: string }>();

    if (existing) {
      await c.env.DB.prepare(
        `UPDATE social_accounts
         SET username = ?, access_token = ?, token_expires_at = ?
         WHERE id = ? AND license_key = ?`,
      )
        .bind(me.username, longToken.access_token, expiresAt, existing.id, licenseKey)
        .run();
    } else {
      await c.env.DB.prepare(
        `INSERT INTO social_accounts
         (id, license_key, platform, platform_user_id, username, access_token, token_expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          crypto.randomUUID(),
          licenseKey,
          'instagram',
          me.id,
          me.username,
          longToken.access_token,
          expiresAt,
          nowSeconds(),
        )
        .run();
    }

    return c.html(confirmationPage(me.username, true));
  } catch (error) {
    console.error(
      'Instagram OAuth callback failed:',
      error instanceof Error ? error.message : String(error),
    );
    return c.html(confirmationPage('', false), 502);
  }
});

oauthRoutes.get('/api/accounts', async (c) => {
  const licenseKey = c.req.header('X-License-Key') ?? '';
  if (!(await hasActiveLicense(c.env.DB, licenseKey))) {
    return c.json({ error: 'Invalid or inactive license' }, 403);
  }

  const rows = await c.env.DB.prepare(
    `SELECT id, platform, username, token_expires_at
     FROM social_accounts WHERE license_key = ? ORDER BY created_at DESC`,
  )
    .bind(licenseKey)
    .all<{
      id: string;
      platform: string;
      username: string;
      token_expires_at: number;
    }>();

  return c.json({ accounts: rows.results });
});

oauthRoutes.delete('/api/accounts/:id', async (c) => {
  const licenseKey = c.req.header('X-License-Key') ?? '';
  const accountId = c.req.param('id');

  if (!(await hasActiveLicense(c.env.DB, licenseKey))) {
    return c.json({ error: 'Invalid or inactive license' }, 403);
  }

  const account = await c.env.DB.prepare(
    'SELECT id FROM social_accounts WHERE id = ? AND license_key = ?',
  )
    .bind(accountId, licenseKey)
    .first<{ id: string }>();

  if (!account) {
    return c.json({ error: 'Account not found' }, 404);
  }

  await c.env.DB.prepare(
    'DELETE FROM social_accounts WHERE id = ? AND license_key = ?',
  )
    .bind(accountId, licenseKey)
    .run();

  return c.json({ deleted: true });
});

export default oauthRoutes;
