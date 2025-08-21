// public/js/app.js

const tg = window.Telegram?.WebApp;
if (tg) { tg.ready(); tg.expand(); }

// helpers (без конфликтов)
if (!window.$)  window.$  = (s) => document.querySelector(s);
if (!window.el) window.el = (t, c) => { const n = document.createElement(t); if (c) n.className = c; return n; };
const d2iso = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

// --- табы ---
function switchTab(name){
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-'+name));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('.tabbar button').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
document.querySelector('[data-tab="booking"]')?.addEventListener('click', async () => { await loadBookingPage(); });

let currentPropertyId = 1;

// --- состояние Home ---
let selectedSlot = null;

// --- состояние Booking ---
let bookingMonth = null;
let preselectedSlot = null;     // переносим выбор с Home
let bookingSelectedSlot = null; // слот, по которому будет бронирование
let bookingRangeStart = null;   // YYYY-MM-DD
let bookingRangeEnd   = null;   // YYYY-MM-DD
let bookingDaily = new Map();   // iso -> { slot, status }
let dayElemsByIso = new Map();  // iso -> HTMLElement

// ---------- HOME ----------
function setHomeMeta(prop){
  $('#home-meta').innerHTML = `
    <div class="line"><div class="value">${prop.location || '-'}</div><div class="label">Локация</div></div>
    <div class="line"><div class="value">${prop.area || '-'} м²</div><div class="label">Площадь</div></div>
    <div class="line"><div class="value">${prop.rooms || '-'}</div><div class="label">Комнаты</div></div>
    <div class="line"><div class="value">${prop.status_share || '1/8'}</div><div class="label">Доля</div></div>
  `;
}

function setManager(prop){
  const name = prop.manager_contact || '—';
  $('#home-manager').innerHTML = `
    <div>
      <div class="mgr-name" id="mgr-name">${name}</div>
      <div class="mgr-note">контакт управляющего</div>
    </div>
    <div class="mgr-actions">
      <a class="mgr-btn" id="mgr-phone" href="#"><span class="ico i-phone"></span></a>
      <a class="mgr-btn" id="mgr-wa"    href="#"><span class="ico i-wa"></span></a>
      <a class="mgr-btn" id="mgr-tg"    href="#"><span class="ico i-tg"></span></a>
    </div>
  `;
}

function setMap(prop){
  const wrap = $('#home-map'); wrap.innerHTML = '';
  if (prop.lat && prop.lng){
    const ifr = el('iframe');
    ifr.src = `https://www.openstreetmap.org/export/embed.html?&marker=${encodeURIComponent(prop.lat)}%2C${encodeURIComponent(prop.lng)}&layer=mapnik&zoom=13`;
    ifr.loading = 'lazy'; ifr.style.width = '100%'; ifr.style.height = '240px'; ifr.style.border = '0';
    wrap.appendChild(ifr);
  } else wrap.textContent = 'Координаты не указаны';
}

function renderHomeMonth(container, slots){
  container.innerHTML = '';
  const dow = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const label = $('#month-label');
  let current = new Date(); current.setDate(1);

  const slotByStart = new Map();
  (slots||[]).forEach(s => slotByStart.set(String(s.week_start), s));

  function draw(){
    container.innerHTML = '';
    label.textContent = new Intl.DateTimeFormat('ru-RU', { month:'long', year:'numeric' }).format(current);

    const y = current.getFullYear(), m = current.getMonth();
    const first = new Date(y, m, 1);
    const offset = (first.getDay()+6)%7;
    const days = new Date(y, m+1, 0).getDate();

    dow.forEach(d => { const c = el('div','dow'); c.textContent = d; container.appendChild(c); });
    for (let i=0;i<offset;i++) container.appendChild(el('div','day out'));

    for (let day=1; day<=days; day++){
      const cell = el('div','day'); cell.textContent = String(day);
      const iso = d2iso(new Date(y, m, day));
      const s = slotByStart.get(iso);

      if (s){
        if (s.status === 'available') cell.classList.add('available');
        if (s.status === 'priority')  cell.classList.add('priority');
        if (['pending','confirmed','blocked'].includes(s.status)) cell.classList.add('locked');

        cell.addEventListener('click', () => {
          if (!cell.classList.contains('available') && !cell.classList.contains('priority')) return;
          container.querySelectorAll('.day.selected').forEach(x=>x.classList.remove('selected'));
          cell.classList.add('selected');
          selectedSlot = s;
          $('#home-book-btn').disabled = false;
          tg?.HapticFeedback?.impactOccurred?.('light');
        });
      }
      container.appendChild(cell);
    }
  }
  $('#month-prev').onclick = () => { current.setMonth(current.getMonth()-1); draw(); };
  $('#month-next').onclick = () => { current.setMonth(current.getMonth()+1); draw(); };
  draw();
}

async function loadHome(){
  const me = await API.me();
  const own = me.ownerships?.[0];
  if (own) currentPropertyId = own.property_id;
  const prop = own?.property || (await API.property(currentPropertyId)).item;

  $('#home-title').textContent = prop.title || '—';

  const photos = Array.isArray(prop.gallery) ? prop.gallery : [];
  const cover = $('#home-cover-img');
  const fallback = 'https://images.unsplash.com/photo-1505691938895-1758d7feb511?w=1200&q=80&auto=format&fit=crop';
  cover.src = photos[0] || '/assets/photos/hero.jpg';
  cover.onerror = () => { if (cover.src !== fallback) cover.src = fallback; };
  $('#home-cover-count').textContent = `1 / ${photos.length || 1}`;

  setHomeMeta(prop);
  const cal = await API.calendar(currentPropertyId);
  renderHomeMonth($('#home-month'), cal.items);

  const homeBtn = $('#home-book-btn');
  homeBtn.disabled = !selectedSlot;
  homeBtn.onclick = async () => {
    preselectedSlot = selectedSlot || null;   // перенос выбранной недели
    switchTab('booking');
    await loadBookingPage();
  };

  setManager(prop);
  setMap(prop);
}

// ---------- BOOKING ----------
function buildDailyFromSlots(slots){
  bookingDaily = new Map();
  (slots||[]).forEach(s => {
    // размечаем все 7 дней недели слота
    const start = new Date(s.week_start);
    for (let i=0; i<7; i++){
      const d = new Date(start); d.setDate(d.getDate()+i);
      bookingDaily.set(d2iso(d), { slot: s, status: s.status });
    }
  });
}

function paintRange(){
  // сброс
  dayElemsByIso.forEach(el => { el.classList.remove('in-range','range-start','range-end'); });
  $('#bk-book').disabled = !(bookingRangeStart && bookingRangeEnd && bookingSelectedSlot);

  if (!bookingRangeStart) return;
  const ds = new Date(bookingRangeStart);
  const de = new Date(bookingRangeEnd || bookingRangeStart);
  const from = ds <= de ? ds : de;
  const to   = ds <= de ? de : ds;

  for (let d = new Date(from); d <= to; d.setDate(d.getDate()+1)){
    const iso = d2iso(d);
    const cell = dayElemsByIso.get(iso);
    if (cell) cell.classList.add('in-range');
  }
  dayElemsByIso.get(d2iso(from))?.classList.add('range-start');
  dayElemsByIso.get(d2iso(to))?.classList.add('range-end');
}

function paintBookingGrid(container, slots){
  container.innerHTML = '';
  dayElemsByIso = new Map();

  const dow = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  dow.forEach(d => container.appendChild(el('div','dow')).textContent = d);

  const y = bookingMonth.getFullYear(), m = bookingMonth.getMonth();
  const first = new Date(y, m, 1);
  const offset = (first.getDay()+6)%7;
  const days = new Date(y, m+1, 0).getDate();

  for (let i=0;i<offset;i++) container.appendChild(el('div','day out'));

  for (let day=1; day<=days; day++){
    const cell = el('div','day'); cell.textContent = String(day);
    const iso = d2iso(new Date(y, m, day));
    dayElemsByIso.set(iso, cell);

    const meta = bookingDaily.get(iso); // {slot,status}
    if (meta){
      if (meta.status === 'available') cell.classList.add('available');
      if (meta.status === 'priority')  cell.classList.add('priority');
      if (['pending','confirmed','blocked'].includes(meta.status)) cell.classList.add('locked');

      cell.addEventListener('click', ()=>{
        if (!cell.classList.contains('available') && !cell.classList.contains('priority')) return;

        if (!bookingRangeStart || (bookingRangeStart && bookingRangeEnd)){
          // начинаем новый диапазон
          bookingRangeStart = iso;
          bookingRangeEnd   = null;
          bookingSelectedSlot = meta.slot;
        } else {
          // завершаем диапазон — проверим, что в рамках одного слота
          const startMeta = bookingDaily.get(bookingRangeStart);
          if (!startMeta || startMeta.slot.id !== meta.slot.id){
            alert('Диапазон должен быть внутри одной свободной недели.');
            return;
          }
          bookingRangeEnd = iso;
          bookingSelectedSlot = meta.slot;
        }
        paintRange();
        tg?.HapticFeedback?.impactOccurred?.('light');
      });

      // автоподсветка, если пришли с Home
      if (preselectedSlot && meta.slot.id === preselectedSlot.id && !bookingRangeStart){
        // по умолчанию ставим весь слот
        bookingRangeStart = meta.slot.week_start;
        bookingRangeEnd   = meta.slot.week_end;
        bookingSelectedSlot = meta.slot;
      }
    }
    container.appendChild(cell);
  }
  paintRange();
}

async function loadBookingPage(){
  if (!$('#booking-grid')) return;

  bookingMonth ??= new Date(); bookingMonth.setDate(1);
  $('#bk-label').textContent = new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(bookingMonth);

  const cal = await API.calendar(currentPropertyId);
  buildDailyFromSlots(cal.items);
  paintBookingGrid($('#booking-grid'), cal.items);

  // навигация по месяцам
  $('#bk-prev').onclick = async ()=>{ bookingMonth.setMonth(bookingMonth.getMonth()-1); await loadBookingPage(); };
  $('#bk-next').onclick = async ()=>{ bookingMonth.setMonth(bookingMonth.getMonth()+1); await loadBookingPage(); };

  // табы
  $('#bk-tab-dates').onclick = ()=>{
    $('#bk-tab-dates').classList.add('active'); $('#bk-tab-history').classList.remove('active');
    $('#booking-grid').parentElement.style.display = ''; $('#booking-history').style.display='none';
  };
  $('#bk-tab-history').onclick = async ()=>{
    $('#bk-tab-history').classList.add('active'); $('#bk-tab-dates').classList.remove('active');
    $('#booking-grid').parentElement.style.display = 'none'; $('#booking-history').style.display='';
    const reqs = await API.myRequests();
    const wrap = $('#booking-history'); wrap.innerHTML = '<h3 style="margin-bottom:8px">Мои заявки</h3>';
    (reqs.items||[]).forEach(r=>{
      const d = el('div'); d.style.padding='8px 0';
      d.textContent = `${r.slot.week_start} — ${r.slot.week_end}: ${r.status}`;
      wrap.appendChild(d);
    });
  };

  // действия
  $('#bk-reset').onclick = ()=>{
    preselectedSlot = null; bookingSelectedSlot = null;
    bookingRangeStart = null; bookingRangeEnd = null;
    paintRange();
  };

  $('#bk-book').onclick = async ()=>{
    if (!bookingSelectedSlot || !bookingRangeStart || !bookingRangeEnd) return;
    $('#bk-book').disabled = true;

    // нормализуем from/to
    const ds = new Date(bookingRangeStart);
    const de = new Date(bookingRangeEnd);
    const from = d2iso(ds <= de ? ds : de);
    const to   = d2iso(ds <= de ? de : ds);

    const r = await API.book({
      propertyId: currentPropertyId,
      slotId: bookingSelectedSlot.id,
      date_from: from,          // новые поля: сохраняем выбранный диапазон
      date_to: to,
      holidayRequest: false
    });

    if (r.ok){
      tg?.HapticFeedback?.notificationOccurred?.('success');
      alert('Заявка отправлена!');
      preselectedSlot = null; bookingSelectedSlot = null; bookingRangeStart = null; bookingRangeEnd = null;
      await loadBookingPage();
    } else {
      tg?.HapticFeedback?.notificationOccurred?.('error');
      alert('Ошибка: ' + (r.error || 'unknown'));
      $('#bk-book').disabled = false;
    }
  };

  // шапка «подарок»
  $('#bk-gift')?.addEventListener('click', ()=>{
    alert('🎁 Подарок: бесплатная уборка после заезда!');
  });
}

// ---------- PROFILE ----------
async function loadProfile(){
  const me = await API.me();
  const p = $('#profile'); if (!p) return;
  p.innerHTML = `
    <div class="card pad">
      <div><b>Имя:</b> ${me.user.name}</div>
      <div><b>Язык:</b> ${me.user.language}</div>
      <div><b>Контакты:</b> ${me.user.email || '-'} / ${me.user.phone || '-'}</div>
    </div>`;
}

// ---------- BOOT ----------
(async function boot(){
  try{
    await loadHome();
    await loadProfile();
  }catch(e){
    console.error(e);
    alert('Ошибка загрузки: ' + e.message);
  }
})();
