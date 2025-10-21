// Listify - App To-Do List (vanilla JS)
// Estructura de datos en localStorage:
// {
//   lists: Array<{ id: string, name: string }>,
//   tasksByListId: Record<listId, Array<Task>>,
//   selectedListId: string | null,
//   theme: 'dark' | 'light'
// }
// Task:
// { id, title, description, dueDateISO|null, priority: 'high'|'medium'|'low', completed: boolean, reminder: 'none'|'daily'|'weekly', createdAtISO }

(function () {
  'use strict';

  // ----------------- Utilidades -----------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const storageKey = 'listify:data:v1';
  const welcomeKey = 'listify:welcome:seen';

  function generateId(prefix) {
    return `${prefix}_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`;
  }

  function readData() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      console.error('Error reading storage', e);
      return null;
    }
  }

  function writeData(data) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch (e) {
      console.error('Error writing storage', e);
    }
  }

  function ensureInitialData() {
    const existing = readData();
    if (existing) return existing;
    const listId = generateId('list');
    const data = {
      lists: [ { id: listId, name: 'General' } ],
      tasksByListId: { [listId]: [] },
      selectedListId: listId,
      theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    };
    writeData(data);
    return data;
  }

  function hasExistingData() {
    const data = readData();
    if (!data) return false;
    
    // Check if there are any tasks in any list
    const hasTasks = Object.values(data.tasksByListId || {}).some(tasks => 
      Array.isArray(tasks) && tasks.length > 0
    );
    
    return hasTasks;
  }

  function hasSeenWelcome() {
    return false; // Always show welcome screen
  }

  function markWelcomeSeen() {
    // No longer needed - welcome screen always shows
  }

  function showWelcomeScreen() {
    const welcomeScreen = $('#welcome-screen');
    if (welcomeScreen) {
      welcomeScreen.classList.remove('hidden');
      welcomeScreen.style.display = 'flex';
    }
  }

  function hideWelcomeScreen() {
    const welcomeScreen = $('#welcome-screen');
    if (welcomeScreen) {
      welcomeScreen.classList.add('hidden');
      // Remove from DOM after animation
      setTimeout(() => {
        if (welcomeScreen.parentNode) {
          welcomeScreen.parentNode.removeChild(welcomeScreen);
        }
      }, 500);
    }
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function compareAlpha(a, b, key) {
    return a[key].localeCompare(b[key], undefined, { sensitivity: 'base' });
  }

  function daysBetween(a, b) {
    const ms = 24 * 60 * 60 * 1000;
    const start = new Date(a);
    const end = new Date(b);
    return Math.floor((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / ms);
  }

  function isToday(iso) {
    if (!iso) return false;
    return daysBetween(new Date(), new Date(iso)) === 0;
  }

  function isWithinNextDays(iso, days) {
    if (!iso) return false;
    const diff = daysBetween(new Date(), new Date(iso));
    return diff >= 0 && diff <= days;
  }

  function isOverdue(iso) {
    if (!iso) return false;
    const d = new Date(iso);
    const today = new Date();
    // ignore time, compare dates
    return daysBetween(d, today) > 0;
  }

  function showToast(message) {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  function setTheme(theme) {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
    const icon = $('#theme-icon');
    if (icon) icon.textContent = theme === 'dark' ? '🌙' : '🌞';
  }

  // ----------------- Estado -----------------
  let state = ensureInitialData();
  setTheme(state.theme);

  // ----------------- Referencias DOM -----------------
  const welcomeScreen = $('#welcome-screen');
  const btnStartApp = $('#btn-start-app');
  
  const listsDrawer = $('#lists-drawer');
  const drawerOverlay = $('#drawer-overlay');
  const btnOpenLists = $('#btn-open-lists');
  const btnCloseLists = $('#btn-close-lists');
  const listsNav = $('#lists');
  const listSelector = $('#list-selector');
  const btnEditList = $('#btn-edit-list');
  const btnDeleteList = $('#btn-delete-list');
  const formCreateList = $('#form-create-list');
  const inputListName = $('#input-list-name');
  
  // List detail view elements
  const listDetailView = $('#list-detail-view');
  const tasksPanel = $('.tasks-panel');
  const btnBackToList = $('#btn-back-to-lists');
  const listDetailTitle = $('#list-detail-title');
  const btnEditListDetail = $('#btn-edit-list-detail');
  const btnDeleteListDetail = $('#btn-delete-list-detail');
  const listDetailTasks = $('#list-detail-tasks');
  const filterStatusDetail = $('#filter-status-detail');
  const filterPriorityDetail = $('#filter-priority-detail');
  const totalTasksEl = $('#total-tasks');
  const completedTasksEl = $('#completed-tasks');
  const pendingTasksEl = $('#pending-tasks');

  const formCreateTask = $('#form-create-task');
  const inputTaskTitle = $('#task-title');
  const inputTaskDesc = $('#task-desc');
  const inputTaskDue = $('#task-due');
  const inputTaskPriority = $('#task-priority');
  const inputTaskReminder = $('#task-reminder');
  const tasksUl = $('#tasks');

  const filterStatus = $('#filter-status');
  const filterPriority = $('#filter-priority');
  const filterDate = $('#filter-date');
  const sortBy = $('#sort-by');

  const taskTemplate = $('#task-item-template');

  // ----------------- Renderizado -----------------
  function renderLists() {
    // Drawer list items
    listsNav.innerHTML = '';
    state.lists.forEach((list) => {
      const item = document.createElement('div');
      item.className = 'list-item';
      item.innerHTML = `
        <span class="name">${list.name}</span>
        <span class="actions">
          <button class="icon-btn" data-action="select" data-id="${list.id}">Abrir</button>
          <button class="icon-btn" data-action="rename" data-id="${list.id}">✎</button>
          <button class="icon-btn danger" data-action="delete" data-id="${list.id}">🗑</button>
        </span>
      `;
      listsNav.appendChild(item);
    });

    // Top selector
    listSelector.innerHTML = '';
    state.lists.forEach((list) => {
      const opt = document.createElement('option');
      opt.value = list.id;
      opt.textContent = list.name;
      listSelector.appendChild(opt);
    });
    listSelector.value = state.selectedListId || (state.lists[0] && state.lists[0].id) || '';
  }

  function renderTasks() {
    const listId = state.selectedListId;
    const tasks = state.tasksByListId[listId] || [];

    // Apply filters
    let filtered = tasks.slice();
    if (filterStatus.value !== 'all') {
      const wantCompleted = filterStatus.value === 'completed';
      filtered = filtered.filter(t => t.completed === wantCompleted);
    }
    if (filterPriority.value !== 'all') {
      filtered = filtered.filter(t => t.priority === filterPriority.value);
    }
    if (filterDate.value !== 'all') {
      filtered = filtered.filter(t => {
        if (!t.dueDateISO) return false;
        if (filterDate.value === 'overdue') return isOverdue(t.dueDateISO);
        if (filterDate.value === 'today') return isToday(t.dueDateISO);
        if (filterDate.value === 'week') return isWithinNextDays(t.dueDateISO, 7);
        return true;
      });
    }

    // Sorting
    const sort = sortBy.value;
    filtered.sort((a, b) => {
      switch (sort) {
        case 'dueDateAsc':
          return (a.dueDateISO || '').localeCompare(b.dueDateISO || '');
        case 'dueDateDesc':
          return (b.dueDateISO || '').localeCompare(a.dueDateISO || '');
        case 'alphaAsc':
          return compareAlpha(a, b, 'title');
        case 'alphaDesc':
          return compareAlpha(b, a, 'title');
        default:
          return 0;
      }
    });

    // Render
    tasksUl.innerHTML = '';
    filtered.forEach((task) => {
      const li = taskTemplate.content.firstElementChild.cloneNode(true);
      li.dataset.id = task.id;
      li.classList.toggle('completed', !!task.completed);
      // checkbox
      const checkbox = $('.task-complete', li);
      checkbox.checked = !!task.completed;
      // title
      $('.task-title-text', li).textContent = task.title;
      // priority badge
      const badge = $('.task-priority-badge', li);
      badge.textContent = task.priority === 'high' ? 'Alta' : task.priority === 'low' ? 'Baja' : 'Media';
      badge.className = `task-priority-badge priority-${task.priority}`;
      // desc
      $('.task-desc', li).textContent = task.description || '';
      // due
      const dueEl = $('.task-due', li);
      if (task.dueDateISO) {
        const overdue = isOverdue(task.dueDateISO);
        const soon = !overdue && isWithinNextDays(task.dueDateISO, 2);
        dueEl.textContent = `Vence: ${formatDate(task.dueDateISO)}`;
        dueEl.className = `task-due ${overdue ? 'overdue' : soon ? 'due-soon' : ''}`;
      } else {
        dueEl.textContent = '';
        dueEl.className = 'task-due';
      }
      // reminder
      const rem = $('.task-reminder', li);
      rem.textContent = task.reminder !== 'none' ? `Recordatorio: ${task.reminder === 'daily' ? 'Diario' : 'Semanal'}` : '';

      tasksUl.appendChild(li);
    });
  }

  // ----------------- List Detail View Functions -----------------
  function showListDetail(listId) {
    const list = state.lists.find(l => l.id === listId);
    if (!list) return;
    
    // Update title
    listDetailTitle.textContent = list.name;
    
    // Hide main tasks panel and show detail view
    tasksPanel.style.display = 'none';
    listDetailView.style.display = 'block';
    
    // Render tasks for this specific list
    renderListDetailTasks(listId);
    
    // Update stats
    updateListDetailStats(listId);
  }

  function hideListDetail() {
    listDetailView.style.display = 'none';
    tasksPanel.style.display = 'block';
  }

  function renderListDetailTasks(listId) {
    const tasks = state.tasksByListId[listId] || [];
    
    // Apply filters
    let filtered = tasks.slice();
    if (filterStatusDetail.value !== 'all') {
      const wantCompleted = filterStatusDetail.value === 'completed';
      filtered = filtered.filter(t => t.completed === wantCompleted);
    }
    if (filterPriorityDetail.value !== 'all') {
      filtered = filtered.filter(t => t.priority === filterPriorityDetail.value);
    }

    // Render tasks
    listDetailTasks.innerHTML = '';
    filtered.forEach((task) => {
      const taskEl = document.createElement('div');
      taskEl.className = 'list-detail-task-item';
      taskEl.dataset.id = task.id;
      if (task.completed) taskEl.classList.add('completed');
      
      taskEl.innerHTML = `
        <div class="checkbox">
          <input type="checkbox" class="task-complete" ${task.completed ? 'checked' : ''} />
        </div>
        <div class="list-detail-task-content">
          <div class="list-detail-task-title">
            <span class="task-title-text">${task.title}</span>
            <span class="task-priority-badge priority-${task.priority}">
              ${task.priority === 'high' ? 'Alta' : task.priority === 'low' ? 'Baja' : 'Media'}
            </span>
          </div>
          ${task.description ? `<div class="list-detail-task-desc">${task.description}</div>` : ''}
          <div class="list-detail-task-meta">
            ${task.dueDateISO ? `<span class="task-due ${isOverdue(task.dueDateISO) ? 'overdue' : isWithinNextDays(task.dueDateISO, 2) ? 'due-soon' : ''}">Vence: ${formatDate(task.dueDateISO)}</span>` : ''}
            ${task.reminder !== 'none' ? `<span class="task-reminder">Recordatorio: ${task.reminder === 'daily' ? 'Diario' : 'Semanal'}</span>` : ''}
          </div>
        </div>
        <div class="list-detail-task-actions">
          <button class="icon-btn" data-action="edit" title="Editar">✎</button>
          <button class="icon-btn danger" data-action="delete" title="Eliminar">🗑</button>
        </div>
      `;
      
      listDetailTasks.appendChild(taskEl);
    });
  }

  function updateListDetailStats(listId) {
    const tasks = state.tasksByListId[listId] || [];
    const completed = tasks.filter(t => t.completed).length;
    const pending = tasks.length - completed;
    
    totalTasksEl.textContent = tasks.length;
    completedTasksEl.textContent = completed;
    pendingTasksEl.textContent = pending;
  }

  function syncAndRender() {
    writeData(state);
    renderLists();
    renderTasks();
  }

  // ----------------- Listas (CRUD) -----------------
  formCreateList.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (inputListName.value || '').trim();
    if (!name) return;
    const id = generateId('list');
    state.lists.push({ id, name });
    state.tasksByListId[id] = [];
    state.selectedListId = id;
    inputListName.value = '';
    showToast('Lista creada');
    syncAndRender();
  });

  listsNav.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.getAttribute('data-id');
    const action = btn.getAttribute('data-action');
    if (!id || !action) return;
    const list = state.lists.find(l => l.id === id);
    if (!list) return;
    if (action === 'select') {
      showListDetail(id);
      showToast(`Lista: ${list.name}`);
      if (!isDesktop()) {
        closeDrawer();
      }
    } else if (action === 'rename') {
      const newName = prompt('Nuevo nombre de la lista:', list.name);
      if (newName && newName.trim()) {
        list.name = newName.trim();
        showToast('Lista renombrada');
        syncAndRender();
      }
    } else if (action === 'delete') {
      if (!confirm('¿Eliminar esta lista y todas sus tareas?')) return;
      // prevent deleting last list
      if (state.lists.length === 1) { showToast('Debe existir al menos una lista'); return; }
      state.lists = state.lists.filter(l => l.id !== id);
      delete state.tasksByListId[id];
      if (state.selectedListId === id) {
        state.selectedListId = state.lists[0]?.id || null;
      }
      showToast('Lista eliminada');
      hideListDetail();
      syncAndRender();
    }
  });

  listSelector.addEventListener('change', () => {
    state.selectedListId = listSelector.value;
    syncAndRender();
  });

  btnEditList.addEventListener('click', () => {
    const current = state.lists.find(l => l.id === state.selectedListId);
    if (!current) return;
    const newName = prompt('Nuevo nombre de la lista:', current.name);
    if (newName && newName.trim()) {
      current.name = newName.trim();
      showToast('Lista renombrada');
      syncAndRender();
    }
  });

  btnDeleteList.addEventListener('click', () => {
    const id = state.selectedListId;
    const list = state.lists.find(l => l.id === id);
    if (!list) return;
    if (!confirm(`¿Eliminar la lista "${list.name}" y todas sus tareas?`)) return;
    if (state.lists.length === 1) { showToast('Debe existir al menos una lista'); return; }
    state.lists = state.lists.filter(l => l.id !== id);
    delete state.tasksByListId[id];
    state.selectedListId = state.lists[0]?.id || null;
    showToast('Lista eliminada');
    syncAndRender();
  });

  // ----------------- Drawer functionality -----------------
  function isDesktop() {
    return window.innerWidth >= 900;
  }

  function openDrawer() {
    if (isDesktop()) return; // Don't open drawer on desktop
    listsDrawer.classList.add('open');
    drawerOverlay.classList.add('open');
    btnOpenLists.classList.add('rotated');
    document.body.style.overflow = 'hidden'; // Prevent background scrolling
  }

  function closeDrawer() {
    if (isDesktop()) return; // Don't close drawer on desktop
    listsDrawer.classList.remove('open');
    drawerOverlay.classList.remove('open');
    btnOpenLists.classList.remove('rotated');
    document.body.style.overflow = ''; // Restore scrolling
  }

  function toggleDrawer() {
    if (isDesktop()) return; // Don't toggle on desktop
    if (listsDrawer.classList.contains('open')) {
      closeDrawer();
    } else {
      openDrawer();
    }
  }

  function handleResponsiveChange() {
    if (isDesktop()) {
      // Desktop: ensure drawer is always open and remove mobile classes
      listsDrawer.classList.remove('open');
      drawerOverlay.classList.remove('open');
      btnOpenLists.classList.remove('rotated');
      document.body.style.overflow = '';
    } else {
      // Mobile/Tablet: ensure drawer starts closed
      closeDrawer();
    }
  }

  // Drawer event listeners (only for mobile/tablet)
  btnOpenLists.addEventListener('click', toggleDrawer);
  btnCloseLists.addEventListener('click', closeDrawer);
  
  // Close drawer when clicking overlay (mobile only)
  drawerOverlay.addEventListener('click', closeDrawer);
  
  // Close drawer when selecting a list (mobile only)
  listsNav.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action="select"]');
    if (btn && !isDesktop()) {
      closeDrawer();
    }
  });

  // Handle window resize
  window.addEventListener('resize', handleResponsiveChange);
  
  // Initialize responsive behavior
  handleResponsiveChange();

  // ----------------- Tareas (CRUD) -----------------
  formCreateTask.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (inputTaskTitle.value || '').trim();
    if (!title) return;
    const t = {
      id: generateId('task'),
      title,
      description: (inputTaskDesc.value || '').trim(),
      dueDateISO: inputTaskDue.value ? new Date(inputTaskDue.value).toISOString() : null,
      priority: inputTaskPriority.value,
      completed: false,
      reminder: inputTaskReminder.value,
      createdAtISO: new Date().toISOString()
    };
    const listId = state.selectedListId;
    state.tasksByListId[listId].push(t);
    inputTaskTitle.value = '';
    inputTaskDesc.value = '';
    inputTaskDue.value = '';
    inputTaskPriority.value = 'medium';
    inputTaskReminder.value = 'none';
    showToast('Tarea agregada');
    syncAndRender();
  });

  tasksUl.addEventListener('click', (e) => {
    const li = e.target.closest('li.task-item');
    if (!li) return;
    const listId = state.selectedListId;
    const tasks = state.tasksByListId[listId];
    const idx = tasks.findIndex(t => t.id === li.dataset.id);
    if (idx === -1) return;

    // checkbox toggle
    if (e.target.matches('input.task-complete')) {
      tasks[idx].completed = e.target.checked;
      showToast(e.target.checked ? 'Tarea completada' : 'Tarea marcada como pendiente');
      syncAndRender();
      return;
    }

    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'delete') {
      if (!confirm('¿Eliminar esta tarea?')) return;
      tasks.splice(idx, 1);
      showToast('Tarea eliminada');
      syncAndRender();
    } else if (action === 'edit') {
      const t = tasks[idx];
      const newTitle = prompt('Título', t.title) || t.title;
      const newDesc = prompt('Descripción', t.description || '') ?? t.description;
      const newDue = prompt('Fecha límite (YYYY-MM-DD, vacío para ninguna)', t.dueDateISO ? t.dueDateISO.slice(0,10) : '');
      const newPriority = prompt('Prioridad (high, medium, low)', t.priority) || t.priority;
      const newReminder = prompt('Recordatorio (none, daily, weekly)', t.reminder) || t.reminder;
      t.title = newTitle.trim() || t.title;
      t.description = (newDesc || '').trim();
      t.dueDateISO = newDue ? new Date(newDue).toISOString() : null;
      t.priority = ['high','medium','low'].includes(newPriority) ? newPriority : t.priority;
      t.reminder = ['none','daily','weekly'].includes(newReminder) ? newReminder : t.reminder;
      showToast('Tarea actualizada');
      syncAndRender();
    }
  });

  // Filters & sorting
  [filterStatus, filterPriority, filterDate, sortBy].forEach(el => {
    el.addEventListener('change', renderTasks);
  });

  // ----------------- Recordatorios (simulados) -----------------
  function checkReminders() {
    const now = new Date();
    const listId = state.selectedListId;
    const tasks = state.tasksByListId[listId] || [];
    tasks.forEach(t => {
      if (t.completed) return;
      if (t.dueDateISO && isWithinNextDays(t.dueDateISO, 1)) {
        // alerta cuando está próxima a vencer
        console.log('Recordatorio vencimiento próximo:', t.title);
      }
      if (t.reminder === 'daily') {
        if (now.getHours() === 9 && now.getMinutes() === 0) {
          console.log('Recordatorio diario:', t.title);
        }
      } else if (t.reminder === 'weekly') {
        if (now.getDay() === 1 && now.getHours() === 9 && now.getMinutes() === 0) {
          console.log('Recordatorio semanal:', t.title);
        }
      }
    });
  }

  setInterval(checkReminders, 60 * 1000); // revisar cada minuto

  // Mostrar un aviso visual cuando hay tareas próximas a vencer
  function notifyDueSoonOnLoad() {
    const listId = state.selectedListId;
    const tasks = state.tasksByListId[listId] || [];
    const soon = tasks.filter(t => !t.completed && t.dueDateISO && isWithinNextDays(t.dueDateISO, 1));
    if (soon.length > 0) {
      showToast(`Tareas próximas a vencer: ${soon.length}`);
    }
  }

  // ----------------- Tema -----------------
  $('#btn-theme').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    setTheme(state.theme);
    writeData(state);
  });

  // ----------------- Pantalla de bienvenida -----------------
  btnStartApp.addEventListener('click', () => {
    hideWelcomeScreen();
    showToast('¡Bienvenido a Listify! Comienza creando tu primera tarea.');
  });

  // ----------------- List Detail View Event Listeners -----------------
  btnBackToList.addEventListener('click', () => {
    hideListDetail();
    showToast('Volviendo a la vista principal');
  });

  btnEditListDetail.addEventListener('click', () => {
    const currentList = state.lists.find(l => l.id === state.selectedListId);
    if (!currentList) return;
    const newName = prompt('Nuevo nombre de la lista:', currentList.name);
    if (newName && newName.trim()) {
      currentList.name = newName.trim();
      listDetailTitle.textContent = newName.trim();
      showToast('Lista renombrada');
      syncAndRender();
    }
  });

  btnDeleteListDetail.addEventListener('click', () => {
    const currentList = state.lists.find(l => l.id === state.selectedListId);
    if (!currentList) return;
    if (!confirm(`¿Eliminar la lista "${currentList.name}" y todas sus tareas?`)) return;
    if (state.lists.length === 1) { showToast('Debe existir al menos una lista'); return; }
    state.lists = state.lists.filter(l => l.id !== state.selectedListId);
    delete state.tasksByListId[state.selectedListId];
    state.selectedListId = state.lists[0]?.id || null;
    showToast('Lista eliminada');
    hideListDetail();
    syncAndRender();
  });

  // Filter change listeners for detail view
  filterStatusDetail.addEventListener('change', () => {
    renderListDetailTasks(state.selectedListId);
  });

  filterPriorityDetail.addEventListener('change', () => {
    renderListDetailTasks(state.selectedListId);
  });

  // Task interactions in detail view
  listDetailTasks.addEventListener('click', (e) => {
    const taskEl = e.target.closest('.list-detail-task-item');
    if (!taskEl) return;
    const taskId = taskEl.dataset.id;
    const listId = state.selectedListId;
    const tasks = state.tasksByListId[listId];
    const taskIndex = tasks.findIndex(t => t.id === taskId);
    if (taskIndex === -1) return;

    // Checkbox toggle
    if (e.target.matches('input.task-complete')) {
      tasks[taskIndex].completed = e.target.checked;
      showToast(e.target.checked ? 'Tarea completada' : 'Tarea marcada como pendiente');
      renderListDetailTasks(listId);
      updateListDetailStats(listId);
      syncAndRender();
      return;
    }

    // Edit/Delete buttons
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'delete') {
      if (!confirm('¿Eliminar esta tarea?')) return;
      tasks.splice(taskIndex, 1);
      showToast('Tarea eliminada');
      renderListDetailTasks(listId);
      updateListDetailStats(listId);
      syncAndRender();
    } else if (action === 'edit') {
      const t = tasks[taskIndex];
      const newTitle = prompt('Título', t.title) || t.title;
      const newDesc = prompt('Descripción', t.description || '') ?? t.description;
      const newDue = prompt('Fecha límite (YYYY-MM-DD, vacío para ninguna)', t.dueDateISO ? t.dueDateISO.slice(0,10) : '');
      const newPriority = prompt('Prioridad (high, medium, low)', t.priority) || t.priority;
      const newReminder = prompt('Recordatorio (none, daily, weekly)', t.reminder) || t.reminder;
      t.title = newTitle.trim() || t.title;
      t.description = (newDesc || '').trim();
      t.dueDateISO = newDue ? new Date(newDue).toISOString() : null;
      t.priority = ['high','medium','low'].includes(newPriority) ? newPriority : t.priority;
      t.reminder = ['none','daily','weekly'].includes(newReminder) ? newReminder : t.reminder;
      showToast('Tarea actualizada');
      renderListDetailTasks(listId);
      syncAndRender();
    }
  });

  // ----------------- Inicio -----------------
  // Always show welcome screen on page load
  showWelcomeScreen();

  renderLists();
  renderTasks();
  notifyDueSoonOnLoad();
})();


