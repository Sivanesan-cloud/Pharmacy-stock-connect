import http from 'http';
import 'dotenv/config';
import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { initSockets } from './sockets/socketService.js';
import { startJobs } from './jobs/index.js';

const PORT = env.PORT || 5000;

connectDB().then(() => {
  const httpServer = http.createServer(app);
  initSockets(httpServer);
  if (env.ENABLE_JOBS && env.NODE_ENV !== 'test') {
    startJobs();
  }
  httpServer.listen(PORT, () => console.log(`Server running on port ${PORT}`));
});
