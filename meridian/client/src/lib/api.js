// Fetch wrapper for the JSON API (adds the CSRF header and turns errors into exceptions),
// plus the streaming chat client for the assistant.
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// In the Claude artifact build the API runs in the page: boot sets a transport that
// answers requests without the network (see ../claude/boot.js).
let transport = null;
export const setTransport = (t) => {
  transport = t;
};
export const getTransport = () => transport;
export const inArtifact = () => Boolean(transport?.artifact);

async function request(method, url, body) {
  if (transport) return transport.request(method, url, body);
  const res = await fetch(`/api${url}`, {
    method,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'meridian', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('meridian:signed-out'));
    throw new ApiError((isJson && data.error) || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
  put: (url, body = {}) => request('PUT', url, body),
  del: (url) => request('DELETE', url),
};

// Sends a chat message and calls onEvent for each server-sent event.
export async function streamChat({ message, conversationId, onEvent, signal }) {
  if (transport) return transport.chat({ message, conversationId, onEvent, signal });
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'meridian' },
    body: JSON.stringify({ message, conversationId }),
    signal,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const line = chunk.split('\n').find((l) => l.startsWith('data: '));
      if (line) onEvent(JSON.parse(line.slice(6)));
    }
  }
}
