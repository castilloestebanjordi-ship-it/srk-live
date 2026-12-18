// Se inyecta en una ventana oculta que abre la página oficial del live timing.
// Copia todos los mensajes del WebSocket de la página y los manda a la app (plan B si la conexión directa falla).
const { ipcRenderer } = require('electron');
const NativeWS = window.WebSocket;
function Hooked(url, protocols) {
  const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
  ws.addEventListener('open', () => ipcRenderer.send('apexweb-status', 'connected', String(url)));
  ws.addEventListener('close', () => ipcRenderer.send('apexweb-status', 'reconnecting', String(url)));
  ws.addEventListener('message', e => { try { ipcRenderer.send('apexweb-msg', String(e.data), Date.now()); } catch (err) {} });
  return ws;
}
Hooked.prototype = NativeWS.prototype;
['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(k => { Hooked[k] = NativeWS[k]; });
window.WebSocket = Hooked;
