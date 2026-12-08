// Add a mod, made nicer when JavaScript is on (every form works without it):
// - the card picture is cropped to 2:1 in the browser before it is sent;
// - the page gets the editor (Toast UI Editor, bundled as /assets/editor.js), with pictures saved to the draft;
// - big uploads show their progress;
// - forms with data-confirm ask first.
(() => {
  'use strict';

  // ---- the card: centre-crop to 2:1, at most 1280 × 640 ----
  for (const form of document.querySelectorAll('form[data-card]')) {
    const input = form.querySelector('input[type=file]');
    input?.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file || !window.DataTransfer) return;
      try {
        const bitmap = await createImageBitmap(file);
        let w = bitmap.width;
        let h = Math.round(w / 2);
        if (h > bitmap.height) {
          h = bitmap.height;
          w = h * 2;
        }
        const scale = Math.min(1, 1280 / w);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        canvas.getContext('2d').drawImage(bitmap, Math.round((bitmap.width - w) / 2), Math.round((bitmap.height - h) / 2), w, h, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
        if (!blob || blob.type !== 'image/webp') return;
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'card.webp', { type: 'image/webp' }));
        input.files = dt.files;
      } catch {
        // Leave the picture as chosen; the server says if it is not 2:1.
      }
    });
  }

  // ---- the page editor ----
  const box = document.querySelector('[data-editor]');
  const Editor = window.EDGEmodsEditor;
  if (box && Editor) {
    const textarea = box.querySelector('textarea');
    const form = box.closest('form');
    const holder = document.createElement('div');
    box.appendChild(holder);
    textarea.hidden = true;
    const editor = new Editor({
      el: holder,
      initialValue: textarea.value,
      initialEditType: 'wysiwyg',
      previewStyle: 'tab',
      height: '560px',
      theme: 'dark',
      // Toast UI sends usage statistics to Google unless told not to; EDGEmods sends nothing anywhere.
      usageStatistics: false,
      hideModeSwitch: false,
      autofocus: false,
      toolbarItems: [['heading', 'bold', 'italic', 'strike'], ['hr', 'quote'], ['ul', 'ol', 'task'], ['table', 'image', 'link'], ['code', 'codeblock']],
      hooks: {
        async addImageBlobHook(blob, callback) {
          const body = new FormData();
          body.append('image', blob, blob.name || 'picture.png');
          try {
            const res = await fetch(box.dataset.images, { method: 'POST', body, headers: { Accept: 'application/json' }, credentials: 'same-origin' });
            const answer = await res.json();
            if (!res.ok) throw new Error(answer.error || 'The picture could not be added.');
            callback(answer.url, (blob.name || 'picture').replace(/\.[^.]*$/, ''));
          } catch (err) {
            alert(err.message);
          }
        },
      },
    });
    form.addEventListener('submit', () => {
      textarea.value = editor.getMarkdown();
    });
    const show = () => {
      const readme = form.querySelector('input[name=source][value=readme]')?.checked;
      box.hidden = Boolean(readme);
    };
    for (const r of form.querySelectorAll('input[name=source]')) r.addEventListener('change', show);
    show();
  }

  // ---- uploads with progress ----
  for (const form of document.querySelectorAll('form[data-upload]')) {
    form.addEventListener('submit', (e) => {
      if (!window.XMLHttpRequest || !window.FormData) return;
      e.preventDefault();
      const bar = form.querySelector('progress');
      const button = form.querySelector('button');
      const xhr = new XMLHttpRequest();
      xhr.open('POST', form.action);
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.addEventListener('progress', (p) => {
        if (bar && p.lengthComputable) bar.value = Math.round((p.loaded / p.total) * 100);
      });
      xhr.addEventListener('load', () => {
        // Done: the server answers JSON. Not done: it sends the browser back to the draft with the reason, which
        // the request followed; go there.
        const json = (xhr.getResponseHeader('content-type') || '').includes('application/json');
        location.href = json && xhr.status === 200 ? `${location.pathname}?note=file#files` : xhr.responseURL || location.href;
      });
      xhr.addEventListener('error', () => {
        button.disabled = false;
        alert('The upload did not finish. Try again.');
      });
      if (bar) bar.hidden = false;
      button.disabled = true;
      button.textContent = 'Uploading…';
      xhr.send(new FormData(form));
    });
  }

  // ---- forms that ask first ----
  for (const form of document.querySelectorAll('form[data-confirm]')) {
    form.addEventListener('submit', (e) => {
      if (!confirm(form.dataset.confirm)) e.preventDefault();
    });
  }
})();
