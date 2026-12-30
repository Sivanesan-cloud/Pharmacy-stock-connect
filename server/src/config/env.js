import dotenv from 'dotenv';

dotenv.config();
const required = ['PORT', 'NODE_ENV', 'MONGODB_URI', 'JWT_SECRET', 'JWT_EXPIRES_IN', 'CLIENT_URL'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);

const nodeEnv = process.env.NODE_ENV;
if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error('NODE_ENV must be development, test, or production');
const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535');
if (!/^mongodb(?:\+srv)?:\/\//i.test(process.env.MONGODB_URI)) throw new Error('MONGODB_URI must use mongodb:// or mongodb+srv://');
if (nodeEnv === 'production' && process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters in production');
let clientUrl;
try { clientUrl = new URL(process.env.CLIENT_URL); } catch { throw new Error('CLIENT_URL must be a valid origin URL'); }
if (!['http:', 'https:'].includes(clientUrl.protocol) || clientUrl.pathname !== '/' || clientUrl.search || clientUrl.hash) {
  throw new Error('CLIENT_URL must be an origin URL without a path, query, or fragment');
}
if (nodeEnv === 'production' && clientUrl.protocol !== 'https:') throw new Error('CLIENT_URL must use HTTPS in production');

export const env = Object.freeze({
  ...Object.fromEntries([...required.filter((key) => key !== 'PORT'), 'SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD'].map((key) => [key, process.env[key]])),
  PORT: port,
  ENABLE_JOBS: process.env.ENABLE_JOBS !== 'false',
  ALLOW_MANUAL_JOBS: process.env.ALLOW_MANUAL_JOBS === 'true',
});
