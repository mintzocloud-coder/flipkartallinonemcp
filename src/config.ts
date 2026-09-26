/**
 * Runtime configuration. Credentials come ONLY from environment variables —
 * never hard-code them. See README for how to obtain them from the
 * Flipkart Seller Dashboard (Manage Profile > Developer Access).
 */

export interface FlipkartConfig {
  appId: string;
  appSecret: string;
  /** Defaults to https://api.flipkart.net */
  baseUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): FlipkartConfig {
  const appId = (env.FLIPKART_APP_ID ?? '').trim();
  const appSecret = (env.FLIPKART_APP_SECRET ?? '').trim();
  if (!appId || !appSecret) {
    throw new Error(
      'FLIPKART_APP_ID and FLIPKART_APP_SECRET must be set. ' +
        'Create a Self Access Application at Seller Dashboard > Manage Profile > Developer Access.'
    );
  }
  const baseUrl = (env.FLIPKART_BASE_URL ?? 'https://api.flipkart.net').trim().replace(/\/+$/, '');
  return { appId, appSecret, baseUrl };
}
