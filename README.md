# PharmaStock Connect

Phase 1–2 foundation for a multi-store pharmacy system: React/Vite frontend and Express/MongoDB API with JWT authentication and role authorization.

## Setup

1. Copy `server/.env.example` to `server/.env` and provide values (including a strong `JWT_SECRET`).
2. Copy `client/.env.example` to `client/.env` if the API URL differs.
3. In separate terminals run `npm install` then `npm run dev` in `server/` and `client/`.
4. Run `npm run seed:admin` in `server/`, then sign in at the client URL.

## Scripts

- Server: `npm run dev`, `npm start`, `npm test`, `npm run seed:admin`, `npm run seed:demo`
- Client: `npm run dev`, `npm run build`

## Environment

Server requires `PORT`, `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD`. Client uses `VITE_API_BASE_URL`.

## Folders

`client/src` contains UI, auth context, routes and API service. `server/src` separates configuration, models, thin controllers, services, middleware, validators and utilities. Future domain folders exist as placeholders only.

## Conventions

- API responses use `{ success, data?, message?, errors? }`.
- Future money fields are integer paise; no money fields exist yet.
- The external supplier entity is always named **distributor**; there is no separate supplier concept.
- Frontend guards improve UX only; backend authorization is authoritative.

## Roadmap

Phase 1: project foundation and database connection. Phase 2: users and authentication (implemented). Phase 3: shop and workforce management (implemented). Later phases will add inventory, sales, purchasing, verification, distributor workflows and notifications.

## Phase 3: shops and assignments

All endpoints below are protected and begin with `/api/v1`.

| Endpoint | Access |
| --- | --- |
| `POST /shops`, `PATCH /shops/:id/status` | Super admin |
| `GET /shops`, `GET /shops/:id` | Scoped by role |
| `PATCH /shops/:id` | Super admin; owning owner (limited fields) |
| `POST/GET/PATCH /shops/:id/employees` | Super admin or owning owner |
| `POST/GET/DELETE /shops/:id/agents` | Super admin or owning owner |
| `GET /users?role=owner\|agent` | Super admin |

Access is centralized for future shop-scoped features. A super admin sees all shops; owners see shops where `Shop.ownerId` matches; employees see only `User.shopIds`; agents see only shops containing their id in `Shop.assignedAgents`; distributors cannot access shops. Inactive shops are readable only by their owner and super admins.

Single sources of truth: `Shop.ownerId` defines ownership, `User.shopIds` defines employee assignment (one shop currently, represented as an array), and `Shop.assignedAgents` defines agent assignment. Shops and users are soft-deactivated with `isActive`, never deleted. Run `SEED_DEMO_PASSWORD=... npm run seed:demo` in development to add idempotent demo users and a shop; it refuses production.

## Phase 5: POS billing and invoices

Sales live under `/api/v1/sales`. Employees may sell only from their assigned active shop; owners and super admins may sell and review shop-wide sales. Each `POST /sales` requires an `Idempotency-Key`, is committed together with stock deductions, `SALE` ledger rows, and the financial-year invoice counter, and is immutable after creation.

The API accepts only medicine IDs, quantities, optional batch IDs, and customer/prescription data. It determines eligible FEFO batches, prices, GST, and totals itself. Batch selling prices are GST-inclusive: each line derives taxable value as `round(total × 100 / (100 + GST%))`; GST is the remaining paise, split into CGST using floor division and SGST as the remainder. Thus every line and invoice total adds up exactly in integer paise.

| Endpoint | Access |
| --- | --- |
| `POST /sales` | Assigned employee, owner, super admin |
| `GET /sales/:shopId/sellable` | Assigned employee, owner, super admin |
| `GET /sales/:shopId`, `GET /sales/invoice/:id` | Employee own sales; owner/super admin all shop sales |
| `GET /sales/:shopId/daily`, `GET /sales/:shopId/monthly` | Owner, super admin |

## Phase 6: physical stock verification

`/api/v1/verifications` supports auditable physical counts. Employees create a blind draft (system quantities are hidden), save counts, and submit it; submission calculates `variance = countedQuantity - systemQuantityAtSubmit` and changes neither stock nor the ledger. Every non-zero variance needs a reason.

