// Bluetooth receipt printing from the browser (Web Bluetooth, Chrome on Android / Windows / Mac / Linux).
// Works with BLE ESC/POS thermal printers. Text is plain ASCII.

const SERVICES = [0xffe0, 0xff00, 0x18f0, 0xfee7, 0xae30, 0xff12,
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455', '0000fff0-0000-1000-8000-00805f9b34fb'];

let dev = null, chr = null;
let chunk = 100;
const listeners = new Set();
export const printerState = () => ({ supported: typeof navigator !== 'undefined' && !!navigator.bluetooth, name: dev && chr && dev.gatt.connected ? (dev.name || 'Printer') : '' });
export const onPrinterChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
const emit = () => listeners.forEach(f => f(printerState()));

async function findWritable(server) {
  const services = await server.getPrimaryServices();
  let fallback = null;
  for (const s of services) {
    let cs = [];
    try { cs = await s.getCharacteristics(); } catch { continue; }
    for (const c of cs) {
      const p = c.properties;
      if (p.writeWithoutResponse || p.write) {
        if (p.writeWithoutResponse) return c;
        fallback = fallback || c;
      }
    }
  }
  return fallback;
}

export async function connectPrinter() {
  if (!navigator.bluetooth) throw new Error('This browser cannot use Bluetooth. Use Chrome on Android or a laptop.');
  if (!dev || !dev.gatt.connected) {
    if (!dev) dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    dev.addEventListener('gattserverdisconnected', () => { chr = null; emit(); });
    const server = await dev.gatt.connect();
    chr = await findWritable(server);
    if (!chr) { try { dev.gatt.disconnect(); } catch {} dev = null; throw new Error('Connected, but this device has no printing channel. It may be a classic-Bluetooth printer (not supported by browsers).'); }
  }
  emit();
  return printerState();
}
export function forgetPrinter() { try { dev && dev.gatt.disconnect(); } catch {} dev = null; chr = null; emit(); }

const enc = (s) => Array.from(String(s)).map(ch => { const c = ch.charCodeAt(0); return c >= 32 && c < 127 ? c : (ch === '₹' ? 0x52 : 63); });

export function toEscPos(lines, width) {
  const out = [0x1b, 0x40];
  lines.forEach(l => {
    out.push(0x1b, 0x61, l.a === 'c' ? 1 : l.a === 'r' ? 2 : 0);
    out.push(0x1b, 0x45, l.b ? 1 : 0);
    out.push(0x1d, 0x21, l.s === 2 ? 0x11 : 0x00);
    out.push(...enc(l.t), 0x0a);
  });
  out.push(0x1b, 0x45, 0, 0x1d, 0x21, 0, 0x1b, 0x61, 0, 0x0a, 0x0a, 0x0a, 0x0a);
  return Uint8Array.from(out);
}

async function writeAll(bytes) {
  const noResp = chr.properties.writeWithoutResponse;
  for (let i = 0; i < bytes.length; i += chunk) {
    const part = bytes.slice(i, i + chunk);
    if (noResp && chr.writeValueWithoutResponse) await chr.writeValueWithoutResponse(part); else await chr.writeValue(part);
    await new Promise(r => setTimeout(r, 25));
  }
}

export async function printLines(lines, width) {
  if (!chr || !dev || !dev.gatt.connected) await connectPrinter();
  const bytes = toEscPos(lines, width);
  try { await writeAll(bytes); }
  catch (e) {
    if (chunk > 20) { chunk = 20; await writeAll(bytes); } else throw e;
  }
}

/* Fallback: the browser's own print dialog (works with any printer the phone/laptop can print to). */
export function browserPrint(text, widthMm) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open();
  d.write(`<html><head><style>@page{size:${widthMm}mm auto;margin:2mm}body{margin:0;font:12px/1.25 "Courier New",monospace;white-space:pre}</style></head><body>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</body></html>`);
  d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 3000); }, 200);
}
