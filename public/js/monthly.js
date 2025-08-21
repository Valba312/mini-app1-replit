function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}

function addDays(date, n) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + n);
  return d;
}

/** 6x7 матрица дней месяца с началом недели в Пн */
function monthMatrix(year, monthIndex /*0..11*/) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const firstDow = (first.getUTCDay() + 6) % 7; // Пн=0
  const gridStart = addDays(first, -firstDow);
  const cells = [];
  for (let i=0;i<42;i++) {
    const d = addDays(gridStart, i);
    cells.push({ date: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())), inMonth: d.getUTCMonth() === monthIndex });
  }
  return cells;
}

/** Строим карту статусов по дням из недельных слотов */
function buildDayMapFromSlots(slots) {
  const map = new Map(); // iso => { status: 'available'|'priority'|'locked', slotId }
  for (const s of slots) {
    const start = new Date(s.week_start + 'T00:00:00Z');
    const end   = new Date(s.week_end   + 'T00:00:00Z');
    const days = Math.round((end - start)/(1000*60*60*24)) + 1;
    for (let i=0;i<days;i++) {
      const d = addDays(start, i);
      const key = isoDate(d);
      let stat = 'locked';
      if (s.status === 'available') stat = 'available';
      if (s.status === 'priority')  stat = 'priority';
      // pending/confirmed/blocked -> locked
      map.set(key, { status: stat, slotId: s.id });
    }
  }
  return map;
}

/**
 * Рендер месячного календаря
 * @param {HTMLElement} container
 * @param {Array} slots - из /api/calendar/:propertyId (со статусом на слот)
 * @param {number} year
 * @param {number} monthIndex 0..11
 * @param {number|null} selectedSlotId
 * @param {(slot:any)=>void} onSelect
 * @returns {number|null} newSelectedSlotId
 */
function renderMonthlyCalendar(container, slots, year, monthIndex, selectedSlotId, onSelect) {
  const dayMap = buildDayMapFromSlots(slots);
  const grid = document.createElement('div');
  grid.className = 'month-grid';

  // шапка дней недели
  ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].forEach(d => {
    const h = document.createElement('div'); h.className = 'dow'; h.textContent = d; grid.appendChild(h);
  });

  const matrix = monthMatrix(year, monthIndex);
  grid.appendChild(document.createComment('days'));
  matrix.forEach(cell => {
    const iso = isoDate(cell.date);
    const meta = dayMap.get(iso);
    const div = document.createElement('div');
    div.className = 'day' + (cell.inMonth?'':' out');
    div.textContent = String(cell.date.getUTCDate());

    if (meta) {
      div.classList.add(meta.status);
      if ((selectedSlotId && meta.slotId === selectedSlotId)) {
        div.classList.add('selected');
      }
      if (meta.status === 'available' || meta.status === 'priority') {
        div.style.cursor = 'pointer';
        div.addEventListener('click', () => onSelect(meta));
      }
    } else {
      // вне слотов — считаем недоступным
      div.classList.add('locked');
    }

    grid.appendChild(div);
  });

  container.innerHTML = '';
  container.appendChild(grid);
  return selectedSlotId;
}