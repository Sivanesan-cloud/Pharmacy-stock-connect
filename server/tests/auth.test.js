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
 it('uses generic error for wrong email or password', async () => { await createUser(); const wrongPassword=await request(app).post('/api/v1/auth/login').send({ email:'test@example.com', password:'wrong' }); const wrongEmail=await request(app).post('/api/v1/auth/login').send({ email:'missing@example.com', password:'Password123' }); for(const res of [wrongPassword,wrongEmail]){expect(res.status).toBe(401);expect(res.body.message).toBe('Invalid email or password');} });
 it('rejects inactive account', async () => { await createUser({ isActive:false }); const res = await request(app).post('/api/v1/auth/login').send({ email:'test@example.com', password:'Password123' }); expect(res.status).toBe(403); });
 it('allows an authenticated user to change their password and use the new password', async () => { const user=await createUser(); const login=await request(app).post('/api/v1/auth/login').send({email:user.email,password:'Password123'}); const changed=await request(app).patch('/api/v1/auth/change-password').set('Authorization',`Bearer ${login.body.data.token}`).send({currentPassword:'Password123',newPassword:'NewPassword456'}); expect(changed.status).toBe(200); expect(changed.body.data.token).toBeTruthy(); const oldPassword=await request(app).post('/api/v1/auth/login').send({email:user.email,password:'Password123'}); const newPassword=await request(app).post('/api/v1/auth/login').send({email:user.email,password:'NewPassword456'}); expect(oldPassword.status).toBe(401); expect(newPassword.status).toBe(200); });
 it('rejects missing, invalid and expired tokens', async () => { await createUser(); const expired = jwt.sign({ id: new mongoose.Types.ObjectId().toString() }, process.env.JWT_SECRET, { expiresIn: '-1s' }); for (const token of [undefined, 'nope', expired]) { const req=request(app).get('/api/v1/auth/me'); if (token) req.set('Authorization', `Bearer ${token}`); expect((await req).status).toBe(401); } });
 it('blocks employees from registration', async () => { const employee=await createUser({ role: ROLES.EMPLOYEE }); const login=await request(app).post('/api/v1/auth/login').send({ email:employee.email, password:'Password123' }); const res=await request(app).post('/api/v1/auth/register').set('Authorization',`Bearer ${login.body.data.token}`).send({ name:'New', email:'new@example.com', password:'Password123', role:ROLES.OWNER }); expect(res.status).toBe(403); });
 it('does not expose public registration', async () => { const res=await request(app).post('/api/v1/auth/register').send({ name:'Public', email:'public@example.com', password:'Password123', role:ROLES.OWNER }); expect(res.status).toBe(401); expect(await User.findOne({email:'public@example.com'})).toBeNull(); });
 it('restores a current user for every supported role through /auth/me', async () => { const roles=Object.values(ROLES); for(const [index,role] of roles.entries()){const user=await createUser({name:`User ${index}`,email:`role-${index}@example.com`,role});const login=await request(app).post('/api/v1/auth/login').send({email:user.email,password:'Password123'});expect(login.status).toBe(200);const me=await request(app).get('/api/v1/auth/me').set('Authorization',`Bearer ${login.body.data.token}`);expect(me.status).toBe(200);expect(me.body.data.user.role).toBe(role);}});
 it('blocks every role from APIs reserved for other roles', async () => {
   const roles=Object.values(ROLES);
   const users=[];
   for(const [index,role] of roles.entries()){
     const user=await createUser({name:`Access ${index}`,email:`access-${index}@example.com`,role});
     const login=await request(app).post('/api/v1/auth/login').send({email:user.email,password:'Password123'});
     users.push({role,token:login.body.data.token});
   }
   const roleApis=[
     {path:'/api/v1/users?role=owner',allowed:[ROLES.SUPER_ADMIN]},
     {path:'/api/v1/reports/sales',allowed:[ROLES.OWNER,ROLES.SUPER_ADMIN]},
     {path:'/api/v1/agent/quotations',allowed:[ROLES.AGENT]},
     {path:'/api/v1/distributor/orders',allowed:[ROLES.DISTRIBUTOR]},
   ];
   for(const {role,token} of users){
     for(const api of roleApis){
       if(api.allowed.includes(role)) continue;
       const response=await request(app).get(api.path).set('Authorization',`Bearer ${token}`);
       expect(response.status,`${role} should be denied ${api.path}`).toBe(403);
     }
   }
 });
 it('rate limits repeated login attempts', async () => { let last; for(let attempt=0;attempt<21;attempt++){last=await request(app).post('/api/v1/auth/login').send({email:'limit@example.com',password:'wrong'});} expect(last.status).toBe(429); expect(last.body.message).toMatch(/too many authentication attempts/i); });
});
