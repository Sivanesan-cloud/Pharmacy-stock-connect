import http from 'http';
import mongoose from 'mongoose';
import 'dotenv/config';
import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { initSockets, closeSockets } from './sockets/socketService.js';
import { startJobs, stopJobs } from './jobs/index.js';

const PORT = env.PORT || 5000;

let httpServer;
let shuttingDown = false;

const start = async () => {
  await connectDB();
  httpServer = http.createServer(app);
  initSockets(httpServer);
  if (env.ENABLE_JOBS && env.NODE_ENV !== 'test') {
    startJobs();
  }
  httpServer.listen(PORT, () => console.log(`Server running on port ${PORT}`));

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down gracefully...`);
    stopJobs();
    await closeSockets();
    if (httpServer?.listening) await new Promise((resolve) => httpServer.close(resolve));
    await mongoose.disconnect();
    if (signal) process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

start().catch((error) => {
  console.error('Server startup failed:', error.message);
  process.exitCode = 1;
});
