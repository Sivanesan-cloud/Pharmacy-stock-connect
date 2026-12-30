import http from 'http';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { io as clientIo } from 'socket.io-client';

let replset;
let httpServer;
let baseUrl;
let app;
let User;
let Shop;
let Notification;
let socketService;
let notificationService;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'sockets-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';

  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Notification } = await import('../src/models/Notification.js'));
  socketService = await import('../src/sockets/socketService.js');
  notificationService = await import('../src/services/notificationService.js');
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Notification.syncIndexes();

  httpServer = http.createServer(app);
  socketService.initSockets(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await socketService.closeSockets();
  await new Promise((resolve) => httpServer.close(resolve));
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

const connectClient = (token) =>
  clientIo(baseUrl, {
    auth: token ? { token } : undefined,
    transports: ['websocket'],
    reconnection: false,
  });

describe('sockets', () => {
  it('emit helpers are safe no-ops when sockets are not initialized', async () => {
    expect(() => socketService.emitToUser(null, 'test', {})).not.toThrow();
    expect(() => socketService.emitToShop(null, 'test', {})).not.toThrow();
  });

  it('refuses connections without token, with invalid token, or inactive user', async () => {
    const noToken = connectClient();
    await expect(
      new Promise((_, reject) => noToken.on('connect_error', (err) => reject(err)))
    ).rejects.toThrow();
    noToken.close();

    const badToken = connectClient('invalid.jwt.token');
    await expect(
      new Promise((_, reject) => badToken.on('connect_error', (err) => reject(err)))
    ).rejects.toThrow();
    badToken.close();

    const inactive = await User.create({
      name: 'Inactive',
      email: 'inact-sock@test.com',
      password: 'Password123',
      role: ROLES.OWNER,
      isActive: true,
    });
    const token = await login(inactive.email);
    inactive.isActive = false;
    await inactive.save();

    const inactiveClient = connectClient(token);
    await expect(
      new Promise((_, reject) => inactiveClient.on('connect_error', (err) => reject(err)))
    ).rejects.toThrow();
    inactiveClient.close();
  });

  it('delivers notification:new only to authorized shop users, blocks unauthorized room joins, and disconnects deactivated employees', async () => {
    const ownerA = await User.create({ name: 'Owner A', email: 'sock-a@test.com', password: 'Password123', role: ROLES.OWNER });
    const ownerB = await User.create({ name: 'Owner B', email: 'sock-b@test.com', password: 'Password123', role: ROLES.OWNER });
    const empA = await User.create({ name: 'Emp A', email: 'sock-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
    const shopA = await Shop.create({ shopName: 'Shop A', ownerId: ownerA._id });
    await Shop.create({ shopName: 'Shop B', ownerId: ownerB._id });
    empA.shopIds = [shopA._id];
    await empA.save();

    const [tokenA, tokenB, tokenEmp] = await Promise.all([
      login(ownerA.email),
      login(ownerB.email),
      login(empA.email),
    ]);

    const sockA = connectClient(tokenA);
    const sockB = connectClient(tokenB);
    const sockEmp = connectClient(tokenEmp);

    await Promise.all([
      new Promise((resolve) => sockA.on('connect', resolve)),
      new Promise((resolve) => sockB.on('connect', resolve)),
      new Promise((resolve) => sockEmp.on('connect', resolve)),
    ]);

    // Owner B tries to join Shop A room -> rejected
    const joinRes = await new Promise((resolve) => {
      sockB.emit('join', String(shopA._id), resolve);
    });
    expect(joinRes.ok).toBe(false);

    const receivedA = [];
    const receivedB = [];
    sockA.on('notification:new', (n) => receivedA.push(n));
    sockB.on('notification:new', (n) => receivedB.push(n));

    await notificationService.notifyShop(shopA._id, {
      type: 'LOW_STOCK',
      severity: 'warning',
      title: 'Socket test',
      message: 'Low stock',
    });

    await new Promise((r) => setTimeout(r, 150));
    expect(receivedA).toHaveLength(1);
    expect(receivedA[0].title).toBe('Socket test');
    expect(receivedB).toHaveLength(0);

    // Deactivating employee disconnects their socket
    const empDisconnected = new Promise((resolve) => sockEmp.on('disconnect', resolve));
    const deactRes = await request(app)
      .patch(`/api/v1/shops/${shopA._id}/employees/${empA._id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ isActive: false });
    expect(deactRes.status).toBe(200);
    await empDisconnected;

    sockA.close();
    sockB.close();
    sockEmp.close();
  });
});
