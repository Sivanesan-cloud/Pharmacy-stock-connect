import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
let mongod; let app; let User; let ROLES;
beforeAll(async () => { process.env.PORT='5000'; process.env.NODE_ENV='test'; process.env.MONGODB_URI='mongodb://unused'; process.env.JWT_SECRET='test-secret'; process.env.JWT_EXPIRES_IN='1h'; process.env.CLIENT_URL='http://localhost:5173'; ({ default: app } = await import('../src/app.js')); ({ default: User } = await import('../src/models/User.js')); ({ ROLES } = await import('../src/utils/constants.js')); mongod = await MongoMemoryServer.create(); await mongoose.connect(mongod.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => { await User.deleteMany({}); });
const createUser = (data={}) => User.create({ name: 'Test User', email: 'test@example.com', password: 'Password123', role: ROLES.SUPER_ADMIN, ...data });
describe('authentication', () => {
 it('logs in with valid credentials and never returns password hash', async () => { await createUser(); const res = await request(app).post('/api/v1/auth/login').send({ email:'test@example.com', password:'Password123' }); expect(res.status).toBe(200); expect(res.body.data.token).toBeTruthy(); expect(res.body.data.user.password).toBeUndefined(); });
 it('uses generic error for wrong password', async () => { await createUser(); const res = await request(app).post('/api/v1/auth/login').send({ email:'test@example.com', password:'wrong' }); expect(res.status).toBe(401); expect(res.body.message).toBe('Invalid email or password'); });
 it('rejects inactive account', async () => { await createUser({ isActive:false }); const res = await request(app).post('/api/v1/auth/login').send({ email:'test@example.com', password:'Password123' }); expect(res.status).toBe(403); });
 it('rejects missing, invalid and expired tokens', async () => { await createUser(); const expired = jwt.sign({ id: new mongoose.Types.ObjectId().toString() }, process.env.JWT_SECRET, { expiresIn: '-1s' }); for (const token of [undefined, 'nope', expired]) { const req=request(app).get('/api/v1/auth/me'); if (token) req.set('Authorization', `Bearer ${token}`); expect((await req).status).toBe(401); } });
 it('blocks employees from registration', async () => { const employee=await createUser({ role: ROLES.EMPLOYEE }); const login=await request(app).post('/api/v1/auth/login').send({ email:employee.email, password:'Password123' }); const res=await request(app).post('/api/v1/auth/register').set('Authorization',`Bearer ${login.body.data.token}`).send({ name:'New', email:'new@example.com', password:'Password123', role:ROLES.OWNER }); expect(res.status).toBe(403); });
});
