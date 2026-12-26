// The Publish tab (src/publish.ts): the website's Add a mod form, drawn from the draft the extension sends, with
// textContent and value only. Every button asks the extension, which calls the site; nothing here calls anything.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const $ = (s) => document.querySelector(s);
  const form = $('.form');
  const busy = $('.busy');
  const problem = $('.problem');
  let state;

  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button, .btn') : null;
    if (!b || b.disabled) return;
    b.classList.add('hit');
    setTimeout(() => b.classList.remove('hit'), 100);
  });

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function button(text, go, run, extra) {
    const b = el('button', 'btn' + (go ? ' go' : '') + (extra ? ' ' + extra : ''), text);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  }
  function section(id, title) {
    const s = el('section', 'panel pub-sec');
    s.id = id;
    s.append(el('p', 'label', title));
    form.append(s);
    return s;
  }
  /** A labelled input, as the website's field(). */
  function field(name, label, value, hint, max) {
    const l = el('label', 'pub-field');
    const i = el('input');
    i.name = name;
    i.value = value || '';
    if (max) i.maxLength = max;
    l.append(el('span', '', label), i);
    if (hint) l.append(el('small', '', hint));
    return l;
  }
  function select(name, options, value) {
    const s = el('select', 'sort');
    s.name = name;
    for (const [v, w] of options) {
      const o = el('option', '', w);
      o.value = v;
      if (v === value) o.selected = true;
      s.append(o);
    }
    return s;
  }
  function check(name, label, on) {
    const l = el('label', 'pub-check');
    const i = el('input');
    i.type = 'checkbox';
    i.name = name;
    i.checked = Boolean(on);
    l.append(i, document.createTextNode(' ' + label));
    return l;
  }
  /** The fields under a node, as the website's form would post them. */
  function fieldsOf(root) {
    const out = {};
    root.querySelectorAll('input, select').forEach((i) => {
      if (!i.name) return;
      if (i.type === 'checkbox') out[i.name] = i.checked ? '1' : '0';
      else if (i.type === 'radio') { if (i.checked) out[i.name] = i.value; }
      else out[i.name] = i.value;
    });
    return out;
  }
  const bytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' bytes');

  function draw() {
    const { draft, archives, releaseFiles } = state;
    const d = draft.data;
    const ch = draft.choices;
    form.replaceChildren();

    const head = el('div', 'pagehead');
    head.append(el('div', 'eyebrow', 'Publish on EDGEmods'));
    const h1 = el('h1', '', d.name || draft.repo);
    if (d.version) h1.append(' ', el('span', '', 'v' + d.version));
    head.append(h1);
    form.append(head);

    // 1 · The mod
    const s1 = section('details', '1 · The mod');
    const g = el('div', 'pub-grid');
    const type = el('label', 'pub-field');
    type.append(el('span', '', 'Type'), select('type', ch.types, d.type), el('small', '', 'What the mod mainly is.'));
    g.append(
      field('name', 'Name', d.name, 'Up to 80 characters, as players will see it.', 80),
      field('id', 'Mod id', d.id, 'Lowercase words joined by dashes, like better-car-radio. Unique on EDGEmods, and it never changes.', 64),
      field('version', 'Version', d.version, 'Like 1.0.0. The release is tagged v plus this.', 40),
      type,
      field('license', 'License', d.license, 'Like MIT or CC-BY-4.0, or your terms in a few words.', 64),
      field('authorName', 'Author name', d.authorName, 'The name shown on the page.', 80),
      field('tags', 'Tags', d.tags.join(', '), 'Up to 10 words players search for, separated by commas.', 300),
      field('gameVersion', 'Game version', d.gameVersion, 'The game version you tested with, like 2.31. Optional.', 12),
    );
    const summary = field('summary', 'Summary', d.summary, 'One or two sentences for the card, 10 to 200 characters.', 200);
    summary.classList.add('wide');
    const links = el('details', 'pub-more');
    links.append(el('summary', '', 'Links'));
    const lg = el('div', 'pub-grid');
    for (const [k, w] of ch.links) lg.append(field('link-' + k, w, d.links[k] || '', 'https only. Optional.', 500));
    links.append(lg);
    s1.append(g, summary, check('adult', 'It has adult content (18+)', d.adult), links, button('Save', true, () => vscode.postMessage({ type: 'details', fields: fieldsOf(s1) })));

    // 2 · Card picture
    const s2 = section('card', '2 · Card picture');
    s2.append(el('p', d.card ? '' : 'dim', d.card ? 'Card picture: ' + d.card.width + ' × ' + d.card.height + '.' : 'No card picture yet.'));
    s2.append(el('p', 'dim small', 'PNG, JPEG or WebP, up to 5 MB. Cards are twice as wide as tall (2:1), at least 640 × 320; 1280 × 640 is best.'));
    s2.append(button(d.card ? 'Pick another picture…' : 'Pick a picture…', false, () => vscode.postMessage({ type: 'pickCard' })));

    // 3 · Files
    const s3 = section('files', '3 · Files');
    s3.append(el('p', 'dim', 'The zips players download, laid out like the game folder. They go into a draft release on GitHub, which only the repository\'s admins see until you publish.'));
    if (d.files.length) {
      const list = el('div', 'pub-files');
      d.files.forEach((f, i) => {
        const row = el('div', 'pub-file');
        const name = el('div', 'pub-fname');
        name.append(el('b', '', f.name), el('small', '', bytes(f.size)));
        const role = el('label', 'pub-field');
        role.append(el('span', '', 'Role'), select('file-' + i + '-role', ch.roles, f.role));
        const note = field('file-' + i + '-note', 'Note', f.note, 'Optional: what it is, what it changes.', 500);
        note.classList.add('wide');
        row.append(name, role,
          field('file-' + i + '-title', 'Title', f.title, 'A short label.', 80),
          field('file-' + i + '-group', 'Group', f.group, 'For Choose one: files in a group replace each other.', 40),
          note, check('file-' + i + '-remove', 'Remove this file', false));
        list.append(row);
      });
      s3.append(list, button('Save the files', true, () => vscode.postMessage({ type: 'files', fields: fieldsOf(list) })));
    } else {
      s3.append(el('p', 'dim', 'No files yet.'));
    }
    const have = new Set(d.files.map((f) => f.name));
    const found = archives.filter((a) => !have.has(a.name));
    if (found.length) {
      s3.append(el('p', '', 'In this folder:'));
      const ul = el('ul', 'pub-found');
      for (const a of found) {
        const li = el('li');
        li.append(el('b', '', a.name), ' ', el('small', 'dim', a.where + ' · ' + bytes(a.size)), ' ');
        li.append(button('Add', false, () => vscode.postMessage({ type: 'addArchive', name: a.name, where: a.where }), 'sm'));
        ul.append(li);
      }
      s3.append(ul);
    }
    const row3 = el('div', 'pub-row');
    row3.append(button('Add a zip from this PC…', false, () => vscode.postMessage({ type: 'pickArchive' })));
    const fromRelease = releaseFiles.filter((a) => !have.has(a.name));
    if (fromRelease.length) {
      const sel = select('asset', fromRelease.map((a) => [String(a.id), a.release + ' · ' + a.name + ' (' + bytes(a.size) + ')']), '');
      row3.append(sel, button('Add it from the release', false, () => vscode.postMessage({ type: 'copy', asset: Number(sel.value) })));
    }
    s3.append(row3);

    // 4 · Requirements
    const s4 = section('needs', '4 · Requirements');
    s4.append(el('p', 'dim', 'Other mods on EDGEmods it needs (their id and the version you tested with), or links to things elsewhere. Leave the last row empty if it needs nothing more; saving gives another.'));
    const reqs = el('div', 'pub-reqs');
    [...d.requirements, undefined].slice(0, 30).forEach((r, i) => {
      const mod = r && 'mod' in r ? r : undefined;
      const link = r && 'name' in r ? r : undefined;
      const rg = el('div', 'pub-grid req');
      rg.append(
        field('req-' + i + '-mod', 'Mod id on EDGEmods', mod && mod.mod, 'Like core-lib.', 64),
        field('req-' + i + '-version', 'Version', mod && mod.version, 'This one or newer.', 40),
        check('req-' + i + '-exact', 'Only this version', mod && mod.exact),
        field('req-' + i + '-name', 'Or a link: name', link && link.name, 'Like ArchiveXL.', 80),
        field('req-' + i + '-url', 'Link', link && link.url, 'https only.', 500),
      );
      reqs.append(rg);
    });
    s4.append(reqs, button('Save the requirements', true, () => {
      const f = fieldsOf(reqs);
      // An unticked box is no field on the website.
      for (const k of Object.keys(f)) if (/-exact$/.test(k) && f[k] === '0') delete f[k];
      vscode.postMessage({ type: 'requirements', fields: f });
    }));

    // 5 · The mod page
    const s5 = section('page', '5 · The mod page');
    const src = el('fieldset', 'pub-source');
    const radio = (value, label, on, off) => {
      const l = el('label', 'pub-check');
      const i = el('input');
      i.type = 'radio';
      i.name = 'source';
      i.value = value;
      i.checked = on;
      i.disabled = Boolean(off);
      i.addEventListener('change', () => vscode.postMessage({ type: 'source', source: value }));
      l.append(i, document.createTextNode(' ' + label));
      return l;
    };
    src.append(
      radio('editor', 'Write it in VS Code. It is saved in the repository as edgemods/page.md, separate from your README.', d.pageSource === 'editor'),
      radio('readme', d.hasReadme ? 'Use my README.md' : 'Use my README.md (the repository has none)', d.pageSource === 'readme', !d.hasReadme),
    );
    s5.append(src);
    if (d.pageSource === 'editor') {
      const words = draft.page.trim() ? draft.page.trim().split(/\s+/).length : 0;
      s5.append(el('p', words ? '' : 'dim', words ? 'The page has ' + words + ' word' + (words === 1 ? '' : 's') + '.' : 'No page yet.'));
      const row5 = el('div', 'pub-row');
      row5.append(button(words ? 'Open the page' : 'Write the page', true, () => vscode.postMessage({ type: 'openPage' })));
      row5.append(button('Add a picture…', false, () => vscode.postMessage({ type: 'addPicture' })));
      if (d.hasReadme) row5.append(button('Copy my README in', false, () => vscode.postMessage({ type: 'copyReadme' })));
      s5.append(row5, el('p', 'dim small', 'The page opens beside this tab, in markdown. Saving it sends it to your draft. Pictures you add here go up with it at Publish; VS Code\'s preview cannot show them, EDGEmods will.'));
    }

    // 6 · Publish
    const errors = draft.issues.filter((i) => i.level === 'error');
    const warnings = draft.issues.filter((i) => i.level === 'warning');
    const s6 = section('publish', '6 · Publish');
    s6.classList.add(errors.length ? 'warn' : 'ok');
    if (errors.length) {
      s6.append(el('p', '', 'Still to do:'));
      const ul = el('ul', 'pub-issues');
      for (const i of errors) {
        const li = el('li', '', i.message);
        if (i.path) li.append(' ', el('small', '', i.path));
        ul.append(li);
      }
      s6.append(ul);
    } else {
      s6.append(el('p', '', 'Ready. Publish commits edgemods.json, the card and the page to ' + draft.repo + ' on ' + d.defaultBranch + ', releases v' + d.version + ' with the files, and lists the mod on EDGEmods at once while its files are checked.'));
    }
    if (warnings.length) {
      s6.append(el('p', 'dim', 'Advice:'));
      const ul = el('ul', 'pub-issues adv');
      for (const i of warnings) ul.append(el('li', '', i.message));
      s6.append(ul);
    }
    const row6 = el('div', 'pub-row');
    const pub = button('Publish', true, () => vscode.postMessage({ type: 'publish' }));
    pub.disabled = errors.length > 0;
    row6.append(pub, button('Discard the draft', false, () => vscode.postMessage({ type: 'discard' })));
    s6.append(row6);
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'draft') {
      state = m;
      problem.hidden = true;
      draw();
    } else if (m.type === 'busy') {
      busy.textContent = m.text || '';
    } else if (m.type === 'problem') {
      busy.textContent = '';
      problem.replaceChildren(el('p', 'label', 'Not done'), el('p', '', m.text));
      problem.className = 'problem panel warn';
      problem.hidden = false;
      problem.scrollIntoView({ block: 'nearest' });
    }
  });

  vscode.postMessage({ type: 'ready' });
})();
