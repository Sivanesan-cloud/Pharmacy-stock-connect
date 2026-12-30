import dotenv from 'dotenv';

dotenv.config();
const required = ['PORT', 'NODE_ENV', 'MONGODB_URI', 'JWT_SECRET', 'JWT_EXPIRES_IN', 'CLIENT_URL'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);

export const env = Object.freeze({
  ...Object.fromEntries([...required, 'SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD'].map((key) => [key, process.env[key]])),
  ENABLE_JOBS: process.env.ENABLE_JOBS !== 'false',
  ALLOW_MANUAL_JOBS: process.env.ALLOW_MANUAL_JOBS === 'true',
});
