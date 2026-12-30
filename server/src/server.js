import http from 'http';
import mongoose from 'mongoose';
import 'dotenv/config';
import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { initSockets, closeSockets } from './sockets/socketService.js';
import { startJobs, stopJobs } from './jobs/index.js';

const PORT = env.PORT || 5000;

connectDB().then(() => {
  const httpServer = http.createServer(app);
  initSockets(httpServer);
  if (env.ENABLE_JOBS && env.NODE_ENV !== 'test') {
    startJobs();
  }
  httpServer.listen(PORT, () => console.log(`Server running on port ${PORT}`));

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down gracefully...`);
    stopJobs();
    await closeSockets();
    await new Promise((resolve) => httpServer.close(resolve));
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
});
