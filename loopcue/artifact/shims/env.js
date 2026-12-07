// Imported first by the in-page server so Node globals exist before any server module runs.
import { Buffer } from 'buffer';

globalThis.Buffer = globalThis.Buffer || Buffer;
globalThis.process = globalThis.process || { env: {} };
Object.assign(globalThis.process.env, {
  LOOPCUE_SANDBOX: 'true',
  PAYMENT_PROVIDER: 'sandbox',
  EMAIL_PROVIDER: 'sandbox',
  WHATSAPP_PROVIDER: 'sandbox',
  PLAYER_POLL_SECONDS: '5',
  ...globalThis.process.env,
});
globalThis.setImmediate = globalThis.setImmediate || ((fn, ...a) => setTimeout(fn, 0, ...a));
// Node timers have unref(); browser timers are numbers. app.js calls setInterval(...).unref().
for (const k of ['unref', 'ref'])
  if (!Number.prototype[k])
    Object.defineProperty(Number.prototype, k, {
      value() {
        return this;
      },
      configurable: true,
    });
