(function () {
  'use strict';

  const { utils, dates, storage, notifications, render } = window.TaskApp;

  const VIEW_TITLES = {
    all: 'Inbox',
    active: 'Not Done',
    done: 'Completed Tasks',
    today: 'Today',
    upcoming: 'Upcoming',
    overdue: 'Overdue'
  };

  let tasks = [];
  let customTags = [];
  let nextId = 1;
  let currentFilter = 'all';
  let currentTagFilter = 'all';
  let remindersEnabled = false;
  let newTaskTags = [];
  let editingTaskId = null;
  let editingTags = [];

  // DOM References
  const els = {
    searchInput: document.getElementById('search-input'),
    viewTitle: document.getElementById('view-title'),
    stats: document.getElementById('stats'),
    categoryBar: document.getElementById('category-filter-bar'),
    taskList: document.getElementById('task-list'),
    emptyState: document.getElementById('empty-state'),
    addTrigger: document.getElementById('add-trigger'),
    inputArea: document.getElementById('input-area'),
    taskInput: document.getElementById('task-input'),
    taskDueDate: document.getElementById('task-due-date'),
    taskDueTime: document.getElementById('task-due-time'),
    taskPriority: document.getElementById('task-priority'),
    taskRecurrence: document.getElementById('task-recurrence'),
    taskNoteInput: document.getElementById('task-note-input'),
    newTagChips: document.getElementById('new-tag-chips'),
    newCustomTag: document.getElementById('new-custom-tag'),
    addNewTagBtn: document.getElementById('add-new-tag-btn'),
    cancelAddBtn: document.getElementById('cancel-add-btn'),
    confirmAddBtn: document.getElementById('confirm-add-btn'),
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    topbarAddBtn: document.getElementById('topbar-add-btn'),
    remindersToggleBtn: document.getElementById('reminders-toggle-btn'),
    settingsBtn: document.getElementById('settings-btn'),
    // Task Modal
    taskModal: document.getElementById('task-modal'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    modalSaveBtn: document.getElementById('modal-save-btn'),
    modalDeleteBtn: document.getElementById('modal-delete-btn'),
    editTaskText: document.getElementById('edit-task-text'),
    editTaskDate: document.getElementById('edit-task-date'),
    editTaskTime: document.getElementById('edit-task-time'),
    editTaskPriority: document.getElementById('edit-task-priority'),
    editTaskRecurrence: document.getElementById('edit-task-recurrence'),
    editTagChips: document.getElementById('edit-tag-chips'),
    editCustomTag: document.getElementById('edit-custom-tag'),
    addEditTagBtn: document.getElementById('add-edit-tag-btn'),
    editTaskNote: document.getElementById('edit-task-note'),
    editNotePreview: document.getElementById('edit-note-preview'),
    noteTabWrite: document.getElementById('note-tab-write'),
    noteTabPreview: document.getElementById('note-tab-preview'),
    modalSubtaskProgress: document.getElementById('modal-subtask-progress'),
    modalSubtaskBar: document.getElementById('modal-subtask-bar'),
    modalSubtaskList: document.getElementById('modal-subtask-list'),
    newSubtaskInput: document.getElementById('new-subtask-input'),
    addSubtaskBtn: document.getElementById('add-subtask-btn'),
    // Settings Dialog
    settingsDialog: document.getElementById('settings-dialog'),
    settingsCloseBtn: document.getElementById('settings-close-btn'),
    settingsRemindersToggle: document.getElementById('settings-reminders-toggle'),
    notificationStatusText: document.getElementById('notification-status-text'),
    testNotificationBtn: document.getElementById('test-notification-btn'),
    exportJsonBtn: document.getElementById('export-json-btn'),
    importJsonBtn: document.getElementById('import-json-btn'),
    importJsonInput: document.getElementById('import-json-input')
  };

  function recomputeNextId() {
    nextId = tasks.length
      ? Math.max(...tasks.map((t) => Number(t.id) || 0)) + 1
      : 1;
  }

  function persistAndRender() {
    storage.saveTasks(tasks);
    storage.saveCustomTags(customTags);
    renderApp();
  }

  function updateSidebarCounts(counts) {
    document.getElementById('count-all').textContent = counts.all;
    document.getElementById('count-active').textContent = counts.active;
    document.getElementById('count-done').textContent = counts.done;
    document.getElementById('count-today').textContent = counts.today;
    document.getElementById('count-upcoming').textContent = counts.upcoming;

    const overdueCountEl = document.getElementById('count-overdue');
    overdueCountEl.textContent = counts.overdue;
    overdueCountEl.classList.toggle('has-alert', counts.overdue > 0);
  }

  function renderApp() {
    const now = new Date();
    const counts = render.computeCounts(tasks, now);
    updateSidebarCounts(counts);

    render.renderCategoryBar(els.categoryBar, tasks, customTags, currentTagFilter);

    const searchQuery = els.searchInput.value;
    const filtered = render.filterTasks(tasks, {
      filter: currentFilter,
      tagFilter: currentTagFilter,
      searchQuery,
      now
    });

    els.stats.textContent = `${filtered.length} ${filtered.length === 1 ? 'Task' : 'Tasks'}`;
    render.renderTaskList(els.taskList, els.emptyState, filtered, searchQuery, now);

    const allTags = render.collectAllTags(tasks, customTags);
    render.renderTagChips(els.newTagChips, allTags, newTaskTags);
  }

  function setFilter(filterType) {
    if (!VIEW_TITLES[filterType]) return;
    currentFilter = filterType;

    document.querySelectorAll('.nav-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.filter === filterType);
    });

    els.viewTitle.textContent = VIEW_TITLES[filterType];

    const showAddTrigger = filterType !== 'done' && els.inputArea.style.display !== 'block';
    els.addTrigger.style.display = showAddTrigger ? 'flex' : 'none';

    renderApp();
  }

  function showInput() {
    els.inputArea.style.display = 'block';
    els.addTrigger.style.display = 'none';
    const allTags = render.collectAllTags(tasks, customTags);
    render.renderTagChips(els.newTagChips, allTags, newTaskTags);
    els.taskInput.focus();
  }

  function hideInput() {
    els.inputArea.style.display = 'none';
    els.addTrigger.style.display = currentFilter !== 'done' ? 'flex' : 'none';
    els.taskInput.value = '';
    els.taskDueDate.value = '';
    els.taskDueTime.value = '';
    els.taskPriority.value = 'low';
    els.taskRecurrence.value = 'none';
    els.taskNoteInput.value = '';
    els.newCustomTag.value = '';
    newTaskTags = [];
  }

  function addTagToSelection(rawTag, targetList) {
    const cleaned = utils.normalizeTag(rawTag);
    if (!cleaned) return false;

    const lower = cleaned.toLowerCase();
    const existsInCustom = customTags.some((t) => t.toLowerCase() === lower);
    const existsInPresets = utils.PRESET_TAGS.some((t) => t.toLowerCase() === lower);
    if (!existsInCustom && !existsInPresets) {
      customTags.push(cleaned);
      storage.saveCustomTags(customTags);
    }

    if (!targetList.some((t) => t.toLowerCase() === lower)) {
      targetList.push(cleaned);
    }
    return true;
  }

  function toggleTagInSelection(tag, targetList) {
    const idx = targetList.findIndex((t) => t.toLowerCase() === tag.toLowerCase());
    if (idx >= 0) {
      targetList.splice(idx, 1);
    } else {
      targetList.push(tag);
    }
  }

  function addTask() {
    const text = els.taskInput.value.trim();
    if (!text) {
      els.taskInput.focus();
      return;
    }

    const dueDate = dates.combineDueDate(els.taskDueDate.value, els.taskDueTime.value);
    const newTask = storage.normalizeTask(
      {
        id: nextId++,
        text,
        date: utils.formatCreatedDate(),
        dueDate,
        priority: els.taskPriority.value,
        done: false,
        tags: [...newTaskTags],
        note: els.taskNoteInput.value.trim(),
        subtasks: [],
        recurrence: els.taskRecurrence.value,
        notified: false,
        recurrenceSpawned: false
      },
      nextId
    );

    tasks.push(newTask);
    hideInput();
    persistAndRender();
    notifications.showToast('Task added.');

    notifications.checkDueTaskReminders(tasks, {
      enabled: remindersEnabled,
      onTaskNotified: () => storage.saveTasks(tasks)
    });
  }

  function toggleTask(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    task.done = !task.done;

    // Spawn next occurrence when completing a recurring task for the first time
    if (task.done && task.recurrence && task.recurrence !== 'none' && !task.recurrenceSpawned) {
      const nextDueDate = dates.computeNextDueDate(task.dueDate, task.recurrence);
      const nextSubtasks = (task.subtasks || []).map((sub, idx) => ({
        id: `${Date.now()}-${idx}`,
        text: sub.text,
        done: false
      }));

      const nextTask = storage.normalizeTask(
        {
          id: nextId++,
          text: task.text,
          date: utils.formatCreatedDate(),
          dueDate: nextDueDate,
          priority: task.priority,
          done: false,
          tags: [...(task.tags || [])],
          note: task.note,
          subtasks: nextSubtasks,
          recurrence: task.recurrence,
          notified: false,
          recurrenceSpawned: false
        },
        nextId
      );

      task.recurrenceSpawned = true;
      tasks.push(nextTask);
      const formatted = nextDueDate ? ` (${dates.formatDueLabel(nextDueDate)})` : '';
      notifications.showToast(`Next ${task.recurrence} occurrence created${formatted}.`);
    }

    persistAndRender();
  }

  function deleteTask(id) {
    tasks = tasks.filter((t) => t.id !== id);
    if (editingTaskId === id && els.taskModal.open) {
      els.taskModal.close();
    }
    persistAndRender();
    notifications.showToast('Task deleted.');
  }

  function setNoteMode(mode) {
    const isPreview = mode === 'preview';
    els.noteTabWrite.classList.toggle('active', !isPreview);
    els.noteTabWrite.setAttribute('aria-selected', String(!isPreview));
    els.noteTabPreview.classList.toggle('active', isPreview);
    els.noteTabPreview.setAttribute('aria-selected', String(isPreview));

    els.editTaskNote.hidden = isPreview;
    els.editNotePreview.hidden = !isPreview;
    if (isPreview) {
      els.editNotePreview.innerHTML = utils.renderMarkdownLite(els.editTaskNote.value);
    }
  }

  function openTaskModal(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    editingTaskId = id;
    editingTags = [...(task.tags || [])];

    const { date, time } = dates.splitDueDate(task.dueDate);
    els.editTaskText.value = task.text;
    els.editTaskDate.value = date;
    els.editTaskTime.value = time;
    els.editTaskPriority.value = task.priority;
    els.editTaskRecurrence.value = task.recurrence || 'none';
    els.editTaskNote.value = task.note || '';
    els.editCustomTag.value = '';
    els.newSubtaskInput.value = '';

    setNoteMode('write');

    const allTags = render.collectAllTags(tasks, customTags);
    render.renderTagChips(els.editTagChips, allTags, editingTags);
    render.renderSubtaskList(
      els.modalSubtaskList,
      els.modalSubtaskProgress,
      els.modalSubtaskBar,
      task.subtasks || []
    );

    els.taskModal.showModal();
  }

  function saveTaskModal() {
    if (editingTaskId === null) return;
    const task = tasks.find((t) => t.id === editingTaskId);
    if (!task) return;

    const newText = els.editTaskText.value.trim();
    if (!newText) {
      els.editTaskText.focus();
      return;
    }

    const newDueDate = dates.combineDueDate(els.editTaskDate.value, els.editTaskTime.value);
    if (newDueDate !== task.dueDate) {
      task.notified = false;
    }

    task.text = newText;
    task.dueDate = newDueDate;
    task.priority = els.editTaskPriority.value;
    task.recurrence = els.editTaskRecurrence.value;
    task.tags = [...editingTags];
    task.note = els.editTaskNote.value;

    els.taskModal.close();
    persistAndRender();
    notifications.showToast('Task updated.');
  }

  function addSubtaskInModal() {
    if (editingTaskId === null) return;
    const task = tasks.find((t) => t.id === editingTaskId);
    if (!task) return;

    const text = els.newSubtaskInput.value.trim();
    if (!text) return;

    task.subtasks = task.subtasks || [];
    task.subtasks.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      done: false
    });

    els.newSubtaskInput.value = '';
    render.renderSubtaskList(
      els.modalSubtaskList,
      els.modalSubtaskProgress,
      els.modalSubtaskBar,
      task.subtasks
    );
    persistAndRender();
  }

  function toggleDarkMode() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    storage.saveSetting(storage.STORAGE_KEYS.darkMode, isDark);
    updateThemeIcon(isDark);
  }

  function updateThemeIcon(isDark) {
    const icon = els.themeToggleBtn.querySelector('i');
    if (icon) {
      icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }
  }

  function updateRemindersUI() {
    const permission = notifications.getPermissionState();
    const isActive = remindersEnabled && permission === 'granted';

    els.remindersToggleBtn.classList.toggle('is-active', isActive);
    els.remindersToggleBtn.setAttribute('aria-pressed', String(isActive));
    const icon = els.remindersToggleBtn.querySelector('i');
    if (icon) {
      icon.className = isActive ? 'fa-solid fa-bell' : 'fa-regular fa-bell';
    }

    els.settingsRemindersToggle.checked = isActive;

    if (permission === 'unsupported') {
      els.notificationStatusText.textContent = 'Browser notifications are not supported in this browser.';
    } else if (permission === 'denied') {
      els.notificationStatusText.textContent = 'Notifications are blocked by your browser site settings.';
    } else if (isActive) {
      els.notificationStatusText.textContent = 'Active: checking tasks every minute while this tab stays open.';
    } else {
      els.notificationStatusText.textContent = 'Notify when tasks are due soon or due now while this tab is open.';
    }
  }

  async function setRemindersEnabled(shouldEnable) {
    if (!shouldEnable) {
      remindersEnabled = false;
      storage.saveSetting(storage.STORAGE_KEYS.remindersEnabled, false);
      updateRemindersUI();
      notifications.showToast('Due reminders paused.');
      return;
    }

    const permission = await notifications.requestPermission();
    if (permission === 'granted') {
      remindersEnabled = true;
      storage.saveSetting(storage.STORAGE_KEYS.remindersEnabled, true);
      updateRemindersUI();
      notifications.showToast('Due reminders enabled.');
      notifications.checkDueTaskReminders(tasks, {
        enabled: true,
        onTaskNotified: () => storage.saveTasks(tasks)
      });
    } else {
      remindersEnabled = false;
      storage.saveSetting(storage.STORAGE_KEYS.remindersEnabled, false);
      updateRemindersUI();
      const msg = permission === 'unsupported'
        ? 'Browser notifications are unsupported here.'
        : 'Notification permission was denied.';
      notifications.showToast(msg);
    }
  }

  function exportTasksJson() {
    const payload = storage.buildExportPayload(tasks, customTags);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `my-todo-list-backup-${dates.toLocalDateKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    notifications.showToast(`Exported ${payload.tasks.length} tasks.`);
  }

  async function importTasksJson(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const { tasks: importedTasks, customTags: importedTags } = storage.parseImportPayload(text, tasks);

      if (importedTasks.length === 0) {
        notifications.showToast('No valid tasks found in the selected file.');
        return;
      }

      tasks = tasks.concat(importedTasks);
      for (const tag of importedTags) {
        if (!customTags.some((t) => t.toLowerCase() === tag.toLowerCase()) &&
            !utils.PRESET_TAGS.some((t) => t.toLowerCase() === tag.toLowerCase())) {
          customTags.push(tag);
        }
      }

      recomputeNextId();
      persistAndRender();
      notifications.showToast(`Imported ${importedTasks.length} tasks.`);
    } catch (err) {
      notifications.showToast(err.message || 'Could not import JSON file.');
    } finally {
      els.importJsonInput.value = '';
    }
  }

  function setupDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) {
          dialog.close();
        }
        pressedOutside = false;
      });
    }
  }

  function bindEvents() {
    // Sidebar views
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => setFilter(btn.dataset.filter));
    });

    // Live search
    els.searchInput.addEventListener('input', () => renderApp());

    // Category filter bar
    els.categoryBar.addEventListener('click', (e) => {
      const pill = e.target.closest('.cat-pill');
      if (!pill) return;
      currentTagFilter = pill.dataset.tag || 'all';
      renderApp();
    });

    // New task controls
    els.addTrigger.addEventListener('click', showInput);
    els.topbarAddBtn.addEventListener('click', showInput);
    els.cancelAddBtn.addEventListener('click', hideInput);
    els.confirmAddBtn.addEventListener('click', addTask);

    els.taskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTask();
      }
    });

    // New task tag chips & custom tag
    els.newTagChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.tag-chip');
      if (!chip) return;
      toggleTagInSelection(chip.dataset.tag, newTaskTags);
      const allTags = render.collectAllTags(tasks, customTags);
      render.renderTagChips(els.newTagChips, allTags, newTaskTags);
    });

    const handleAddNewTag = () => {
      if (addTagToSelection(els.newCustomTag.value, newTaskTags)) {
        els.newCustomTag.value = '';
        const allTags = render.collectAllTags(tasks, customTags);
        render.renderTagChips(els.newTagChips, allTags, newTaskTags);
        render.renderCategoryBar(els.categoryBar, tasks, customTags, currentTagFilter);
      }
    };
    els.addNewTagBtn.addEventListener('click', handleAddNewTag);
    els.newCustomTag.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddNewTag();
      }
    });

    // Task list event delegation
    els.taskList.addEventListener('change', (e) => {
      if (!e.target.classList.contains('task-checkbox')) return;
      const item = e.target.closest('.task-item');
      if (item) toggleTask(Number(item.dataset.id));
    });

    els.taskList.addEventListener('click', (e) => {
      const item = e.target.closest('.task-item');
      if (!item) return;
      const id = Number(item.dataset.id);

      if (e.target.closest('.delete-btn')) {
        deleteTask(id);
        return;
      }
      if (e.target.closest('.edit-btn') || e.target.closest('.task-body')) {
        openTaskModal(id);
      }
    });

    els.taskList.addEventListener('keydown', (e) => {
      const body = e.target.closest('.task-body');
      if (!body) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const item = body.closest('.task-item');
        if (item) openTaskModal(Number(item.dataset.id));
      }
    });

    // Task Details Modal
    els.modalCloseBtn.addEventListener('click', () => els.taskModal.close());
    els.modalCancelBtn.addEventListener('click', () => els.taskModal.close());
    els.modalSaveBtn.addEventListener('click', saveTaskModal);
    els.modalDeleteBtn.addEventListener('click', () => {
      if (editingTaskId !== null) deleteTask(editingTaskId);
    });
    els.taskModal.addEventListener('close', () => {
      editingTaskId = null;
      els.taskModal.returnValue = '';
    });

    els.noteTabWrite.addEventListener('click', () => setNoteMode('write'));
    els.noteTabPreview.addEventListener('click', () => setNoteMode('preview'));

    els.editTagChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.tag-chip');
      if (!chip) return;
      toggleTagInSelection(chip.dataset.tag, editingTags);
      const allTags = render.collectAllTags(tasks, customTags);
      render.renderTagChips(els.editTagChips, allTags, editingTags);
    });

    const handleAddEditTag = () => {
      if (addTagToSelection(els.editCustomTag.value, editingTags)) {
        els.editCustomTag.value = '';
        const allTags = render.collectAllTags(tasks, customTags);
        render.renderTagChips(els.editTagChips, allTags, editingTags);
        render.renderCategoryBar(els.categoryBar, tasks, customTags, currentTagFilter);
      }
    };
    els.addEditTagBtn.addEventListener('click', handleAddEditTag);
    els.editCustomTag.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddEditTag();
      }
    });

    // Subtasks inside Modal
    els.addSubtaskBtn.addEventListener('click', addSubtaskInModal);
    els.newSubtaskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addSubtaskInModal();
      }
    });

    els.modalSubtaskList.addEventListener('change', (e) => {
      if (!e.target.classList.contains('subtask-checkbox') || editingTaskId === null) return;
      const task = tasks.find((t) => t.id === editingTaskId);
      const row = e.target.closest('.subtask-item');
      if (!task || !row) return;
      const idx = Number(row.dataset.subtaskIndex);
      if (task.subtasks[idx]) {
        task.subtasks[idx].done = e.target.checked;
        render.renderSubtaskList(
          els.modalSubtaskList,
          els.modalSubtaskProgress,
          els.modalSubtaskBar,
          task.subtasks
        );
        persistAndRender();
      }
    });

    els.modalSubtaskList.addEventListener('click', (e) => {
      if (!e.target.closest('.subtask-remove-btn') || editingTaskId === null) return;
      const task = tasks.find((t) => t.id === editingTaskId);
      const row = e.target.closest('.subtask-item');
      if (!task || !row) return;
      const idx = Number(row.dataset.subtaskIndex);
      task.subtasks.splice(idx, 1);
      render.renderSubtaskList(
        els.modalSubtaskList,
        els.modalSubtaskProgress,
        els.modalSubtaskBar,
        task.subtasks
      );
      persistAndRender();
    });

    // Topbar & Settings
    els.themeToggleBtn.addEventListener('click', toggleDarkMode);
    els.remindersToggleBtn.addEventListener('click', () => setRemindersEnabled(!remindersEnabled));
    els.settingsBtn.addEventListener('click', () => {
      updateRemindersUI();
      els.settingsDialog.showModal();
    });
    els.settingsCloseBtn.addEventListener('click', () => els.settingsDialog.close());
    els.settingsDialog.addEventListener('close', () => {
      els.settingsDialog.returnValue = '';
    });
    els.settingsRemindersToggle.addEventListener('change', (e) => {
      setRemindersEnabled(e.target.checked);
    });
    els.testNotificationBtn.addEventListener('click', async () => {
      const permission = await notifications.requestPermission();
      updateRemindersUI();
      if (permission === 'granted') {
        notifications.sendBrowserNotification('My To Do List', 'Local reminders are working properly!');
      } else {
        notifications.showToast('Enable notification permissions in your browser to receive alerts.');
      }
    });

    // Export / Import JSON
    els.exportJsonBtn.addEventListener('click', exportTasksJson);
    els.importJsonBtn.addEventListener('click', () => els.importJsonInput.click());
    els.importJsonInput.addEventListener('change', (e) => {
      importTasksJson(e.target.files[0]);
    });

    // Global Keyboard Shortcuts (N, /, Esc)
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const openDialog = document.querySelector('dialog[open]');
      if (e.key === 'Escape') {
        if (!openDialog && els.inputArea.style.display === 'block') {
          hideInput();
        } else if (!openDialog && document.activeElement === els.searchInput) {
          els.searchInput.blur();
        }
        return;
      }

      if (openDialog) return;

      const active = document.activeElement;
      const isTyping = active && (
        active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT' ||
        active.isContentEditable
      );
      if (isTyping) return;

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        showInput();
      } else if (e.key === '/') {
        e.preventDefault();
        els.searchInput.focus();
      }
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Non-fatal if SW registration fails in restricted environments
        });
      });
    }
  }

  function init() {
    tasks = storage.loadTasks();
    customTags = storage.loadCustomTags();
    recomputeNextId();

    const settings = storage.loadSettings();
    if (settings.darkMode) {
      document.body.classList.add('dark-mode');
    }
    updateThemeIcon(settings.darkMode);

    remindersEnabled = settings.remindersEnabled && notifications.getPermissionState() === 'granted';
    updateRemindersUI();

    setupDialogLightDismissFallback();
    bindEvents();
    renderApp();

    if (remindersEnabled) {
      notifications.checkDueTaskReminders(tasks, {
        enabled: true,
        onTaskNotified: () => storage.saveTasks(tasks)
      });
    }

    notifications.startReminderLoop(
      () => ({ tasks, remindersEnabled }),
      () => storage.saveTasks(tasks)
    );

    registerServiceWorker();
  }

  init();
})();
