import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replset;
let app;
let User;
let Shop;
let Notification;
let notificationService;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'notifications-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';

  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Notification } = await import('../src/models/Notification.js'));
  notificationService = await import('../src/services/notificationService.js');
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Notification.syncIndexes();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Shop.deleteMany({}), Notification.deleteMany({})]);
});

const login = async (email) => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' });
  return res.body.data.token;
};

describe('notifications API', () => {
  it('requires authentication and isolates notifications per user', async () => {
    const unauth = await request(app).get('/api/v1/notifications');
    expect(unauth.status).toBe(401);

    const ownerA = await User.create({ name: 'Owner A', email: 'na@test.com', password: 'Password123', role: ROLES.OWNER });
    const ownerB = await User.create({ name: 'Owner B', email: 'nb@test.com', password: 'Password123', role: ROLES.OWNER });
    const shopA = await Shop.create({ shopName: 'Shop A', ownerId: ownerA._id });
    const shopB = await Shop.create({ shopName: 'Shop B', ownerId: ownerB._id });

    await notificationService.notifyUsers([ownerA._id], {
      shopId: shopA._id,
      type: 'LOW_STOCK',
      severity: 'warning',
      title: 'A alert',
      message: 'A message',
    });
    const [bNotif] = await notificationService.notifyUsers([ownerB._id], {
      shopId: shopB._id,
      type: 'LOW_STOCK',
      severity: 'warning',
      title: 'B alert',
      message: 'B message',
    });

    const tokenA = await login(ownerA.email);
    const listRes = await request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].title).toBe('A alert');

    const countRes = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${tokenA}`);
    expect(countRes.status).toBe(200);
    expect(countRes.body.data.unreadCount).toBe(1);

    // Cannot mark another user's notification read -> 404
    const crossRead = await request(app)
      .patch(`/api/v1/notifications/${bNotif._id}/read`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(crossRead.status).toBe(404);

    // Invalid id -> 400
    const badId = await request(app)
      .patch('/api/v1/notifications/not-an-id/read')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(badId.status).toBe(400);
  });

  it('supports pagination, unreadOnly, type filter, markRead and markAllRead with shopId', async () => {
    const owner = await User.create({ name: 'Owner', email: 'n-pag@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop1 = await Shop.create({ shopName: 'Shop 1', ownerId: owner._id });
    const shop2 = await Shop.create({ shopName: 'Shop 2', ownerId: owner._id });

    for (let i = 0; i < 3; i++) {
      await notificationService.notifyUsers([owner._id], {
        shopId: shop1._id,
        type: 'LOW_STOCK',
        severity: 'warning',
        title: `Low ${i}`,
        message: `Msg ${i}`,
      });
    }
    const [expNotif] = await notificationService.notifyUsers([owner._id], {
      shopId: shop2._id,
      type: 'EXPIRY_SOON',
      severity: 'info',
      title: 'Expiry',
      message: 'Expiring soon',
    });

    const token = await login(owner.email);

    const page1 = await request(app).get('/api/v1/notifications?page=1&limit=2').set('Authorization', `Bearer ${token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination.total).toBe(4);
    expect(page1.body.data.pagination.pages).toBe(2);

    const filtered = await request(app).get('/api/v1/notifications?type=EXPIRY_SOON').set('Authorization', `Bearer ${token}`);
    expect(filtered.body.data.items).toHaveLength(1);
    expect(filtered.body.data.items[0].title).toBe('Expiry');

    const readOne = await request(app)
      .patch(`/api/v1/notifications/${expNotif._id}/read`)
      .set('Authorization', `Bearer ${token}`);
    expect(readOne.status).toBe(200);
    expect(readOne.body.data.notification.readAt).toBeTruthy();

    const unreadAfterOne = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${token}`);
    expect(unreadAfterOne.body.data.items).toHaveLength(3);

    // Mark all read for shop2 (already 0 unread) -> shop1 still has 3 unread
    await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${token}`)
      .send({ shopId: String(shop2._id) });

    let countRes = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${token}`);
    expect(countRes.body.data.unreadCount).toBe(3);

    // Mark all read for shop1
    await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${token}`)
      .send({ shopId: String(shop1._id) });

    countRes = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${token}`);
    expect(countRes.body.data.unreadCount).toBe(0);
  });

  it('allows owner/super_admin to update operatingHours and validates HH:MM and start < end', async () => {
    const owner = await User.create({ name: 'Owner', email: 'oh-owner@test.com', password: 'Password123', role: ROLES.OWNER });
    const emp = await User.create({ name: 'Emp', email: 'oh-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
    const shop = await Shop.create({ shopName: 'OH Shop', ownerId: owner._id });
    emp.shopIds = [shop._id];
    await emp.save();

    const ownerToken = await login(owner.email);
    const empToken = await login(emp.email);

    const empRes = await request(app)
      .patch(`/api/v1/shops/${shop._id}`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ settings: { operatingHours: { start: '08:00', end: '20:00' } } });
    expect(empRes.status).toBe(403);

    const badFormat = await request(app)
      .patch(`/api/v1/shops/${shop._id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ settings: { operatingHours: { start: '9:00', end: '20:00' } } });
    expect(badFormat.status).toBe(400);

    const badOrder = await request(app)
      .patch(`/api/v1/shops/${shop._id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ settings: { operatingHours: { start: '21:00', end: '09:00' } } });
    expect(badOrder.status).toBe(400);

    const ok = await request(app)
      .patch(`/api/v1/shops/${shop._id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ settings: { operatingHours: { start: '08:30', end: '22:00' } } });
    expect(ok.status).toBe(200);
    expect(ok.body.data.shop.settings.operatingHours).toEqual({ start: '08:30', end: '22:00' });
    expect(ok.body.data.shop.settings.verificationIntervalHours).toBe(3);
  });
});
