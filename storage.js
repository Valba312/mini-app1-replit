const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'db.json');

function ensureDB() {
  if (!fs.existsSync(DB_PATH)) {
    const empty = { users: [], properties: [], ownerships: [], slots: [], bookings: [], exchanges: [], notifications: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(empty, null, 2), 'utf-8');
  }
}

function load() {
  ensureDB();
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  return JSON.parse(raw);
}

function save(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

function nextId(items) {
  let max = 0;
  for (const it of items) {
    if (typeof it.id === 'number' && it.id > max) max = it.id;
  }
  return max + 1;
}

module.exports = { DB_PATH, load, save, nextId };
