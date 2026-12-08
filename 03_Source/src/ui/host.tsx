// Things the browser does differently when the app runs inside claude.ai (a sandboxed artifact frame):
// confirm/prompt/alert and window.print are blocked, and pages can't start downloads themselves.
// These helpers work in both places: in-app dialogs instead of browser ones, the `downloads`
// capability for files, and a printable HTML file instead of the print dialog.
import { useEffect, useRef, useState } from 'react';
import { Modal } from './common';

interface Runtime { use(name: string): Promise<unknown> }
const runtime = () => (window as unknown as { claude?: Runtime }).claude;
export const inClaude = () => !!runtime()?.use;

// ---------- dialogs ----------
type Ask =
  | { kind: 'confirm'; message: string; ok: string; resolve: (v: boolean) => void }
  | { kind: 'text'; message: string; initial: string; resolve: (v: string | null) => void }
  | { kind: 'notice'; message: string; resolve: () => void };

let show: ((a: Ask) => void) | null = null;

/** Yes/no question in an in-app dialog (resolves false if dismissed). */
export function askConfirm(message: string, ok = 'Delete'): Promise<boolean> {
  return new Promise((resolve) => (show ? show({ kind: 'confirm', message, ok, resolve }) : resolve(false)));
}
/** Ask for a line of text (resolves null if cancelled). */
export function askText(message: string, initial = ''): Promise<string | null> {
  return new Promise((resolve) => (show ? show({ kind: 'text', message, initial, resolve }) : resolve(null)));
}
/** A message with an OK button. */
export function notify(message: string): Promise<void> {
  return new Promise((resolve) => (show ? show({ kind: 'notice', message, resolve }) : resolve()));
}

/** Render once near the app root. */
export function DialogHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    show = (a) => { setAsk(a); if (a.kind === 'text') setText(a.initial); };
    return () => { show = null; };
  }, []);
  useEffect(() => { if (ask?.kind === 'text') input.current?.select(); }, [ask]);
  if (!ask) return null;
  const close = (v: boolean) => {
    if (ask.kind === 'confirm') ask.resolve(v);
    else if (ask.kind === 'text') ask.resolve(v && text.trim() ? text.trim() : null);
    else ask.resolve();
    setAsk(null);
  };
  return (
    <Modal title={ask.kind === 'confirm' ? 'Please confirm' : ask.kind === 'text' ? 'Name' : 'Note'} onClose={() => close(false)}>
      <form onSubmit={(e) => { e.preventDefault(); close(true); }}>
        <p>{ask.message}</p>
        {ask.kind === 'text' && <input ref={input} autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label={ask.message} style={{ width: '100%' }} />}
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
          {ask.kind !== 'notice' && <button type="button" onClick={() => close(false)}>Cancel</button>}
          <button type="submit" autoFocus={ask.kind !== 'text'} className={ask.kind === 'confirm' ? 'danger' : 'primary'}>
            {ask.kind === 'confirm' ? ask.ok : 'OK'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- files ----------
/** Offer a file. Inside claude.ai this goes through the `downloads` capability (the viewer confirms). */
export async function download(filename: string, text: string, type = 'application/json'): Promise<void> {
  const r = runtime();
  if (r?.use) {
    const d = (await r.use('downloads').catch(() => null)) as { save(req: { filename: string; data: string }): Promise<unknown> } | null;
    if (!d) { await notify('Saving files isn\'t available here. Open the app in a browser on a computer to save files.'); return; }
    try {
      await d.save({ filename, data: text });
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      if (code === 'declined') return;
      if (code === 'rate_limited') await notify('Another save is still waiting for your answer. Try again in a moment.');
      else if (code === 'host_unavailable') await notify('This app can\'t save files. Open it in a browser or on a computer to save files.');
      else await notify('The file could not be saved here.');
    }
    return;
  }
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Print the current view. Inside claude.ai the print dialog is blocked, so the view (with the app's
 * styles, print rules included) is saved as an HTML file to open and print from the browser.
 */
export async function printView(title: string): Promise<void> {
  if (!inClaude()) { window.print(); return; }
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
    try { css += Array.from(sheet.cssRules).map((r) => r.cssText).join('\n'); } catch { /* cross-origin sheet */ }
  }
  const main = document.querySelector('main')?.innerHTML ?? '';
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head>`
    + `<body><main>${main}</main><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),300))</script></body></html>`;
  await download(`${title.replace(/[^\w-]+/g, '_')}.html`, html, 'text/html');
}
