'use strict';

const os = require('os');
const path = require('path');

const KEEP_MAX = 20;
const THROTTLE_MS = 250;
const LINGER_MS = 10000;
const REFUSED_MERGE_MS = 60000;
const ACTIVE = new Set(['running', 'interrupted']);
const RISKY = new Set([
  '.appimage', '.bash', '.bat', '.bin', '.cmd', '.csh', '.deb', '.desktop', '.exe', '.flatpakref',
  '.flatpakrepo', '.jar', '.msi', '.pl', '.ps1', '.py', '.rpm', '.run', '.sh', '.zsh',
]);

function fmtBytes(n) {
  if (n >= 1024 * 1024 * 1024) {
    return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }
  if (n >= 1024 * 1024) {
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  }
  if (n >= 1024) {
    return `${Math.round(n / 1024)} KB`;
  }
  return `${n} B`;
}

function fmtTime(s) {
  if (s < 60) {
    return `${Math.max(1, Math.round(s))} s`;
  }
  if (s < 3600) {
    return `${Math.round(s / 60)} min`;
  }
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}

function shortDir(dir) {
  const home = os.homedir();
  return dir === home || dir.startsWith(`${home}/`) ? `~${dir.slice(home.length)}` : dir;
}

function cleanName(name) {
  return path.basename(String(name || '')).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 200) || 'download';
}

/* A response is a file to save when the server says so, or when it
 * names no type at all.
 */
function isAttachment(disposition, mime) {
  return /^\s*attachment\b/i.test(String(disposition || ''))
    || String(mime || '').toLowerCase() === 'application/octet-stream';
}

/* A saved file is opened only when its type does not run code. */
function canOpen(file) {
  return !RISKY.has(path.extname(String(file)).toLowerCase());
}

function fraction(e) {
  return e.total > 0 ? Math.min(1, e.received / e.total) : null;
}

function detail(e) {
  const size = e.total > 0 ? `${fmtBytes(e.received)} of ${fmtBytes(e.total)}` : fmtBytes(e.received);
  switch (e.state) {
    case 'running': {
      const parts = [size];
      if (e.speed > 0) {
        parts.push(`${fmtBytes(e.speed)}/s`);
        if (e.total > e.received) {
          parts.push(`${fmtTime((e.total - e.received) / e.speed)} left`);
        }
      }
      return parts.join(', ');
    }
    case 'interrupted':
      return 'Interrupted, waiting to resume';
    case 'saved':
      return `Saved, ${fmtBytes(e.received)}`;
    case 'failed':
      return 'Failed, the transfer was interrupted';
    case 'cancelled':
      return 'Cancelled';
    default:
      return `Blocked: ${e.error}${e.count > 1 ? ` (${e.count} times)` : ''}`;
  }
}

function lineOf(e) {
  switch (e.state) {
    case 'running': {
      const f = fraction(e);
      const pct = f === null ? fmtBytes(e.received) : `${Math.round(f * 100)}% of ${fmtBytes(e.total)}`;
      const left = e.speed > 0 && e.total > e.received ? `, ${fmtTime((e.total - e.received) / e.speed)} left` : '';
      return `${e.app}: downloading ${e.file} ${pct}${left}`;
    }
    case 'interrupted':
      return `${e.app}: ${e.file} interrupted, waiting to resume`;
    case 'saved':
      return `${e.app}: saved ${e.file} (${fmtBytes(e.received)}) to ${shortDir(e.dir)}`;
    case 'failed':
      return `${e.app}: download of ${e.file} failed`;
    case 'cancelled':
      return `${e.app}: download of ${e.file} cancelled`;
    default:
      return `${e.app}: download blocked, ${e.error}`;
  }
}

