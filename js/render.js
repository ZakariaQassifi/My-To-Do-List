(function (root) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports;
  const utils = isNode ? require('./utils.js') : root.TaskApp.utils;
  const dates = isNode ? require('./dates.js') : root.TaskApp.dates;

  function computeCounts(tasks, now = new Date()) {
    let active = 0;
    let done = 0;
    let today = 0;
    let upcoming = 0;
    let overdue = 0;

    for (const task of tasks) {
      if (task.done) {
        done += 1;
        continue;
      }
      active += 1;
      if (dates.isDueToday(task.dueDate, now)) today += 1;
      if (dates.isUpcoming(task.dueDate, task.done, now)) upcoming += 1;
      if (dates.isOverdue(task.dueDate, task.done, now)) overdue += 1;
    }

    return {
      all: tasks.length,
      active,
      done,
      today,
      upcoming,
      overdue
    };
  }

  function filterTasks(tasks, { filter = 'all', tagFilter = 'all', searchQuery = '', now = new Date() } = {}) {
    const query = String(searchQuery).trim().toLowerCase();
    const normalizedTag = tagFilter && tagFilter !== 'all' ? tagFilter.toLowerCase() : null;

    return tasks.filter((task) => {
      if (filter === 'active' && task.done) return false;
      if (filter === 'done' && !task.done) return false;
      if (filter === 'today' && (task.done || !dates.isDueToday(task.dueDate, now))) return false;
      if (filter === 'upcoming' && !dates.isUpcoming(task.dueDate, task.done, now)) return false;
      if (filter === 'overdue' && !dates.isOverdue(task.dueDate, task.done, now)) return false;

      if (normalizedTag) {
        const hasTag = (task.tags || []).some((tag) => tag.toLowerCase() === normalizedTag);
        if (!hasTag) return false;
      }

      if (query) {
        const inTitle = task.text.toLowerCase().includes(query);
        const inNote = (task.note || '').toLowerCase().includes(query);
        const inTags = (task.tags || []).some((tag) => tag.toLowerCase().includes(query));
        if (!inTitle && !inNote && !inTags) return false;
      }

      return true;
    });
  }

  function collectAllTags(tasks, customTags = []) {
    const map = new Map();
    const add = (tag) => {
      const cleaned = utils.normalizeTag(tag);
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (!map.has(key)) map.set(key, cleaned);
    };

    utils.PRESET_TAGS.forEach(add);
    customTags.forEach(add);
    tasks.forEach((task) => (task.tags || []).forEach(add));

    return Array.from(map.values());
  }

  function renderCategoryBar(container, tasks, customTags, activeTag) {
    if (!container) return;
    const allTags = collectAllTags(tasks, customTags);

    const pills = [
      `<button type="button" class="cat-pill ${activeTag === 'all' ? 'active' : ''}" data-tag="all">All</button>`
    ];

    for (const tag of allTags) {
      const isSelected = activeTag.toLowerCase() === tag.toLowerCase();
      const tone = utils.getTagTone(tag);
      pills.push(
        `<button type="button" class="cat-pill ${isSelected ? 'active' : ''}" data-tag="${utils.escapeHtml(tag)}">` +
          `<span class="cat-dot tag-tone-${tone}" aria-hidden="true"></span>` +
          `<span>${utils.escapeHtml(tag)}</span>` +
        `</button>`
      );
    }

    container.innerHTML = pills.join('');
  }

  function renderTagChips(container, allTags, selectedTags) {
    if (!container) return;
    const selectedSet = new Set(selectedTags.map((t) => t.toLowerCase()));

    container.innerHTML = allTags
      .map((tag) => {
        const isSelected = selectedSet.has(tag.toLowerCase());
        return (
          `<button type="button" class="tag-chip ${isSelected ? 'selected' : ''}" data-tag="${utils.escapeHtml(tag)}" aria-pressed="${isSelected}">` +
            `${utils.escapeHtml(tag)}` +
          `</button>`
        );
      })
      .join('');
  }

  function renderTaskList(listEl, emptyEl, filteredTasks, searchQuery, now = new Date()) {
    if (!listEl || !emptyEl) return;

    if (filteredTasks.length === 0) {
      listEl.innerHTML = '';
      emptyEl.style.display = 'flex';
      return;
    }

    emptyEl.style.display = 'none';

    listEl.innerHTML = filteredTasks
      .map((task) => {
        const due = dates.getDueStatus(task.dueDate, task.done, now);
        const itemStateClass = due.state === 'overdue'
          ? 'is-overdue'
          : (due.state === 'soon' ? 'is-due-soon' : '');

        const dueBadgeHtml = due.state !== 'none'
          ? `<span class="due-badge due-badge--${due.state}">` +
              `<i class="fa-regular fa-clock" aria-hidden="true"></i>` +
              `${due.state === 'overdue' ? 'Overdue · ' : (due.state === 'soon' ? 'Due soon · ' : '')}` +
              `${utils.escapeHtml(due.label)}` +
            `</span>`
          : '';

        const recurrenceHtml = task.recurrence && task.recurrence !== 'none'
          ? `<span class="recurrence-badge" title="Repeats ${utils.escapeHtml(task.recurrence)}">` +
              `<i class="fa-solid fa-rotate" aria-hidden="true"></i>` +
              `${utils.escapeHtml(task.recurrence.charAt(0).toUpperCase() + task.recurrence.slice(1))}` +
            `</span>`
          : '';

        const tagsHtml = (task.tags || [])
          .map((tag) => {
            const tone = utils.getTagTone(tag);
            return `<span class="task-tag tag-tone-${tone}">${utils.highlightMatch(tag, searchQuery)}</span>`;
          })
          .join('');

        const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
        const completedSubtasks = subtasks.filter((s) => s.done).length;
        const subtaskHtml = subtasks.length > 0
          ? `<span class="subtask-chip ${completedSubtasks === subtasks.length ? 'is-complete' : ''}">` +
              `<i class="fa-solid fa-list-check" aria-hidden="true"></i>` +
              `${completedSubtasks}/${subtasks.length}` +
            `</span>`
          : '';

        const noteHtml = task.note && task.note.trim()
          ? `<span class="note-chip" title="Has notes"><i class="fa-regular fa-file-lines" aria-hidden="true"></i> Note</span>`
          : '';

        return `
          <li class="task-item ${itemStateClass}" data-id="${task.id}">
            <input
              type="checkbox"
              class="task-checkbox"
              ${task.done ? 'checked' : ''}
              aria-label="Mark ${utils.escapeHtml(task.text)} as ${task.done ? 'not done' : 'done'}" />

            <div class="task-body" role="button" tabindex="0" aria-label="Open details for ${utils.escapeHtml(task.text)}">
              <div class="task-title-row">
                <span class="task-text ${task.done ? 'done' : ''}">
                  ${utils.highlightMatch(task.text, searchQuery)}
                </span>
              </div>

              <div class="task-meta">
                <span class="task-date">${utils.escapeHtml(task.date)}</span>
                ${dueBadgeHtml}
                ${recurrenceHtml}
                ${subtaskHtml}
                ${noteHtml}
                ${tagsHtml}
              </div>
            </div>

            <div class="task-right">
              <span class="priority-badge priority-${utils.escapeHtml(task.priority)}">
                ${utils.escapeHtml(task.priority.toUpperCase())}
              </span>

              <div class="task-actions">
                <button type="button" class="edit-btn" title="Details &amp; edit" aria-label="Edit ${utils.escapeHtml(task.text)}">
                  <i class="fa-solid fa-pen" aria-hidden="true"></i>
                </button>
                <button type="button" class="delete-btn" title="Delete task" aria-label="Delete ${utils.escapeHtml(task.text)}">
                  <i class="fa-solid fa-trash-can" aria-hidden="true"></i>
                </button>
              </div>
            </div>
          </li>
        `;
      })
      .join('');
  }

  function renderSubtaskList(listEl, progressLabelEl, progressBarEl, subtasks) {
    if (!listEl || !progressLabelEl || !progressBarEl) return;

    const total = subtasks.length;
    const completed = subtasks.filter((s) => s.done).length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

    progressLabelEl.textContent = `${completed}/${total} completed`;
    progressBarEl.style.width = `${pct}%`;

    if (total === 0) {
      listEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = subtasks
      .map(
        (sub, idx) => `
          <li class="subtask-item" data-subtask-index="${idx}">
            <input
              type="checkbox"
              class="subtask-checkbox"
              ${sub.done ? 'checked' : ''}
              aria-label="Toggle subtask ${utils.escapeHtml(sub.text)}" />
            <span class="subtask-title ${sub.done ? 'done' : ''}">${utils.escapeHtml(sub.text)}</span>
            <button type="button" class="subtask-remove-btn" aria-label="Remove subtask ${utils.escapeHtml(sub.text)}">
              <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </li>
        `
      )
      .join('');
  }

  const api = {
    computeCounts,
    filterTasks,
    collectAllTags,
    renderCategoryBar,
    renderTagChips,
    renderTaskList,
    renderSubtaskList
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TaskApp = root.TaskApp || {};
    root.TaskApp.render = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
