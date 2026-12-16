const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const app = require('./src/app');
const reminderJob = require('./src/services/reminderJob');

let server;
(async () => {
  try {
    await connectDB(config.mongoUri);
    server = app.listen(config.port, () => {
      console.log(`DocVault running on http://localhost:${config.port}  (${config.env})`);
    });
    reminderJob.start(config.reminderIntervalSeconds);
  } catch (err) {
    console.error('Startup failed:', err.message);
    process.exit(1);
  }
})();

async function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`);
  reminderJob.stop();
  if (server) server.close();
  await disconnectDB();
  process.exit(0);
}
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => shutdown(s)));
process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
