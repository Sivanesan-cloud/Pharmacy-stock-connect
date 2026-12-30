# Deployment Guide — PharmaStock Connect

## 1. MongoDB Atlas Setup
- Create a **replica set** cluster (M0/M10+; transactions require a replica set).
- **Network Access**: Restrict IP access to your API server's static outbound IPs (avoid `0.0.0.0/0` in production).
- **Backups**: Enable continuous cloud backups / scheduled snapshots in Atlas before going live.

## 2. Environment Variables
- **Server** (`server/.env.production.example`):
  - `NODE_ENV=production`
  - `MONGODB_URI`: Atlas SRV connection string.
  - `JWT_SECRET`: High-entropy random secret (at least 32–64 chars).
  - `JWT_EXPIRES_IN`: e.g. `7d`.
  - `CLIENT_URL`: Exact HTTPS origin of the frontend (used for CORS and Socket.IO).
  - `ENABLE_JOBS=true` (set `false` on secondary instances if scaling horizontally, or rely on `JobLock` + single always-on instance).
  - `ALLOW_MANUAL_JOBS=false` (set `true` only if an external scheduler triggers `/api/v1/admin/jobs/:name/run`).
- **Client** (`client/.env.production.example`):
  - `VITE_API_BASE_URL`: Public HTTPS API URL ending in `/api/v1`.

## 3. HTTPS, CORS & Reverse Proxy
- Terminate TLS (HTTPS) at the load balancer / platform (Render, Railway, Nginx, Cloudflare).
- The Express app sets `trust proxy = 1` in production so `req.ip` and `express-rate-limit` read `X-Forwarded-For` accurately.
- Ensure `CLIENT_URL` matches the exact browser origin (scheme + host, no trailing slash).

## 4. Always-On Server for Cron Jobs & Socket.IO
- Run **one always-on Node.js instance** for `node-cron` (`Asia/Kolkata`) and persistent Socket.IO connections.
- Free tiers that sleep on inactivity will miss scheduled ticks and drop live sockets while asleep.
- Health check endpoint: `GET /api/v1/health` returns `200` (`db: "connected"`) or `503` (`db: "disconnected"`).

## 5. Client SPA Hosting
- Build with `npm run build` in `client/` and serve `dist/`.
- SPA route rewrites are included in `client/public/_redirects` (Netlify/Render) and `client/vercel.json` (Vercel).

## 6. Seeding the First Super Admin
1. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in production environment variables.
2. Run once: `npm run seed:admin` inside `server/`.
3. Remove `SEED_ADMIN_PASSWORD` from runtime env after seeding if desired.

## 7. Rollback Procedure
1. Keep the previous release artifact/container image tagged.
2. Restore the previous server/client deployment and point traffic back.
3. If a schema/index change occurred, restore from the pre-deploy MongoDB Atlas snapshot.
