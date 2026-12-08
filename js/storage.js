(function (root) {
  'use strict';

  const utils = (typeof module !== 'undefined' && module.exports)
    ? require('./utils.js')
    : root.TaskApp.utils;

  const STORAGE_KEYS = {
    tasks: 'tasks',
    darkMode: 'darkMode',
    theme: 'theme',
    remindersEnabled: 'remindersEnabled',
    customTags: 'customTags'
  };

  const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
  const VALID_RECURRENCE = new Set(['none', 'daily', 'weekly', 'monthly']);

  function normalizeSubtasks(rawSubtasks) {
    if (!Array.isArray(rawSubtasks)) return [];
    return rawSubtasks
      .filter((item) => item && typeof item.text === 'string' && item.text.trim())
      .map((item, idx) => ({
        id: item.id !== undefined ? item.id : `${Date.now()}-${idx}`,
        text: item.text.trim(),
        done: Boolean(item.done)
      }));
  }

  function normalizeTags(rawTags, legacyCategory) {
    const collected = [];
    const seen = new Set();

    const pushTag = (candidate) => {
      const cleaned = utils.normalizeTag(candidate);
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      collected.push(cleaned);
    };

    if (Array.isArray(rawTags)) {
      rawTags.forEach(pushTag);
    }
    if (typeof legacyCategory === 'string') {
      pushTag(legacyCategory);
    }
    return collected;
  }

  function normalizeTask(raw, fallbackId = 1) {
    if (!raw || typeof raw !== 'object') return null;
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    if (!text) return null;

    const numericId = Number(raw.id);
    const id = Number.isFinite(numericId) && numericId > 0 ? numericId : fallbackId;

    // Backward compatibility: migrate legacy `deadline` field into `dueDate`
    const dueDate = typeof raw.dueDate === 'string'
      ? raw.dueDate.trim()
      : (typeof raw.deadline === 'string' ? raw.deadline.trim() : '');

    const priority = VALID_PRIORITIES.has(raw.priority) ? raw.priority : 'low';
    const recurrence = VALID_RECURRENCE.has(raw.recurrence) ? raw.recurrence : 'none';

    return {
      id,
      text,
      date: typeof raw.date === 'string' && raw.date.trim()
        ? raw.date.trim()
        : utils.formatCreatedDate(),
      dueDate,
      priority,
      done: Boolean(raw.done),
      starred: Boolean(raw.starred),
      tags: normalizeTags(raw.tags, raw.category),
      note: typeof raw.note === 'string' ? raw.note : '',
      subtasks: normalizeSubtasks(raw.subtasks),
      recurrence,
      notified: Boolean(raw.notified),
      recurrenceSpawned: Boolean(raw.recurrenceSpawned)
    };
  }

  function loadTasks(storage = root.localStorage) {
    try {
      const raw = storage.getItem(STORAGE_KEYS.tasks);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item, idx) => normalizeTask(item, idx + 1))
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  function saveTasks(tasks, storage = root.localStorage) {
    try {
      storage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }

  function loadCustomTags(storage = root.localStorage) {
    try {
      const raw = storage.getItem(STORAGE_KEYS.customTags);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? normalizeTags(parsed) : [];
    } catch {
      return [];
    }
  }

  function saveCustomTags(tags, storage = root.localStorage) {
    try {
      storage.setItem(STORAGE_KEYS.customTags, JSON.stringify(normalizeTags(tags)));
    } catch {
      // Ignore storage quota errors
    }
  }

  function loadSettings(storage = root.localStorage) {
    let theme = null;
    try {
      const storedTheme = storage.getItem(STORAGE_KEYS.theme);
      if (storedTheme === 'light' || storedTheme === 'dark') {
        theme = storedTheme;
      } else {
        const legacyDark = storage.getItem(STORAGE_KEYS.darkMode);
        if (legacyDark === 'true') theme = 'dark';
        else if (legacyDark === 'false') theme = 'light';
      }
    } catch {
      theme = null;
    }

    let remindersEnabled = false;
    try {
      remindersEnabled = storage.getItem(STORAGE_KEYS.remindersEnabled) === 'true';
    } catch {
      remindersEnabled = false;
    }

    return {
      theme,
      darkMode: theme === 'dark',
      remindersEnabled
    };
  }

  function saveTheme(theme, storage = root.localStorage) {
    try {
      if (theme === 'light' || theme === 'dark') {
        storage.setItem(STORAGE_KEYS.theme, theme);
        storage.setItem(STORAGE_KEYS.darkMode, String(theme === 'dark'));
      } else {
        storage.removeItem(STORAGE_KEYS.theme);
        storage.removeItem(STORAGE_KEYS.darkMode);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function saveSetting(key, value, storage = root.localStorage) {
    try {
      storage.setItem(key, String(value));
    } catch {
      // Ignore storage errors
    }
  }

  function buildExportPayload(tasks, customTags = []) {
    return {
      app: 'My To Do List',
      version: 2,
      exportedAt: new Date().toISOString(),
      customTags: normalizeTags(customTags),
      tasks: tasks.map((t) => normalizeTask(t, t.id)).filter(Boolean)
    };
  }

  function parseImportPayload(jsonText, existingTasks = []) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('Invalid JSON file. Please select a valid task backup.');
    }

    const rawList = Array.isArray(parsed)
      ? parsed
      : (parsed && Array.isArray(parsed.tasks) ? parsed.tasks : null);

    if (!rawList) {
      throw new Error('JSON must contain a tasks array or a My To Do List backup object.');
    }

    let nextId = existingTasks.length
      ? Math.max(...existingTasks.map((t) => Number(t.id) || 0)) + 1
      : 1;

    const usedIds = new Set(existingTasks.map((t) => t.id));
    const importedTasks = [];

    for (const item of rawList) {
      const normalized = normalizeTask(item, nextId);
      if (!normalized) continue;
      if (usedIds.has(normalized.id)) {
        normalized.id = nextId++;
      } else {
        nextId = Math.max(nextId, normalized.id + 1);
      }
      usedIds.add(normalized.id);
      importedTasks.push(normalized);
    }

    const importedTags = parsed && Array.isArray(parsed.customTags)
      ? normalizeTags(parsed.customTags)
      : [];

    return {
      tasks: importedTasks,
      customTags: importedTags
    };
  }

  const api = {
    STORAGE_KEYS,
    normalizeTask,
    loadTasks,
    saveTasks,
    loadCustomTags,
    saveCustomTags,
    loadSettings,
    saveSetting,
    saveTheme,
    buildExportPayload,
    parseImportPayload
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TaskApp = root.TaskApp || {};
    root.TaskApp.storage = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
