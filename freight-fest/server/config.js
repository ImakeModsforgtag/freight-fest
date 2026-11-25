// All runtime configuration comes from environment variables (Render dashboard / render.yaml).
const env = process.env;

export const config = {
  port: parseInt(env.PORT || '3000', 10),
  host: '0.0.0.0',
  isProd: env.NODE_ENV === 'production',
  databaseUrl: env.DATABASE_URL || '',
  databaseSsl: env.DATABASE_SSL || 'auto', // auto | true | false
  sessionSecret: env.SESSION_SECRET || '',
  timezone: env.GAME_TIMEZONE || 'America/Los_Angeles',
  bunkerCode: env.BUNKER_CODE || '041379',
  bunkerVaultCode: env.BUNKER_VAULT_CODE || '2187',
  eventMinSeconds: parseInt(env.EVENT_MIN_SECONDS || '150', 10),
  eventMaxSeconds: parseInt(env.EVENT_MAX_SECONDS || '330', 10),
  maxRooms: parseInt(env.MAX_ROOMS || '60', 10),
  startingCoins: parseInt(env.STARTING_COINS || '250', 10),
};

export function validateConfig() {
  const problems = [];
  if (!config.databaseUrl) problems.push('DATABASE_URL is not set. Link a Render PostgreSQL database to this service.');
  if (config.isProd && config.sessionSecret.length < 16) {
    problems.push('SESSION_SECRET must be set (at least 16 characters) in production.');
  }
  if (!/^\d{6}$/.test(config.bunkerCode)) problems.push('BUNKER_CODE must be exactly 6 digits.');
  if (!/^\d{4}$/.test(config.bunkerVaultCode)) problems.push('BUNKER_VAULT_CODE must be exactly 4 digits.');
  return problems;
}
