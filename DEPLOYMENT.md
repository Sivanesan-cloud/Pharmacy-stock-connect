# PharmaStock Connect deployment

## Frontend

Build the Vite app from `client/` with `npm ci` and `npm run build`. Deploy `client/dist/` to Vercel or Netlify and configure the platform to serve `index.html` for client-side routes. Set `VITE_API_BASE_URL` to the public API URL ending in `/api/v1`.

## Backend

Deploy `server/` to Render, Railway, or a managed VPS. Use `npm ci` to install and `npm start` to run. Keep one always-on instance for scheduled jobs and stable Socket.IO connections unless you configure a separate scheduler and understand multi-instance behavior. Set the health check path to `/api/v1/health`.

## MongoDB Atlas, network access, and backups

- Use an Atlas replica set because sales, stock receipts, and verification approvals use transactions.
- Allow only the backend's known outbound IP addresses in Atlas Network Access. Avoid `0.0.0.0/0` for production.
- Use a dedicated least-privilege database user and keep credentials in the hosting provider's secret store.
- Enable Atlas automated backups or snapshots and document the retention period with the operator.
- Before release, confirm that a recent snapshot exists and that the restore procedure below has been rehearsed.

## Environment variables

Server variables (use placeholders in deployment configuration and never commit actual values):

```text
PORT=5000
NODE_ENV=production
MONGODB_URI=mongodb+srv://<db-user>:<db-password>@<cluster>/<database>?retryWrites=true&w=majority
JWT_SECRET=<at-least-32-random-characters>
JWT_EXPIRES_IN=7d
CLIENT_URL=https://<frontend-domain>
ENABLE_JOBS=true
ALLOW_MANUAL_JOBS=false
SEED_ADMIN_EMAIL=<initial-admin-email>
SEED_ADMIN_PASSWORD=<temporary-strong-password>
```

Client variable:

```text
VITE_API_BASE_URL=https://<api-domain>/api/v1
```

The production server checks `NODE_ENV`, `PORT`, MongoDB URI scheme, JWT secret length, and HTTPS origin. Run the super-admin seed command once, then remove the seed password from the runtime environment.

## Restore check

1. Restore the selected Atlas snapshot into a temporary cluster, never directly over production for a rehearsal.
2. Point a non-production server at the restored cluster using a temporary database user and placeholder-free secret values in the provider's secret store.
3. Confirm `/api/v1/health` reports `db: "connected"` and inspect representative shops, inventory, sales, and purchase orders.
4. Run the server test suite and verify critical transaction flows against the restored environment if the rehearsal policy permits writes.
5. Record snapshot time, restore duration, validation result, and any data gap. Delete the temporary cluster when the check finishes.

## Jobs and Socket.IO on sleeping hosts

The expiry job runs daily at 08:00 Asia/Kolkata and verification-due checks run every 15 minutes. MongoDB job locks prevent duplicate ticks across instances, but a sleeping service cannot run cron tasks while asleep. Socket.IO connections also disconnect while the service sleeps and reconnect when it wakes. Use an always-on instance, or disable built-in jobs and configure an external scheduler to call the protected manual-job endpoint with `ALLOW_MANUAL_JOBS=true`. Missed scheduled work is caught up on a later run according to each job's query behavior.

## Release checks and rollback

1. Run `npm test` in `server/`, `npm run build` in `client/`, and `npm audit` in both folders.
2. Verify frontend CORS origin and API URL, run the health check, then smoke-test login, sales, receipt confirmation, reports, and socket reconnect behavior.
3. Keep the prior frontend artifact and backend release available. Roll back by restoring both previous releases and checking health.
4. For a release with data changes, restore from the pre-release Atlas snapshot only after evaluating writes made since deployment and coordinating a maintenance window.
