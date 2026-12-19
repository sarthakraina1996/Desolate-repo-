import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

// Loads JSON from the API; returns { data, error, loading, reload, setData }.
export function useApi(url, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(url) });
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!url) return;
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    api
      .get(url)
      .then((data) => n === seq.current && setState({ data, error: null, loading: false }))
      .catch((error) => n === seq.current && setState({ data: null, error, loading: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(load, [load]);
  // Reload when something (e.g. the assistant) changes business data.
  useEffect(() => {
    window.addEventListener('meridian:data', load);
    return () => window.removeEventListener('meridian:data', load);
  }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

export function useLocalState(key, initial) {
  const [v, setV] = useState(() => {
    try {
      const s = localStorage.getItem(key);
      return s == null ? initial : JSON.parse(s);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* storage unavailable */
    }
  }, [key, v]);
  return [v, setV];
}

export const notifyDataChanged = () => window.dispatchEvent(new Event('meridian:data'));
