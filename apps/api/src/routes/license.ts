import { Hono } from 'hono';
import {
  hmacSha256Hex,
  licenseKeyFrom,
  nowSeconds,
  timingSafeEqual,
  type Env,
} from '../types';

const licenseRoutes = new Hono<{ Bindings: Env }>();

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function getPath(root: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    const record = asRecord(current);
    return record ? record[key] : undefined;
  }, root);
}

function firstString(root: unknown, paths: string[]): string {
  for (const path of paths) {
    const value = getPath(root, path);
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

interface LicenseDetails {
  licenseKey: string;
  email: string;
  status: 'active' | 'revoked';
  plan: string;
}

/** Accepts Lemon Squeezy license webhooks and Dodo license key payloads. */
function extractLicenseDetails(payload: unknown): LicenseDetails | null {
  const licenseKey = firstString(payload, [
    'license_key',
    'licenseKey',
    'key',
    'data.attributes.license_key',
    'data.attributes.licenseKey',
    'data.attributes.key',
    'data.license_key',
  ]);
  if (!licenseKey) {
    return null;
  }

  const email = firstString(payload, [
    'email',
    'user_email',
    'customer.email',
    'data.attributes.user_email',
    'data.attributes.email',
    'data.attributes.customer_email',
    'meta.custom_data.email',
  ]);

  const rawStatus = firstString(payload, [
    'status',
    'data.attributes.status',
    'data.attributes.license_status',
  ]).toLowerCase();
  const status: 'active' | 'revoked' = ['active', 'valid', 'paid', 'succeeded']
    .includes(rawStatus)
    ? 'active'
    : 'revoked';

  const plan =
    firstString(payload, [
      'plan',
      'data.attributes.plan',
      'data.attributes.product_name',
      'product.name',
    ]) || 'lifetime';

  return { licenseKey, email: email || 'unknown@slidedock.local', status, plan };
}

licenseRoutes.post('/api/license/verify', async (c) => {
  const body = await c.req
    .json<{ licenseKey?: unknown }>()
    .catch(() => null as { licenseKey?: unknown } | null);
  const licenseKey = licenseKeyFrom(body?.licenseKey);

  if (!licenseKey) {
    return c.json({ valid: false });
  }

  const row = await c.env.DB.prepare(
    'SELECT email, plan FROM licenses WHERE license_key = ? AND status = ?',
  )
    .bind(licenseKey, 'active')
    .first<{ email: string; plan: string }>();

  if (!row) {
    return c.json({ valid: false });
  }

  return c.json({ valid: true, email: row.email, plan: row.plan });
});

licenseRoutes.post('/api/webhooks/payment', async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header('X-Signature') ?? '';
  const expected = await hmacSha256Hex(c.env.WEBHOOK_SECRET, rawBody);

  if (!signature || !timingSafeEqual(signature.toLowerCase(), expected)) {
    return c.json({ error: 'Invalid webhook signature' }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ error: 'Invalid JSON payload' }, 400);
  }

  const details = extractLicenseDetails(payload);
  if (details) {
    await c.env.DB.prepare(
      `INSERT INTO licenses (license_key, email, status, plan, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(license_key) DO UPDATE SET
         email = excluded.email,
         status = excluded.status,
         plan = excluded.plan`,
    )
      .bind(
        details.licenseKey,
        details.email,
        details.status,
        details.plan,
        nowSeconds(),
      )
      .run();
  }

  return c.json({ received: true });
});

export default licenseRoutes;
