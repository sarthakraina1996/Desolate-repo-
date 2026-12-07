export const promisify =
  (fn) =>
  (...args) =>
    new Promise((res, rej) => fn(...args, (e, v) => (e ? rej(e) : res(v))));
export default { promisify };
