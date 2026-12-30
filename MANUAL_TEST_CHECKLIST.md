# Manual End-to-End Test Checklist

## 1. Super Admin
- [ ] Sign in with seeded admin credentials; verify `/admin/dashboard` loads and `Live` indicator appears.
- [ ] Create an Owner, Agent, and Distributor under `/admin/users`; link Agent to Distributor.
- [ ] Create a Shop under `/admin/shops` and assign it to the Owner.
- [ ] Add a Medicine under `/admin/medicines`.
- [ ] Open `/admin/reports` and `/admin/audit-logs`; verify data loads and CSV download works.

## 2. Owner
- [ ] Sign in; verify `/owner/shops`, `/owner/employees`, `/owner/agents`.
- [ ] Add an Employee and assign an Agent to the shop.
- [ ] Add a batch in `/owner/inventory` with `minimumStock` and `targetStock`.
- [ ] Create a Purchase Request from low stock (`/owner/purchase-requests`), select agent(s), and approve.
- [ ] Compare submitted quotations side-by-side and accept one (verify `PurchaseOrder` is created).
- [ ] Review pending goods receipts (`/owner/orders/:id`), confirm receipt, and verify stock & `LOW_STOCK_RESOLVED` notification.
- [ ] Review pending stock verification (`/owner/verifications`), approve or reject with a note.
- [ ] Check `/owner/reports` (all 7 report tabs + CSV download) and `/owner/audit-logs`.

## 3. Employee
- [ ] Sign in; verify `/employee/billing` (POS) completes a sale and triggers `LOW_STOCK` bell notification when crossing minimum.
- [ ] Record a delivery receipt on `/employee/orders/:id` (batch, expiry, quantities, MRP/selling price).
- [ ] Start, count, and submit a blind stock verification on `/employee/verification`.
- [ ] Verify `/employee/reports` and `/employee/audit-logs` are inaccessible (403/redirect).

## 4. Agent
- [ ] Sign in; open `/agent/requests` and verify only approved requests for assigned shops appear (no stock levels shown).
- [ ] Submit a quotation in rupees on `/agent/requests/:id`; verify it appears in `/agent/quotations`.

## 5. Distributor
- [ ] Sign in; open `/distributor/orders` and verify only own orders appear.
- [ ] Dispatch a partial or full shipment on `/distributor/orders/:id`; verify shop receives `SHIPMENT_DISPATCHED` notification.
