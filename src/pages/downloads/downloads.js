'use strict';

const ICONS = {
  running: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  interrupted: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  saved: 'M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z',
  failed: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  cancelled: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  refused: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM4 12a8 8 0 0 1 12.9-6.3L5.7 16.9A7.9 7.9 0 0 1 4 12zm8 8a7.9 7.9 0 0 1-4.9-1.7L18.3 7.1A8 8 0 0 1 12 20z',
};

const listEl = document.getElementById('list');

function button(label, onClick) {
  const b = document.createElement('button');
  b.className = 'link';
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function row(d) {
  const el = document.createElement('div');
  el.className = `row ${d.state}`;
  el.setAttribute('role', 'listitem');
  el.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[d.state] || ''}"/></svg>`
    + '<div class="body"><div class="top"><span class="file"></span><span class="app"></span></div>'
    + '<div class="bottom"></div></div>';
  el.querySelector('.file').textContent = d.file;
  el.querySelector('.file').title = d.file;
  el.querySelector('.app').textContent = d.app;
  const bottom = el.querySelector('.bottom');
  if (d.state === 'running' || d.state === 'interrupted') {
    const bar = document.createElement('span');
    bar.className = `bar${d.fraction === null ? ' busy' : ''}`;
    const fill = document.createElement('span');
    fill.className = 'fill';
    if (d.fraction !== null) {
      fill.style.setProperty('width', `${Math.round(d.fraction * 100)}%`);
    }
    bar.appendChild(fill);
    bottom.appendChild(bar);
  }
  const text = document.createElement('span');
  text.className = 'detail';
  text.textContent = d.detail;
  text.title = d.detail;
  bottom.appendChild(text);
  if (d.state !== 'running' && d.state !== 'interrupted') {
    const actions = document.createElement('span');
    actions.className = 'actions';
    if (d.canOpen) {
      actions.appendChild(button('Open', () => window.downloads.open(d.id)));
    }
    if (d.canShow) {
      actions.appendChild(button('Folder', () => window.downloads.show(d.id)));
    }
    actions.appendChild(button('Remove', () => window.downloads.remove(d.id)));
    bottom.appendChild(actions);
  }
  return el;
}

window.downloads.onList((data) => {
  document.getElementById('folder').title = data.dir;
  document.getElementById('clear').disabled = !data.items.some((d) => d.state !== 'running' && d.state !== 'interrupted');
  if (data.items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No downloads yet';
    listEl.replaceChildren(empty);
    return;
  }
  listEl.replaceChildren(...data.items.map(row));
});

document.getElementById('folder').addEventListener('click', () => window.downloads.folder());
document.getElementById('clear').addEventListener('click', () => window.downloads.clear());

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    window.downloads.close();
  }
});
window.addEventListener('contextmenu', (ev) => ev.preventDefault());
