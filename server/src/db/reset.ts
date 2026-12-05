import db from './connection.js';
import { seedDatabase } from './seed.js';

export function resetDatabase() {
  const dbPath = db.name;
  db.close();

  const fs = require('fs');
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }

  // Re-open db
  const newDb = require('./connection.js').default;
  seedDatabase();
  console.log('Database reset and seeded successfully.');
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  seedDatabase();
}