| Endpoint | Access |
| --- | --- |
| `POST /verifications`, `PUT /verifications/:id/counts`, `POST /verifications/:id/submit`, `POST /verifications/:id/cancel` | Starter employee; owner/super admin where applicable |
| `GET /verifications/shop/:shopId`, `GET /verifications/:id`, `GET /verifications/shop/:shopId/status` | Scoped employee/owner/super admin |
| `POST /verifications/:id/approve`, `POST /verifications/:id/reject` | Owner or super admin |

Approval applies the stored variance as a conditional delta to the *current* batch quantity; it never resets a batch to the counted number. This keeps sales made between counting and approval from being recorded as shortages. Each changed batch gets one `ADJUSTMENT` ledger row with the verification as `referenceId`; approval is transactional and refuses the whole decision if any negative adjustment would make stock negative. The owner review shows variance value impact using purchase price in integer paise.

The due time is computed from the shop verification interval and is displayed only.

## Phase 7: alerts, notifications, Socket.IO, and scheduled jobs

Phase 7 adds persistent alerts in MongoDB, real-time delivery over Socket.IO, and scheduled checks via `node-cron` (timezone `Asia/Kolkata`).

### Notification endpoints

All endpoints are under `/api/v1` and require authentication. Users can only read or update their own notifications (`404` for unknown or other users' notifications).

| Endpoint | Access |
| --- | --- |
| `GET /notifications?unreadOnly=true&type=&page=&limit=` | Any authenticated user (own only) |
| `GET /notifications/unread-count` | Any authenticated user (own only) |
| `PATCH /notifications/:id/read` | Any authenticated user (own only) |
| `PATCH /notifications/read-all` (optional `{ shopId }`) | Any authenticated user (own only) |
| `POST /api/v1/admin/jobs/:name/run` (`expiry` \| `verification-due`) | `super_admin` (disabled in production unless `ALLOW_MANUAL_JOBS=true`) |

### Notification types & recipients

| Type | Recipients | Trigger |
| --- | --- | --- |
| `LOW_STOCK` | Shop owner + active employees | Total non-expired stock drops to `<= minimumStock` (atomic state flip) |
| `LOW_STOCK_RESOLVED` | Shop owner + active employees | Total non-expired stock rises above `minimumStock` |
| `EXPIRY_SOON` / `EXPIRED` | Shop owner + active employees | Daily cron (`08:00` IST) when batches enter a more severe window (`d90`, `d60`, `d30`, `expired`), grouped per shop per window |
| `VERIFICATION_DUE` | Shop owner + active employees | Every 15 min cron during `shop.settings.operatingHours` when `isDue` and no draft exists |
| `VERIFICATION_PENDING_APPROVAL` | Shop owner only | Employee submits a verification |
| `VERIFICATION_APPROVED` / `VERIFICATION_REJECTED` | Verification starter | Owner approves or rejects a verification |

### State-change & reliability rules

- **Database first**: notifications are saved to MongoDB before socket emission; offline users see them on next login.
- **State-change only**: `ShopMedicineSettings.lowStockAlertActive` and `ExpiryAlertState.lastWindowAlerted` ensure alerts fire only on state transitions.
- **Failure isolation**: alert failures never fail or roll back sales, inventory adjustments, or verification approvals.

### Socket.IO auth & rooms

- Clients authenticate via `auth: { token }` in the Socket.IO handshake (never in URLs).
- On connect, sockets join `user:<userId>` and `shop:<shopId>` for accessible shops (`canAccessShop`). Client-sent `join` requests are validated with `canAccessShop`. Connections are capped at 5 per user, and deactivated employees are immediately disconnected.

### Scheduled jobs & deployment note

- Jobs (`expiry` daily at `08:00` IST, `verification-due` every 15 minutes) use `JobLock` in MongoDB so multi-instance deployments run each tick once.
- Set `ENABLE_JOBS=false` to disable cron jobs (jobs are always disabled when `NODE_ENV=test`).
- **Deployment note**: Free hosting tiers (such as Render free) put idle servers to sleep, so `node-cron` jobs and Socket.IO connections will not run while asleep. Use an always-on host, an external scheduler calling `POST /api/v1/admin/jobs/:name/run` (with `ALLOW_MANUAL_JOBS=true`), or accept that alerts for that period are generated on the next wake-up. SMS/email/push delivery is deferred to a later phase.

## Phase 8: purchase requests and agent quotations

Phase 8 adds owner/super-admin purchase requests (`PR-<FY>-000001`) and agent quotations. Phase 8 never modifies inventory or `StockTransaction` ledger rows.

| Endpoint | Access |
| --- | --- |
| `POST /purchase-requests`, `GET /purchase-requests/shop/:shopId`, `PATCH /purchase-requests/:id` | Owner, super admin |
| `POST /purchase-requests/:id/approve`, `POST /purchase-requests/:id/cancel` | Owner, super admin |
| `GET /purchase-requests/:id/quotations`, `POST /quotations/:id/accept`, `POST /quotations/:id/reject` | Owner, super admin |
| `GET /agent/purchase-requests`, `POST /purchase-requests/:id/quotations`, `GET /agent/quotations` | Assigned active agent (linked to active distributor) |
| `GET /purchase-requests/:id` | Owner, super admin, or selected active agent (stock fields stripped for agents) |
| `PATCH /users/:id/distributor` | Super admin |

Quotations store integer paise and compute GST (`Medicine.gstRatePercent`) and totals server-side. Revisions supersede earlier `submitted` quotes from the same agent; expired quotations (`validUntil` end-of-day in `Asia/Kolkata`) cannot be accepted.

## Phase 9: distributor orders, dispatch, and delivery receipt

Phase 9 turns accepted quotations into `PurchaseOrder` records (`PO-<FY>-000001`), tracks distributor `Shipment` dispatches, and records `GoodsReceipt` deliveries. Stock and `PURCHASE` ledger rows update **only** when the owner or super admin confirms a receipt in a single MongoDB transaction.

| Endpoint | Access |
| --- | --- |
| `GET /orders/shop/:shopId`, `GET /orders/:id/receipts`, `POST /shipments/:id/receipts` | Owner, super admin, employee |
| `GET /distributor/orders`, `POST /orders/:id/shipments` | Distributor (own orders only) |
| `GET /orders/:id` | Scoped owner, super admin, employee, or owning distributor |
| `POST /receipts/:id/confirm`, `POST /receipts/:id/reject`, `POST /orders/:id/cancel`, `POST /orders/:id/close` | Owner, super admin |

Run `node scripts/backfillOrders.js` in `server/` to idempotently create orders for any quotations accepted prior to Phase 9.

## Phase 10: reports, audit logs, and deployment

Phase 10 adds append-only `AuditLog` tracking, seven aggregation reports with formula-safe CSV export, and production deployment preparation. Reports include sales period/employee/payment summaries, stored-value GST, top and slow medicines, active/expired valuation, write-offs, verification discrepancies, distributor performance, and paginated purchase history. The report page supports CSV download and print-friendly output.

| Endpoint | Access |
| --- | --- |
| `GET /audit-logs` (`?shopId=&action=&entityType=&from=&to=&page=&limit=`) | Owner (own shops), super admin (all) |
| `GET /reports/sales`, `/gst`, `/medicine-movement`, `/stock-valuation`, `/write-offs`, `/verification-discrepancies`, `/purchasing` (`?format=json\|csv`; paginated reports accept `page` and `limit`) | Owner (own shops), super admin (all) |
| `GET /health` | Public (returns `200` when DB connected, `503` when degraded) |

Orders retain the quotation's expected delivery date for on-time performance reporting. Older orders without that value are excluded from on-time counts. See [DEPLOYMENT.md](DEPLOYMENT.md) for Vercel/Netlify frontend setup, Render/Railway/VPS backend setup, Atlas access and backup restore checks, environment variables, sleeping-host behavior, and rollback. The Flutter mobile app and PDF export remain deferred.

## Phase 4: catalogue and stock

`/api/v1/medicines` provides the global medicine catalogue (owners and super admins write; employees and agents can read). Shop-scoped inventory is under `/api/v1/inventory`: batches, low-stock, expiring, ledger and settings all require shop access. Money is always integer paise at the API boundary. Stock is held only in batches; minimum/target thresholds are per shop and medicine, aggregating non-expired batches. Every quantity change appends a signed ledger row (`+` adds stock, `-` removes it); the ledger is read-only. Employees may read inventory only—stock corrections are owner adjustments now and Phase 6 verification later.
