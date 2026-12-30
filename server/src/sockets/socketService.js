import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Shop from '../models/Shop.js';
import { env } from '../config/env.js';
import { ROLES } from '../utils/constants.js';
import { canAccessShop } from '../services/shopAccessService.js';

const MAX_CONNECTIONS_PER_USER = 5;
let io = null;

const getAccessibleShopIdsForSocket = async (user) => {
  if (user.role === ROLES.SUPER_ADMIN) return [];
  if (user.role === ROLES.OWNER) {
    const shops = await Shop.find({ ownerId: user._id }).select('_id');
    return shops.map((s) => String(s._id));
  }
  if (user.role === ROLES.EMPLOYEE) {
    const shops = await Shop.find({ _id: { $in: user.shopIds || [] }, isActive: true }).select('_id');
    return shops.map((s) => String(s._id));
  }
  if (user.role === ROLES.AGENT) {
    const shops = await Shop.find({ assignedAgents: user._id, isActive: true }).select('_id');
    return shops.map((s) => String(s._id));
  }
  return [];
};

export const initSockets = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      const { id } = jwt.verify(token, env.JWT_SECRET);
      const user = await User.findById(id);
      if (!user || !user.isActive) return next(new Error('Authentication required'));

      const existing = await io.in(`user:${user._id}`).fetchSockets();
      if (existing.length >= MAX_CONNECTIONS_PER_USER) {
        return next(new Error('Too many active connections'));
      }

      socket.user = user;
      return next();
    } catch {
      return next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.user;
    socket.join(`user:${user._id}`);

    try {
      const shopIds = await getAccessibleShopIdsForSocket(user);
      for (const shopId of shopIds) {
        socket.join(`shop:${shopId}`);
      }
    } catch (error) {
      console.error('Socket room join error:', error.message);
    }

    socket.onAny((eventName, ...args) => {
      if (eventName === 'ping') {
        const cb = args[args.length - 1];
        if (typeof cb === 'function') cb('pong');
        else socket.emit('pong');
        return;
      }
      if (eventName === 'join') {
        const [shopId, cb] = args;
        if (!shopId || typeof shopId !== 'string') {
          if (typeof cb === 'function') cb({ ok: false });
          return;
        }
        Shop.findById(shopId)
          .then((shop) => {
            const inactiveAllowed = shop && (user.role === ROLES.SUPER_ADMIN || (user.role === ROLES.OWNER && String(shop.ownerId) === String(user._id)));
            if (shop && (shop.isActive || inactiveAllowed) && canAccessShop(user, shop)) {
              socket.join(`shop:${shop._id}`);
              if (typeof cb === 'function') cb({ ok: true });
            } else if (typeof cb === 'function') {
              cb({ ok: false });
            }
          })
          .catch(() => {
            if (typeof cb === 'function') cb({ ok: false });
          });
      }
      // All other client events are ignored
    });
  });

  return io;
};

export const emitToUser = (userId, event, payload) => {
  if (!io || !userId) return;
  try {
    io.to(`user:${userId}`).emit(event, payload);
  } catch (error) {
    console.error(`Socket emitToUser(${event}) failed:`, error.message);
  }
};

export const emitToShop = (shopId, event, payload) => {
  if (!io || !shopId) return;
  try {
    io.to(`shop:${shopId}`).emit(event, payload);
  } catch (error) {
    console.error(`Socket emitToShop(${event}) failed:`, error.message);
  }
};

export const disconnectUser = (userId) => {
  if (!io || !userId) return;
  try {
    io.in(`user:${userId}`).disconnectSockets(true);
  } catch (error) {
    console.error('Socket disconnectUser failed:', error.message);
  }
};

export const getIO = () => io;

export const closeSockets = async () => {
  if (!io) return;
  const current = io;
  io = null;
  await new Promise((resolve) => current.close(resolve));
};
