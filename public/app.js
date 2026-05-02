// const API = '';
const API = 'http://localhost:3000';

const els = {
  taskForm: document.getElementById('taskForm'),
  taskList: document.getElementById('taskList'),
  listHint: document.getElementById('listHint'),
  filterQ: document.getElementById('filterQ'),
  filterStatus: document.getElementById('filterStatus'),
  filterPriority: document.getElementById('filterPriority'),
  filterCategory: document.getElementById('filterCategory'),
  sortField: document.getElementById('sortField'),
  sortOrder: document.getElementById('sortOrder'),
  categoryList: document.getElementById('categoryList'),
  btnTheme: document.getElementById('btnTheme'),
  btnClearCompleted: document.getElementById('btnClearCompleted'),
  toast: document.getElementById('toast'),
  editModal: document.getElementById('editModal'),
  editForm: document.getElementById('editForm'),
  editCancel: document.getElementById('editCancel'),
  statTotal: document.getElementById('statTotal'),
  statPending: document.getElementById('statPending'),
  statProgress: document.getElementById('statProgress'),
  statDone: document.getElementById('statDone'),
  statHigh: document.getElementById('statHigh'),
};

const THEME_KEY = 'todo-theme';

function getTheme() {
  return localStorage.getItem(THEME_KEY) || 'dark';
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
}

function initTheme() {
  const t = getTheme();
  setTheme(t === 'light' ? 'light' : 'dark');
  els.btnTheme.addEventListener('click', () => {
    setTheme(getTheme() === 'light' ? 'dark' : 'light');
  });
}

function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    els.toast.hidden = true;
  }, 2800);
}

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || res.statusText || 'Request failed');
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function formatDue(dueDate) {
  if (!dueDate) return null;
  const d = new Date(dueDate + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return dueDate;
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function isOverdue(dueDate, status) {
  if (!dueDate || status === 'completed') return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(dueDate + 'T12:00:00');
  return d < today;
}

function statusLabel(s) {
  const m = { pending: 'Pending', in_progress: 'In progress', completed: 'Done' };
  return m[s] || s;
}

function priorityLabel(p) {
  return p.charAt(0).toUpperCase() + p.slice(1);
}

function buildQuery() {
  const params = new URLSearchParams();
  const q = els.filterQ.value.trim();
  if (q) params.set('q', q);
  const st = els.filterStatus.value;
  if (st) params.set('status', st);
  const pr = els.filterPriority.value;
  if (pr) params.set('priority', pr);
  const cat = els.filterCategory.value;
  if (cat) params.set('category', cat);
  params.set('sort', els.sortField.value);
  params.set('order', els.sortOrder.value);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function renderTask(task) {
  const overdue = isOverdue(task.dueDate, task.status);
  const card = document.createElement('article');
  card.className = `task-card${task.status === 'completed' ? ' task-card--completed' : ''}`;
  card.dataset.id = String(task.id);

  const main = document.createElement('div');
  main.className = 'task-card__main';
  const h3 = document.createElement('h3');
  h3.className = 'task-card__title';
  h3.textContent = task.title;
  main.appendChild(h3);
  if (task.description) {
    const p = document.createElement('p');
    p.className = 'task-card__desc';
    p.textContent = task.description;
    main.appendChild(p);
  }

  const meta = document.createElement('div');
  meta.className = 'task-card__meta';
  meta.innerHTML = `
    <span class="badge badge--${task.status}">${statusLabel(task.status)}</span>
    <span class="badge badge--${task.priority}">${priorityLabel(task.priority)}</span>
    <span class="badge badge--due">${escapeHtml(task.category)}</span>
    ${
      task.dueDate
        ? `<span class="badge badge--due${overdue ? ' badge--overdue' : ''}">Due ${escapeHtml(formatDue(task.dueDate))}</span>`
        : ''
    }
  `;
  main.appendChild(meta);
  card.appendChild(main);

  const actions = document.createElement('div');
  actions.className = 'task-card__actions';

  if (task.status !== 'completed') {
    const btnDone = document.createElement('button');
    btnDone.type = 'button';
    btnDone.className = 'btn btn--small btn--secondary';
    btnDone.textContent = 'Complete';
    btnDone.addEventListener('click', () => quickComplete(task.id));
    actions.appendChild(btnDone);
  } else {
    const btnReopen = document.createElement('button');
    btnReopen.type = 'button';
    btnReopen.className = 'btn btn--small btn--secondary';
    btnReopen.textContent = 'Reopen';
    btnReopen.addEventListener('click', () => quickReopen(task.id));
    actions.appendChild(btnReopen);
  }

  const btnEdit = document.createElement('button');
  btnEdit.type = 'button';
  btnEdit.className = 'btn btn--small btn--ghost';
  btnEdit.textContent = 'Edit';
  btnEdit.addEventListener('click', () => openEdit(task));
  actions.appendChild(btnEdit);

  const btnDel = document.createElement('button');
  btnDel.type = 'button';
  btnDel.className = 'btn btn--small btn--danger';
  btnDel.textContent = 'Delete';
  btnDel.addEventListener('click', () => deleteTask(task.id));
  actions.appendChild(btnDel);

  card.appendChild(actions);
  return card;
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

async function loadStats() {
  try {
    const s = await api('/api/stats');
    els.statTotal.textContent = s.total;
    els.statPending.textContent = s.pending;
    els.statProgress.textContent = s.inProgress;
    els.statDone.textContent = s.completed;
    els.statHigh.textContent = s.highPriorityOpen;
  } catch {
    /* stats optional */
  }
}

async function loadCategoriesForFilter() {
  try {
    const list = await api('/api/categories');
    const current = els.filterCategory.value;
    els.filterCategory.innerHTML = '<option value="">All categories</option>';
    list.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      els.filterCategory.appendChild(opt);
    });
    if (list.includes(current)) els.filterCategory.value = current;
    els.categoryList.innerHTML = '';
    list.forEach((c) => {
      const o = document.createElement('option');
      o.value = c;
      els.categoryList.appendChild(o);
    });
  } catch {
    /* ignore */
  }
}

async function refreshList() {
  els.listHint.textContent = 'Loading…';
  els.taskList.innerHTML = '';
  try {
    const tasks = await api(`/api/tasks${buildQuery()}`);
    els.listHint.textContent = tasks.length
      ? `${tasks.length} task${tasks.length === 1 ? '' : 's'}`
      : 'No tasks match filters';
    if (!tasks.length) {
      els.taskList.innerHTML =
        '<div class="empty-state"><strong>No tasks yet.</strong><br />Add one on the left, or relax your filters.</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    tasks.forEach((t) => frag.appendChild(renderTask(t)));
    els.taskList.appendChild(frag);
  } catch (e) {
    els.listHint.textContent = '';
    els.taskList.innerHTML = `<div class="error-banner">Could not reach the server or database. Start the API (<code>npm start</code>) and check <code>.env</code> / MySQL. (${escapeHtml(e.message)})</div>`;
  }
}

async function quickComplete(id) {
  try {
    await api(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'completed' }),
    });
    toast('Task marked complete');
    await loadStats();
    await refreshList();
  } catch (e) {
    toast(e.message);
  }
}

