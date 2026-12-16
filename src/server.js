require('dotenv/config');

const app = require('./app');
const { initDb } = require('./db');

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    await initDb();
    console.log('Database initialized successfully');
  } catch (err) {
    console.warn(
      `Warning: Could not connect to PostgreSQL (${err.message}). Starting server without database connection.`
    );
  }

  app.listen(PORT, () => {
    console.log(`TaskFlow API listening on port ${PORT}`);
  });
}

start();