function createDownloads({ notify, onChange, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let entries = [];
  let nextId = 1;
  let timer = null;
  let unseen = null;
  const lastRefusedNote = new Map();

  function flush() {
    if (timer) {
      clearTimer(timer);
      timer = null;
    }
    onChange();
  }

  function later() {
    if (!timer) {
      timer = setTimer(() => {
        timer = null;
        onChange();
      }, THROTTLE_MS);
    }
  }

  function trim() {
    while (entries.length > KEEP_MAX) {
      const i = entries.findLastIndex((e) => !ACTIVE.has(e.state));
      if (i < 0) {
        return;
      }
      entries.splice(i, 1);
    }
  }

  function ended(e) {
    e.endedAt = now();
    if (e.state === 'saved') {
      unseen = unseen === 'failed' ? unseen : 'saved';
    } else {
      unseen = 'failed';
    }
    setTimer(onChange, LINGER_MS + 50);
  }

  function start(svc, filePath, total) {
    const e = {
      id: nextId++,
      appId: svc.id,
      app: svc.name || svc.id,
      file: cleanName(filePath),
      dir: path.dirname(filePath),
      path: filePath,
      state: 'running',
      received: 0,
      total: total > 0 ? total : 0,
      speed: 0,
      error: '',
      count: 1,
      at: now(),
      endedAt: 0,
    };
    entries.unshift(e);
    trim();
    flush();
    return e.id;
  }

  function progress(id, p) {
    const e = entries.find((x) => x.id === id);
    if (!e || !ACTIVE.has(e.state)) {
      return;
    }
    e.received = Math.max(0, Number(p.received) || 0);
    e.total = Math.max(0, Number(p.total) || 0);
    e.speed = Math.max(0, Number(p.speed) || 0);
    const state = p.interrupted ? 'interrupted' : 'running';
    if (state !== e.state) {
      e.state = state;
      flush();
    } else {
      later();
    }
  }

  function finish(id, status, received) {
    const e = entries.find((x) => x.id === id);
    if (!e || !ACTIVE.has(e.state)) {
      return;
    }
    e.received = Math.max(e.received, Number(received) || 0);
    e.speed = 0;
    e.state = status === 'completed' ? 'saved' : status === 'cancelled' ? 'cancelled' : 'failed';
    ended(e);
    if (e.state === 'saved') {
      notify({ title: 'Download saved', body: `${e.file} (${fmtBytes(e.received)}) from ${e.app}` });
    } else if (e.state === 'cancelled') {
      notify({ title: 'Download cancelled', body: `${e.file} from ${e.app}` });
    } else {
      notify({ title: 'Download failed', body: `${e.file} from ${e.app}: the transfer was interrupted` });
    }
    flush();
  }

  /* Repeated refusals of one app for the same reason fold into one
   * entry, and its notification is shown at most once a minute.
   */
  function refuse(svc, name, reason) {
    const t = now();
    const app = svc.name || svc.id;
    const prev = entries.find((x) => x.appId === svc.id && x.state === 'refused');
    if (prev && prev.error === reason && t - prev.endedAt < REFUSED_MERGE_MS) {
      prev.count++;
      prev.file = cleanName(name);
      ended(prev);
    } else {
      const e = {
        id: nextId++,
        appId: svc.id,
        app,
        file: cleanName(name),
        dir: '',
        path: '',
        state: 'refused',
        received: 0,
        total: 0,
        speed: 0,
        error: String(reason),
        count: 1,
        at: t,
        endedAt: 0,
      };
      entries.unshift(e);
      trim();
      ended(e);
    }
    if (t - (lastRefusedNote.get(svc.id) || -Infinity) >= REFUSED_MERGE_MS) {
      lastRefusedNote.set(svc.id, t);
      notify({ title: 'Download blocked', body: `${app}: ${reason}` });
    }
    flush();
  }

  function get(id) {
    return entries.find((x) => x.id === id) || null;
  }

  function remove(id) {
    const before = entries.length;
    entries = entries.filter((x) => x.id !== id || ACTIVE.has(x.state));
    if (entries.length !== before) {
      flush();
    }
  }

  function clear() {
    entries = entries.filter((x) => ACTIVE.has(x.state));
    unseen = null;
    flush();
  }

  function seen() {
    if (unseen) {
      unseen = null;
      flush();
    }
  }

  function list() {
    return entries.map((e) => ({
      id: e.id,
      app: e.app,
      file: e.file,
      state: e.state,
      fraction: e.state === 'running' || e.state === 'interrupted' ? fraction(e) : null,
      detail: detail(e),
      canOpen: e.state === 'saved' && canOpen(e.file),
      canShow: e.state === 'saved',
    }));
  }

  /* Overall progress for the sidebar ring and the status bar line: the
   * first active download, or the last one that ended a moment ago.
   */
  function summary() {
    const active = entries.filter((e) => ACTIVE.has(e.state));
    const known = active.every((e) => e.total > 0);
    const total = active.reduce((n, e) => n + e.total, 0);
    const received = active.reduce((n, e) => n + e.received, 0);
    let line = '';
    if (active.length > 0) {
      line = lineOf(active[0]) + (active.length > 1 ? ` (+${active.length - 1} more)` : '');
    } else {
      const last = entries.filter((e) => e.endedAt > 0).sort((a, b) => b.endedAt - a.endedAt)[0];
      if (last && now() - last.endedAt < LINGER_MS) {
        line = lineOf(last);
      }
    }
    return {
      visible: entries.length > 0,
      active: active.length,
      fraction: active.length > 0 && known && total > 0 ? Math.min(1, received / total) : null,
      attention: active.length > 0 ? null : unseen,
      line,
    };
  }

  return { start, progress, finish, refuse, get, remove, clear, seen, list, summary };
}

module.exports = { createDownloads, fmtBytes, canOpen, isAttachment };
