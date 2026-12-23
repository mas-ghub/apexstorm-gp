// Everything that makes the game an installable app. The game itself does not depend on this file.
const $ = id => document.getElementById(id);
const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
const apple = /iP(ad|hone|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

if (installed) $('bFull').hidden = true; // already full screen
else {
  const show = (text, button) => { $('app-note').textContent = text; $('app-go').hidden = !button; $('app-box').hidden = false; };
  if (apple) show('Tap the Share button in Safari, then Add to Home Screen. The game opens full screen and plays without a connection.', false);
  let ask = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; show('Opens in its own window and plays without a connection.', true); });
  addEventListener('appinstalled', () => { $('app-box').hidden = true; });
  $('app-go').onclick = async () => { if (!ask) return; const a = ask; ask = null; a.prompt(); const { outcome } = await a.userChoice; if (outcome !== 'accepted') $('app-box').hidden = true; };
}

if ('serviceWorker' in navigator) addEventListener('load', async () => {
  try {
    const had = !!navigator.serviceWorker.controller; await new Promise(r => setTimeout(r, 6000)); // let the game start first
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    if (had) (navigator.serviceWorker.controller || reg.active)?.postMessage('refresh');
  } catch {}
});
