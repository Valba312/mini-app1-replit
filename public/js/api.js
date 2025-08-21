const API = {
  async me() {
    return fetch('/api/me', { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async properties() {
    return fetch('/api/properties', { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async property(id) {
    return fetch('/api/properties/'+id, { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async calendar(propertyId) {
    return fetch('/api/calendar/'+propertyId, { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async book({propertyId, slotId, holidayRequest}) {
    return fetch('/api/book', {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'x-telegram-init-data': Telegram.WebApp.initData },
      body: JSON.stringify({ propertyId, slotId, holidayRequest })
    }).then(r=>r.json());
  },
  async myRequests() {
    return fetch('/api/requests', { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async exchanges() {
    return fetch('/api/exchanges', { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async exchangeCreate(payload) {
    return fetch('/api/exchange', {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'x-telegram-init-data': Telegram.WebApp.initData },
      body: JSON.stringify(payload)
    }).then(r=>r.json());
  },
  async history() {
    return fetch('/api/history', { headers: { 'x-telegram-init-data': Telegram.WebApp.initData } }).then(r=>r.json());
  },
  async updateProfile(payload) {
    return fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'x-telegram-init-data': Telegram.WebApp.initData },
      body: JSON.stringify(payload)
    }).then(r=>r.json());
  }
};