async function quickReopen(id) {
  try {
    await api(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'pending' }),
    });
    toast('Task reopened');
    await loadStats();
    await refreshList();
  } catch (e) {
    toast(e.message);
  }
}

async function deleteTask(id) {
  if (!confirm('Delete this task permanently?')) return;
  try {
    await api(`/api/tasks/${id}`, { method: 'DELETE' });
    toast('Task deleted');
    await loadStats();
    await loadCategoriesForFilter();
    await refreshList();
  } catch (e) {
    toast(e.message);
  }
}

function openEdit(task) {
  const f = els.editForm;
  f.elements.taskId.value = task.id;
  f.title.value = task.title;
  f.description.value = task.description || '';
  f.status.value = task.status;
  f.priority.value = task.priority;
  f.category.value = task.category;
  f.dueDate.value = task.dueDate || '';
  els.editModal.showModal();
}

els.editCancel.addEventListener('click', () => els.editModal.close());

els.editForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = els.editForm;
  const id = f.elements.taskId.value;
  const payload = {
    title: f.title.value,
    description: f.description.value || null,
    status: f.status.value,
    priority: f.priority.value,
    category: f.category.value || 'general',
    dueDate: f.dueDate.value || null,
  };
  try {
    await api(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    els.editModal.close();
    toast('Task updated');
    await loadStats();
    await loadCategoriesForFilter();
    await refreshList();
  } catch (e) {
    toast(e.message);
  }
});

els.taskForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const fd = new FormData(els.taskForm);
  const payload = {
    title: fd.get('title'),
    description: fd.get('description') || null,
    status: fd.get('status'),
    priority: fd.get('priority'),
    category: fd.get('category') || 'general',
    dueDate: fd.get('dueDate') || null,
  };
  try {
    await api('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
    els.taskForm.reset();
    const cat = els.taskForm.querySelector('[name="category"]');
    if (cat) cat.value = 'general';
    toast('Task added');
    await loadStats();
    await loadCategoriesForFilter();
    await refreshList();
  } catch (e) {
    toast(e.message);
  }
});

const scheduleRefresh = debounce(() => {
  refreshList();
}, 280);

[
  els.filterQ,
  els.filterStatus,
  els.filterPriority,
  els.filterCategory,
  els.sortField,
  els.sortOrder,
].forEach((el) => el.addEventListener('input', scheduleRefresh));

els.filterQ.addEventListener('change', scheduleRefresh);

els.btnClearCompleted.addEventListener('click', async () => {
  try {
    const tasks = await api(`/api/tasks?status=completed`);
    if (!tasks.length) {
      toast('No completed tasks to clear');
      return;
    }
    if (!confirm(`Delete all ${tasks.length} completed task(s)?`)) return;
    await Promise.all(tasks.map((t) => api(`/api/tasks/${t.id}`, { method: 'DELETE' })));
    toast('Completed tasks cleared');
    await loadStats();
    await loadCategoriesForFilter();
    await refreshList();
  } catch (e) {
    toast(e.message);
  }
});

initTheme();
loadStats();
loadCategoriesForFilter();
refreshList();
