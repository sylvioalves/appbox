'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createDownloads, fmtBytes, canOpen, isAttachment } = require('../src/main/downloads.js');

const gmail = { id: 'gmail', name: 'Gmail' };
const dir = path.join(os.homedir(), 'Downloads');

function setup() {
  const clock = { t: 1000 };
  const timers = [];
  const notes = [];
  let changes = 0;
  const d = createDownloads({
    notify: (n) => notes.push(n),
    onChange: () => changes++,
    now: () => clock.t,
    setTimer: (fn, ms) => {
      const t = { fn, at: clock.t + ms, done: false };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => {
      t.done = true;
    },
  });
  const advance = (ms) => {
    clock.t += ms;
    for (const t of timers) {
      if (!t.done && t.at <= clock.t) {
        t.done = true;
        t.fn();
      }
    }
  };
  return { d, notes, advance, changes: () => changes };
}

test('fmtBytes picks the unit', () => {
  assert.equal(fmtBytes(512), '512 B');
  assert.equal(fmtBytes(2048), '2 KB');
  assert.equal(fmtBytes(3.25 * 1024 * 1024), '3.3 MB');
  assert.equal(fmtBytes(2 * 1024 * 1024 * 1024), '2.0 GB');
});

test('canOpen refuses types that run code', () => {
  assert.equal(canOpen('/x/report.pdf'), true);
  assert.equal(canOpen('/x/setup.SH'), false);
  assert.equal(canOpen('/x/app.desktop'), false);
  assert.equal(canOpen('/x/tool.AppImage'), false);
});

test('a running download reports progress, speed and time left', () => {
  const { d } = setup();
  const id = d.start(gmail, path.join(dir, 'report.pdf'), 4 * 1024 * 1024);
  d.progress(id, { received: 1024 * 1024, total: 4 * 1024 * 1024, speed: 1024 * 1024 });
  const [row] = d.list();
  assert.equal(row.state, 'running');
  assert.equal(row.fraction, 0.25);
  assert.equal(row.detail, '1.0 MB of 4.0 MB, 1.0 MB/s, 3 s left');
  const sum = d.summary();
  assert.equal(sum.active, 1);
  assert.equal(sum.fraction, 0.25);
  assert.equal(sum.line, 'Gmail: downloading report.pdf 25% of 4.0 MB, 3 s left');
});

test('an unknown size gives no fraction and the bytes so far', () => {
  const { d } = setup();
  const id = d.start(gmail, path.join(dir, 'export.zip'), 0);
  d.progress(id, { received: 5 * 1024 * 1024, total: 0, speed: 0 });
  assert.equal(d.list()[0].fraction, null);
  assert.equal(d.summary().fraction, null);
  assert.equal(d.summary().line, 'Gmail: downloading export.zip 5.0 MB');
});

test('progress updates are throttled, state changes are not', () => {
  const { d, advance, changes } = setup();
  const id = d.start(gmail, path.join(dir, 'a.bin'), 100);
  const base = changes();
  d.progress(id, { received: 10, total: 100, speed: 1 });
  d.progress(id, { received: 20, total: 100, speed: 1 });
  assert.equal(changes(), base);
  advance(250);
  assert.equal(changes(), base + 1);
  d.progress(id, { received: 20, total: 100, speed: 0, interrupted: true });
  assert.equal(changes(), base + 2);
  assert.equal(d.list()[0].state, 'interrupted');
});

test('the end of a download notifies and lingers in the status line', () => {
  const { d, notes, advance } = setup();
  const ok = d.start(gmail, path.join(dir, 'report.pdf'), 2048);
  d.finish(ok, 'completed', 2048);
  assert.deepEqual(notes.pop(), { title: 'Download saved', body: 'report.pdf (2 KB) from Gmail' });
  assert.equal(d.summary().line, 'Gmail: saved report.pdf (2 KB) to ~/Downloads');
  assert.equal(d.summary().attention, 'saved');
  assert.equal(d.list()[0].canOpen, true);

  const bad = d.start(gmail, path.join(dir, 'big.iso'), 4096);
  d.finish(bad, 'interrupted', 1024);
  assert.equal(notes.pop().title, 'Download failed');
  assert.equal(d.summary().attention, 'failed');
  assert.equal(d.list()[0].detail, 'Failed, the transfer was interrupted');

  const gone = d.start(gmail, path.join(dir, 'c.txt'), 1);
  d.finish(gone, 'cancelled', 0);
  assert.equal(notes.pop().title, 'Download cancelled');

  advance(10000);
  assert.equal(d.summary().line, '');
  d.seen();
  assert.equal(d.summary().attention, null);
});

test('refusals fold per app and reason and notify once a minute', () => {
  const { d, notes, advance } = setup();
  d.refuse(gmail, 'a.pdf', '4 downloads already running');
  d.refuse(gmail, 'b.pdf', '4 downloads already running');
  assert.equal(d.list().length, 1);
  assert.equal(d.list()[0].detail, 'Blocked: 4 downloads already running (2 times)');
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0], { title: 'Download blocked', body: 'Gmail: 4 downloads already running' });
  advance(60000);
  d.refuse(gmail, 'c.pdf', '4 downloads already running');
  assert.equal(notes.length, 2);
  assert.equal(d.list().length, 2);
});

test('remove and clear keep running downloads, the list keeps twenty', () => {
  const { d } = setup();
  const live = d.start(gmail, path.join(dir, 'live.bin'), 10);
  for (let i = 0; i < 25; i++) {
    d.finish(d.start(gmail, path.join(dir, `f${i}.txt`), 1), 'completed', 1);
  }
  assert.equal(d.list().length, 20);
  assert.ok(d.get(live));
  d.remove(live);
  assert.ok(d.get(live));
  const last = d.list()[0].id;
  d.remove(last);
  assert.equal(d.get(last), null);
  d.clear();
  assert.deepEqual(d.list().map((x) => x.id), [live]);
});

test('names are reduced to a plain base name', () => {
  const { d } = setup();
  d.refuse(gmail, '../../etc/pass\u0007wd', 'x');
  assert.equal(d.list()[0].file, 'passwd');
});

test('isAttachment accepts only responses meant to be saved', () => {
  assert.equal(isAttachment('attachment; filename="a.pdf"', 'application/pdf'), true);
  assert.equal(isAttachment('Attachment', 'text/html'), true);
  assert.equal(isAttachment('', 'application/octet-stream'), true);
  assert.equal(isAttachment('inline', 'text/html'), false);
  assert.equal(isAttachment('', 'text/html; charset=utf-8'), false);
  assert.equal(isAttachment(undefined, undefined), false);
});
