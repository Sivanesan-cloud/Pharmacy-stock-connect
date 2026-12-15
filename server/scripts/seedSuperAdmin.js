import '../src/config/env.js';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/utils/constants.js';
if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required');
await connectDB();
const existing = await User.findOne({ email: env.SEED_ADMIN_EMAIL });
if (existing) console.log('Super admin already exists.');
else { await User.create({ name: 'Super Admin', email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD, role: ROLES.SUPER_ADMIN }); console.log('Super admin created.'); }
process.exit(0);
