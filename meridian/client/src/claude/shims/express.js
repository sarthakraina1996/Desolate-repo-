// Express's Router, recorded instead of served: the browser build runs the same route
// handlers in the page (see ../server.js).
export function Router() {
  const r = { routes: [] };
  for (const m of ['get', 'post', 'put', 'delete', 'patch']) {
    r[m] = (path, ...handlers) => {
      r.routes.push({ method: m.toUpperCase(), path, handlers });
      return r;
    };
  }
  return r;
}

export default { Router, json: () => (req, res, next) => next() };
