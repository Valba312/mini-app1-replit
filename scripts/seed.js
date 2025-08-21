const fs = require('fs');
const path = require('path');
const { DB_PATH } = require('../storage');

function iso(d){ return d.toISOString().slice(0,10); }

function monday(date){
  const d = new Date(date);
  const day = d.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setUTCDate(d.getUTCDate() + diff);
  d.setUTCHours(0,0,0,0);
  return d;
}

function run() {
  let db = { users: [], properties: [], ownerships: [], slots: [], bookings: [], exchanges: [], notifications: [] };
  const admin = { id: 1, telegram_id: null, name: 'Admin', username: 'admin', email: null, phone: null, language: 'ru', is_admin: true, created_at: Date.now() };
  const alice = { id: 2, telegram_id: null, name: 'Алиса', username: 'alice', email: null, phone: null, language: 'ru', is_admin: false, created_at: Date.now() };
  const bob   = { id: 3, telegram_id: null, name: 'Боб', username: 'bob', email: null, phone: null, language: 'ru', is_admin: false, created_at: Date.now() };
  db.users.push(admin, alice, bob);

  const villa = {
    id: 1,
    title: 'Villa Bayhan Bodrum',
    location: 'Bodrum, Turkey',
    rooms: 4,
    area: 220,
    status_share: '1/8 совладения',
    manager_contact: '+90 555 000 0000',
    lat: 37.0344, lng: 27.4305,
    capacity: 8,
    description: 'Современная вилла с бассейном и видом на море.',
    gallery: [
      'https://images.unsplash.com/photo-1505692069463-c4558f04e53b?q=80&w=1600&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1445019980597-93fa8acb246c?q=80&w=1600&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?q=80&w=1600&auto=format&fit=crop'
    ]
  };
  db.properties.push(villa);

  db.ownerships.push({ id: 1, user_id: 2, property_id: 1, share: '1/8' });
  db.ownerships.push({ id: 2, user_id: 3, property_id: 1, share: '1/8' });

  const start = monday(new Date());
  for (let i=0;i<16;i++) {
    const ws = new Date(start.getTime()); ws.setUTCDate(ws.getUTCDate() + i*7);
    const we = new Date(ws.getTime()); we.setUTCDate(we.getUTCDate() + 6);
    db.slots.push({
      id: i+1,
      property_id: 1,
      week_start: iso(ws),
      week_end: iso(we),
      is_priority: [1, 8, 12].includes(i+1),
      blocked: [5].includes(i+1)
    });
  }

  db.bookings.push({
    id: 1,
    user_id: 2,
    property_id: 1,
    slot_id: 2,
    status: 'confirmed',
    created_at: Date.now()
  });

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
  console.log('Seeded DB at', DB_PATH);
}

run();
