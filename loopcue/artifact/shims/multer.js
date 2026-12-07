// multer work-alike: reads the request's form fields and files (sent by the frame as
// [name, value] pairs) into the in-memory file store, like multer's disk storage.
import fs from './fs.js';
import path from './path.js';

export class MulterError extends Error {
  constructor(code, field) {
    super(code === 'LIMIT_FILE_SIZE' ? 'File too large' : code);
    this.code = code;
    this.field = field;
  }
}
function multer({ storage, limits = {}, fileFilter } = {}) {
  const mw = (pick) => async (req, _res, next) => {
    try {
      const body = {};
      const files = [];
      for (const [k, v] of req.formEntries || []) {
        if (typeof v === 'string') {
          if (k in body) body[k] = [].concat(body[k], v);
          else body[k] = v;
        } else if (pick(k)) files.push([k, v]);
        else throw new MulterError('LIMIT_UNEXPECTED_FILE', k);
      }
      if (limits.files && files.length > limits.files) throw new MulterError('LIMIT_FILE_COUNT');
      req.body = body;
      const saved = [];
      for (const [field, f] of files) {
        const info = {
          fieldname: field,
          originalname: f.name || 'file',
          encoding: '7bit',
          mimetype: f.type || 'application/octet-stream',
        };
        if (fileFilter)
          await new Promise((res, rej) => fileFilter(req, info, (e, ok) => (e ? rej(e) : ok === false ? res() : res())));
        if (limits.fileSize && f.size > limits.fileSize) throw new MulterError('LIMIT_FILE_SIZE', field);
        const dest = await new Promise((res, rej) =>
          typeof storage.destination === 'function'
            ? storage.destination(req, info, (e, d) => (e ? rej(e) : res(d)))
            : res(storage.destination),
        );
        const filename = await new Promise((res, rej) =>
          storage.filename(req, info, (e, n) => (e ? rej(e) : res(n))),
        );
        const p = path.join(dest, filename);
        fs.writeFileSync(p, f instanceof Blob ? f : new Blob([f]));
        saved.push({ ...info, destination: dest, filename, path: p, size: f.size });
      }
      req.file = saved[0];
      req.files = saved;
      next();
    } catch (e) {
      next(e);
    }
  };
  return {
    single: (name) => async (req, res, next) => {
      await mw((k) => k === name)(req, res, (e) => {
        if (!e) req.files = undefined;
        next(e);
      });
    },
    array: (name, max) => async (req, res, next) => {
      await mw((k) => k === name)(req, res, (e) => {
        if (!e && max && req.files.length > max) e = new MulterError('LIMIT_UNEXPECTED_FILE', name);
        if (!e) req.file = undefined;
        next(e);
      });
    },
    any: () => mw(() => true),
    none: () => mw(() => false),
  };
}
multer.diskStorage = (o) => o;
multer.memoryStorage = () => ({ destination: '/tmp', filename: (_r, f, cb) => cb(null, f.originalname) });
multer.MulterError = MulterError;
export default multer;
