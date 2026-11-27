import { nowSeconds } from '../types';

const GRAPH_BASE_URL = 'https://graph.instagram.com/v22.0';
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 15;
const SIXTY_DAYS_SECONDS = 60 * 86400;

interface GraphError {
  error?: { message?: string; type?: string };
}

interface ContainerResponse {
  id: string;
}

interface StatusResponse {
  status_code?: string;
}

interface RefreshResponse {
  access_token: string;
  expires_in?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function graphGet<T>(url: string): Promise<T & GraphError> {
  const response = await fetch(url);
  const json = (await response.json().catch(() => ({}))) as T & GraphError;
  if (!response.ok) {
    throw new Error(
      json.error?.message ?? `Instagram request failed (${response.status})`,
    );
  }
  return json;
}

async function graphPost<T>(
  path: string,
  fields: FormData,
  accessToken: string,
): Promise<T & GraphError> {
  fields.set('access_token', accessToken);
  const response = await fetch(`${GRAPH_BASE_URL}${path}`, {
    method: 'POST',
    body: fields,
  });
  const json = (await response.json().catch(() => ({}))) as T & GraphError;
  if (!response.ok) {
    throw new Error(
      json.error?.message ?? `Instagram request failed (${response.status})`,
    );
  }
  return json;
}

/** Polls a media container until Instagram finishes preparing it. */
export async function waitForContainerFinished(
  containerId: string,
  accessToken: string,
): Promise<void> {
  const url =
    `${GRAPH_BASE_URL}/${encodeURIComponent(containerId)}` +
    `?fields=status_code&access_token=${encodeURIComponent(accessToken)}`;

  for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
    const status = await graphGet<StatusResponse>(url);
    if (status.status_code === 'FINISHED') {
      return;
    }
    if (
      status.status_code === 'ERROR' ||
      status.status_code === 'EXPIRED'
    ) {
      throw new Error(
        `Instagram container ${containerId} ${status.status_code?.toLowerCase()}`,
      );
    }
    if (attempt < MAX_POLL_ATTEMPTS - 1) {
      await sleep(POLL_INTERVAL_MS);
    }
  }

  throw new Error(
    `Timed out after ${MAX_POLL_ATTEMPTS} polls waiting for Instagram container ${containerId}`,
  );
}

async function publishContainer(
  igUserId: string,
  accessToken: string,
  creationId: string,
): Promise<string> {
  const fields = new FormData();
  fields.set('creation_id', creationId);
  const result = await graphPost<ContainerResponse>(
    `/${encodeURIComponent(igUserId)}/media_publish`,
    fields,
    accessToken,
  );
  if (!result.id) {
    throw new Error('Instagram publish response did not include a media id');
  }
  return result.id;
}

/**
 * Publishes 1–10 public JPEG URLs as a single image or a carousel. Instagram
 * requires container creation + status polling before media_publish.
 */
export async function publishInstagramCarousel(
  igUserId: string,
  accessToken: string,
  imageUrls: string[],
  caption: string,
): Promise<string> {
  if (imageUrls.length < 1 || imageUrls.length > 10) {
    throw new Error('Instagram supports between 1 and 10 images per post');
  }

  if (imageUrls.length === 1) {
    const fields = new FormData();
    fields.set('image_url', imageUrls[0] ?? '');
    fields.set('caption', caption);
    const container = await graphPost<ContainerResponse>(
      `/${encodeURIComponent(igUserId)}/media`,
      fields,
      accessToken,
    );
    await waitForContainerFinished(container.id, accessToken);
    return publishContainer(igUserId, accessToken, container.id);
  }

  const childIds: string[] = [];
  for (const imageUrl of imageUrls) {
    const fields = new FormData();
    fields.set('image_url', imageUrl);
    fields.set('is_carousel_item', 'true');
    const child = await graphPost<ContainerResponse>(
      `/${encodeURIComponent(igUserId)}/media`,
      fields,
      accessToken,
    );
    childIds.push(child.id);
  }

  for (const childId of childIds) {
    await waitForContainerFinished(childId, accessToken);
  }

  const parentFields = new FormData();
  parentFields.set('media_type', 'CAROUSEL');
  parentFields.set('children', childIds.join(','));
  parentFields.set('caption', caption);
  const parent = await graphPost<ContainerResponse>(
    `/${encodeURIComponent(igUserId)}/media`,
    parentFields,
    accessToken,
  );
  await waitForContainerFinished(parent.id, accessToken);

  return publishContainer(igUserId, accessToken, parent.id);
}

/** Refreshes Instagram Login tokens expiring within the next 7 days. */
export async function refreshExpiringInstagramTokens(
  db: D1Database,
): Promise<number> {
  const threshold = nowSeconds() + 7 * 86400;
  const rows = await db
    .prepare(
      `SELECT id, access_token FROM social_accounts
       WHERE platform = 'instagram' AND token_expires_at <= ?`,
    )
    .bind(threshold)
    .all<{ id: string; access_token: string }>();

  let refreshed = 0;
  for (const row of rows.results) {
    try {
      const url =
        'https://graph.instagram.com/refresh_access_token' +
        `?grant_type=ig_refresh_token&access_token=${encodeURIComponent(row.access_token)}`;
      const result = await graphGet<RefreshResponse>(url);
      const expiresAt =
        nowSeconds() + (result.expires_in ?? SIXTY_DAYS_SECONDS);
      await db
        .prepare(
          'UPDATE social_accounts SET access_token = ?, token_expires_at = ? WHERE id = ?',
        )
        .bind(result.access_token, expiresAt, row.id)
        .run();
      refreshed += 1;
    } catch (error) {
      console.error(
        `Failed to refresh Instagram token for ${row.id}:`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }
  return refreshed;
}
