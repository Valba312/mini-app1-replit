function renderCalendar(container, slots, onSelect) {
  container.innerHTML = '';
  const grid = el('div','calendar-grid');
  container.appendChild(grid);
  slots.forEach(slot => {
    const item = el('div', 'week ' + slot.status);
    item.dataset.slotId = slot.id;
    item.innerHTML = `<div class="range">${slot.week_start} — ${slot.week_end}</div>
      <div class="badges">
        ${slot.is_priority ? '<small>🎯 приоритет</small>' : ''}
        ${slot.status==='available' ? '<small>доступно</small>' : ''}
        ${slot.status==='pending' ? '<small>ожидание</small>' : ''}
        ${slot.status==='confirmed' ? '<small>забронировано</small>' : ''}
        ${slot.status==='blocked' ? '<small>блок</small>' : ''}
      </div>`;
    if (slot.status === 'available' || slot.status === 'priority') {
      item.addEventListener('click', () => {
        $all('.week.selected').forEach(w => w.classList.remove('selected'));
        item.classList.add('selected');
        onSelect(slot);
      });
    }
    grid.appendChild(item);
  });
}
