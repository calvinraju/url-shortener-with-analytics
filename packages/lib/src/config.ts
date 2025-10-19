/**
 * Runtime configuration loader
 */

export interface AppConfig {
  tableName: string;
  clicksTableName: string;
  shortDomain: string;
  allowedOrigins: string[];
  environment: string;
}

let cachedConfig: AppConfig | null = null;

/**
 * Load configuration from environment variables
 */
export function loadConfig(): AppConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  const config: AppConfig = {
    tableName: process.env.TABLE_NAME || 'Links',
    clicksTableName: process.env.CLICKS_TABLE_NAME || 'Clicks',
    shortDomain: process.env.SHORT_DOMAIN || 'short.example.com',
    allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['*'],
    environment: process.env.ENVIRONMENT || 'dev',
  };

  cachedConfig = config;
  return config;
}

/**
 * Get CORS headers based on origin
 */
export function getCorsHeaders(origin?: string, allowedOrigins: string[] = ['*']): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Api-Key,Authorization',
  };

  if (allowedOrigins.includes('*')) {
    headers['Access-Control-Allow-Origin'] = '*';
  } else if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }

  return headers;
}



