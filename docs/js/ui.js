// Small DOM helpers. html`` escapes every interpolated value unless it is itself html``.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);
const put = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : v === null || v === undefined || v === false || v === true ? '' : esc(v));
export const html = (parts, ...vals) => new Raw(parts.reduce((s, p, i) => s + put(vals[i - 1]) + p));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
/** Turns **bold** into <strong>; the rest stays escaped. */
export const rich = (s) => new Raw(esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'));
export const when = (ts) => (ts ? new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

let toastTimer;
export function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('visible'), 4500);
}

let dismiss = null;
/** Resolves with the pressed button's value, or null when dismissed. onOpen(el, close) wires up extra controls. */
export function dialog({ title, body, buttons = [{ label: 'Close', value: null }], wide = false, onOpen, read }) {
  const d = $('#dialog');
  dismiss?.(null);
  if (d.open) d.close();
  d.className = wide ? 'wide' : '';
  d.innerHTML = html`<h2 id="dialog-title">${title}</h2><div class="dialog-body">${body}</div>
    <div class="dialog-buttons">${buttons.map((b, i) => html`<button class="btn ${b.kind ?? ''}" data-i="${i}">${b.label}</button>`)}</div>`.s;
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; dismiss = null; d.onclose = null; if (d.open) d.close(); resolve(v); };
    dismiss = finish;
    // Close events arrive late, so one from the previous dialog must not cancel this one.
    d.onclose = () => { if (!d.open) finish(null); };
    $$('.dialog-buttons button', d).forEach((b) => {
      b.onclick = () => {
        const def = buttons[b.dataset.i];
        if (read && def.value) { const v = read(d); if (v === undefined) return; finish(v); } else finish(def.value);
      };
    });
    d.showModal();
    onOpen?.(d, finish);
  });
}
export const confirmBox = (title, body, label, kind = 'primary') => dialog({ title, body, buttons: [{ label: 'Cancel', value: null }, { label, value: true, kind }] });

/** Saves a file. On iPad the share sheet offers "Save to Files", including iCloud Drive. Resolves true once handed over. */
export async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  const touch = navigator.maxTouchPoints > 1;
  if (touch && navigator.canShare?.({ files: [file] })) {
    // The share sheet needs a fresh tap, so ask for one after the file is built.
    return !!(await dialog({
      title: 'Your file is ready', body: html`<p><strong>${name}</strong></p><p>Choose <strong>Save to Files</strong> to put it in iCloud Drive.</p><p class="error" data-err></p>`,
      buttons: [{ label: 'Cancel', value: null }],
      onOpen(d, close) {
        const b = document.createElement('button');
        b.className = 'btn primary'; b.textContent = 'Save or share';
        b.onclick = async () => { try { await navigator.share({ files: [file] }); close(true); } catch (e) { if (e.name !== 'AbortError') { download(blob, name); close(true); } } };
        $('.dialog-buttons', d).append(b);
      },
    }));
  }
  download(blob, name);
  return true;
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export const cupcake = (cls = '') => new Raw(`<svg class="cupcake ${cls}" viewBox="8 4 48 54" aria-hidden="true"><path class="cup" d="M17 38h30l-4 16a3 3 0 0 1-3 2H24a3 3 0 0 1-3-2z"/><path class="pleat" d="M26 39l2 16M38 39l-2 16"/><path class="icing" d="M15 39c-5 0-6-8 0-9 0-7 6-8 8-8 1-6 6-9 9-9s8 3 9 9c2 0 8 1 8 8 6 1 5 9 0 9z"/><circle class="cherry" cx="32" cy="11" r="4.5"/><path class="sprinkle" d="M25 28l3 1M37 25l2-2M33 33l3-1M42 33l1-2M21 34l2 1"/></svg>`);
