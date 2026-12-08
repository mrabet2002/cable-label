// Bluetooth LE transport for label printers (Web Bluetooth: Chrome on Android, Bluefy on iPhone).

// GATT services commonly used by Chinese BLE label printers (Gainscha/Gprinter, Xprinter, Phomemo…).
const KNOWN_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000ff12-0000-1000-8000-00805f9b34fb',
  '0000ffb0-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

export class BlePrinter extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.channels = [];   // writable characteristics
    this.channel = null;  // the one in use
    this.state = 'disconnected'; // disconnected | connecting | connected
  }

  static get supported() { return !!navigator.bluetooth; }

  get name() { return this.device?.name || 'Printer'; }

  _set(state) { this.state = state; this.dispatchEvent(new Event('change')); }

  /** Shows the system device picker. Must be called from a user tap. */
  async connect({ preferredChannel = '', extraService = '' } = {}) {
    if (!BlePrinter.supported) throw new Error('Bluetooth is not available in this browser');
    const optionalServices = [...KNOWN_SERVICES];
    if (extraService) optionalServices.push(extraService.toLowerCase());
    const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
    this.device = device;
    device.addEventListener('gattserverdisconnected', () => this._set('disconnected'));
    await this._open(preferredChannel);
  }

  /** Reconnects to the last chosen device without the picker (same page session). */
  async reconnect(preferredChannel = '') {
    if (!this.device) throw new Error('No printer selected');
    if (this.device.gatt.connected && this.channel) return;
    await this._open(preferredChannel);
  }

  async _open(preferredChannel) {
    this._set('connecting');
    try {
      const server = await this.device.gatt.connect();
      const services = await server.getPrimaryServices();
      const found = [];
      for (const svc of services) {
        let chars = [];
        try { chars = await svc.getCharacteristics(); } catch { /* some services are protected */ }
        for (const c of chars) if (c.properties.write || c.properties.writeWithoutResponse) found.push(c);
      }
      if (!found.length) throw new Error('Connected, but the printer exposes no writable channel');
      found.sort((a, b) => (b.properties.writeWithoutResponse ? 1 : 0) - (a.properties.writeWithoutResponse ? 1 : 0));
      this.channels = found;
      this.channel = found.find(c => c.uuid === preferredChannel) || found[0];
      this._set('connected');
    } catch (e) {
      this._set('disconnected');
      throw e;
    }
  }

  selectChannel(uuid) {
    const c = this.channels.find(ch => ch.uuid === uuid);
    if (c) { this.channel = c; this.dispatchEvent(new Event('change')); }
  }

  disconnect() {
    if (this.device?.gatt.connected) this.device.gatt.disconnect();
    this._set('disconnected');
  }

  /** Sends bytes in small chunks; BLE packets are tiny so large jobs must be split. */
  async write(bytes, { chunk = 100, delay = 20, signal } = {}) {
    if (this.state !== 'connected' || !this.channel) throw new Error('Printer not connected');
    const c = this.channel;
    const fast = c.properties.writeWithoutResponse && c.writeValueWithoutResponse;
    const size = Math.max(20, chunk);
    for (let i = 0; i < bytes.length; i += size) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const part = bytes.slice(i, i + size);
      if (fast) await c.writeValueWithoutResponse(part);
      else if (c.writeValueWithResponse) await c.writeValueWithResponse(part);
      else await c.writeValue(part);
      if (delay) await sleep(delay);
    }
  }
}

export const printer = new BlePrinter();
