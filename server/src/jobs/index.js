import cron from 'node-cron';
import JobLock from '../models/JobLock.js';
import { runExpiryAlerts, runVerificationDueAlerts } from '../services/alertService.js';

const TIMEZONE = 'Asia/Kolkata';

const withJobLock = async (jobName, tickId, fn) => {
  const acquired = await JobLock.acquireLock(jobName, tickId);
  if (!acquired) {
    console.log(`[job:${jobName}] skipped (lock held for tick ${tickId})`);
    return { skipped: true, tickId };
  }
  const startedAt = Date.now();
  console.log(`[job:${jobName}] started (tick ${tickId})`);
  try {
    const result = await fn();
    const durationMs = Date.now() - startedAt;
    console.log(`[job:${jobName}] finished in ${durationMs}ms:`, result);
    return { skipped: false, tickId, durationMs, ...result };
  } catch (error) {
    console.error(`[job:${jobName}] failed:`, error.message);
    throw error;
  }
};

const defaultTickId = (minutesStep = 1) => {
  const now = new Date();
  if (minutesStep <= 1) return now.toISOString().slice(0, 16);
  const rounded = new Date(Math.floor(now.getTime() / (minutesStep * 60000)) * minutesStep * 60000);
  return rounded.toISOString().slice(0, 16);
};

export const runExpiryJob = async (tickId = defaultTickId(60)) =>
  withJobLock('expiry', tickId, () => runExpiryAlerts());

export const runVerificationDueJob = async (tickId = defaultTickId(15), now = new Date()) =>
  withJobLock('verification-due', tickId, () => runVerificationDueAlerts(now));

let scheduledTasks = [];

export const startJobs = () => {
  if (scheduledTasks.length) return scheduledTasks;

  const expiryTask = cron.schedule(
    '0 8 * * *',
    () => {
      runExpiryJob().catch((err) => console.error('[job:expiry] unhandled error:', err.message));
    },
    { timezone: TIMEZONE }
  );

  const verificationTask = cron.schedule(
    '*/15 * * * *',
    () => {
      runVerificationDueJob().catch((err) => console.error('[job:verification-due] unhandled error:', err.message));
    },
    { timezone: TIMEZONE }
  );

  scheduledTasks = [expiryTask, verificationTask];
  console.log('Scheduled jobs started (Asia/Kolkata): expiry@08:00, verification-due@*/15');
  return scheduledTasks;
};

export const stopJobs = () => {
  for (const task of scheduledTasks) task.stop();
  scheduledTasks = [];
};
