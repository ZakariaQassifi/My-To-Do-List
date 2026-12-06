(function (root) {
  'use strict';

  const REMINDER_WINDOW_MS = 60 * 60 * 1000; // Notify within 1 hour of due time (or newly overdue)
  const CHECK_INTERVAL_MS = 60 * 1000;

  function showToast(message) {
    const region = document.getElementById('toast-region');
    if (!region || !message) return;

    const toast = document.createElement('div');
    toast.className = 'toast';

    const span = document.createElement('span');
    span.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

    let timerId = null;
    const removeToast = () => {
      if (timerId) clearTimeout(timerId);
      toast.remove();
    };

    closeBtn.addEventListener('click', removeToast);
    toast.addEventListener('mouseenter', () => {
      if (timerId) clearTimeout(timerId);
    });
    toast.addEventListener('mouseleave', () => {
      timerId = setTimeout(removeToast, 3500);
    });

    toast.append(span, closeBtn);
    region.appendChild(toast);

    timerId = setTimeout(removeToast, 4000);
  }

  function getPermissionState() {
    if (!('Notification' in root)) return 'unsupported';
    return root.Notification.permission;
  }

  async function requestPermission() {
    if (!('Notification' in root)) {
      return 'unsupported';
    }
    if (root.Notification.permission === 'granted') {
      return 'granted';
    }
    if (root.Notification.permission === 'denied') {
      return 'denied';
    }
    try {
      return await root.Notification.requestPermission();
    } catch {
      return 'denied';
    }
  }

  function sendBrowserNotification(title, body) {
    if (getPermissionState() !== 'granted') return false;
    try {
      new root.Notification(title, {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png'
      });
      return true;
    } catch {
      return false;
    }
  }

  function checkDueTaskReminders(tasks, { enabled, onTaskNotified, now = new Date() }) {
    if (!enabled || getPermissionState() !== 'granted') return 0;

    const dates = root.TaskApp.dates;
    let triggered = 0;

    for (const task of tasks) {
      if (task.done || !task.dueDate || task.notified) continue;

      const dueAt = dates.parseDueTimestamp(task.dueDate);
      if (!dueAt) continue;

      const diffMs = dueAt.getTime() - now.getTime();
      if (diffMs <= REMINDER_WINDOW_MS) {
        const statusLabel = diffMs < 0 ? 'Overdue' : 'Due soon';
        const formatted = dates.formatDueLabel(task.dueDate, now);
        const sent = sendBrowserNotification(
          `${statusLabel}: ${task.text}`,
          `Scheduled for ${formatted}`
        );
        if (sent) {
          task.notified = true;
          triggered += 1;
        }
      }
    }

    if (triggered > 0 && typeof onTaskNotified === 'function') {
      onTaskNotified();
    }
    return triggered;
  }

  function startReminderLoop(getState, onTaskNotified) {
    return root.setInterval(() => {
      const { tasks, remindersEnabled } = getState();
      checkDueTaskReminders(tasks, {
        enabled: remindersEnabled,
        onTaskNotified
      });
    }, CHECK_INTERVAL_MS);
  }

  const api = {
    showToast,
    getPermissionState,
    requestPermission,
    sendBrowserNotification,
    checkDueTaskReminders,
    startReminderLoop
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TaskApp = root.TaskApp || {};
    root.TaskApp.notifications = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
