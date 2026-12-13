import { callChannels, eventChannels } from '@yhwh/el-bridge';

export function install(token, page) {
  if (location.href !== page) return;
  const listeners = new Map(eventChannels.map(channel => [channel, new Set()]));
  const allowed = new Set(callChannels);
  const maximizedListeners = new Set();
  async function request(type, args) {
    const response = JSON.parse(await window.webkit.messageHandlers.sinammon.postMessage(JSON.stringify({ token, type, args })));
    if (response.error) throw new Error(response.error);
    const { value } = response;
    if (response.pdfBytes) value.bytes = Uint8Array.from(atob(response.pdfBytes), character => character.charCodeAt(0));
    return value;
  }
  function notify(type, ...args) { request(type, args).catch(error => console.error(error)); }
  Object.defineProperties(window, {
    yhwh: { value: Object.freeze({
      call(channel, ...args) {
        if (!allowed.has(channel)) throw new Error('Unknown operation.');
        return request('call', [channel, ...args]);
      },
      on(channel, callback) {
        const subscribers = listeners.get(channel);
        if (!subscribers) throw new Error('Unknown event.');
        subscribers.add(callback);
        return () => subscribers.delete(callback);
      },
      terminal(type, message) { if (['write', 'resize'].includes(type)) notify('terminal', type, message); },
      desktopWindow(action, ...args) { return request('window', [action, ...args]); },
      onWindowMaximized(callback) {
        maximizedListeners.add(callback);
        return () => maximizedListeners.delete(callback);
      },
      setInterfaceZoom(factor) { notify('zoom', factor); },
      setDeveloperMode(enabled) { notify('developer', enabled); },
      readClipboard() { return request('clipboard', []); },
    }) },
    sinammonEvent: { value(channel, value) {
      if (channel === 'window:maximized') {
        for (const callback of maximizedListeners) callback(value);
        return;
      }
      for (const callback of listeners.get(channel) || []) callback(value);
    } },
  });
  document.addEventListener('pointerdown', event => {
    if (event.isTrusted && event.button === 0 && event.target.closest('.custom-window-frame .titlebar') &&
        !event.target.closest('button, input, label, select, [role="separator"], .window-controls'))
      notify('window', 'move');
  });
}
