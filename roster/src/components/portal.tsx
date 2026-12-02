// Draws sheets above every screen but inside the app's own root view, so on the web
// preview they stay inside the phone frame, and on iOS and Android they cover the app.
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';

interface PortalApi {
  set: (key: string, node: React.ReactNode | null) => void;
}

const PortalContext = createContext<PortalApi | null>(null);

export function PortalHost({ children }: { children: React.ReactNode }) {
  const [nodes, setNodes] = useState<[string, React.ReactNode][]>([]);
  const set = useCallback((key: string, node: React.ReactNode | null) => {
    setNodes((prev) => {
      if (node == null) return prev.filter(([k]) => k !== key);
      const at = prev.findIndex(([k]) => k === key);
      if (at === -1) return [...prev, [key, node]];
      const next = [...prev];
      next[at] = [key, node];
      return next;
    });
  }, []);
  const api = useMemo(() => ({ set }), [set]);
  return (
    <PortalContext.Provider value={api}>
      <View style={{ flex: 1 }}>
        {children}
        {nodes.map(([key, node]) => (
          <View key={key} style={[StyleSheet.absoluteFill, s.layer]} pointerEvents="box-none">
            {node}
          </View>
        ))}
      </View>
    </PortalContext.Provider>
  );
}

/** Renders its children in the PortalHost instead of in place. */
export function Portal({ children }: { children: React.ReactNode }) {
  const api = useContext(PortalContext);
  const key = useId();
  // Hand the latest content to the host after every render.
  useEffect(() => {
    api?.set(key, children);
  });
  useEffect(() => () => api?.set(key, null), [api, key]);
  return null;
}

const s = StyleSheet.create({
  layer: { zIndex: 50, elevation: 50 },
});
