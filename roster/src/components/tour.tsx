// The Studio Pro tour: after upgrading, it opens each Pro feature in turn, scrolls to it and
// highlights it, with a bar to move through the steps.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type HostInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PRO_FEATURES } from '../store/plans';
import { isPro } from '../store/selectors';
import { useStore } from '../store/store';
import { colors, radius, space, type } from '../theme';
import { ProBadge } from './pro';

/** How far below the top of the scroll area a highlighted section ends up. */
const SPOT_TOP = 64;
/** Room for the tour bar when it sits at the top instead. */
const SPOT_TOP_UNDER_BAR = 190;
/** The tab bar's height above the bottom inset. */
const TAB_BAR = 66;

/** Lets a TourSpot scroll the screen it is on. Provided by Screen. */
export const ScreenScroll = createContext<{
  viewport: React.RefObject<HostInstance | null>;
  offset: React.RefObject<number>;
  scrollTo: (y: number) => void;
} | null>(null);

function useTourStep(): number | null {
  const { state } = useStore();
  const step = state.demo.proTour;
  return state.session && isPro(state) && step != null && PRO_FEATURES[step] ? step : null;
}

/** Wraps a Studio Pro section. When the tour reaches it, it scrolls into view with a glow. */
export function TourSpot({ id, children }: { id: string; children: React.ReactNode }) {
  const step = useTourStep();
  const active = step != null && PRO_FEATURES[step].spot === id;
  const ref = useRef<HostInstance>(null);
  const scroll = useContext(ScreenScroll);
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 700,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    // Wait for the screen to lay out, then bring the section below the tour bar.
    const t = setTimeout(() => {
      if (!scroll) return;
      ref.current?.measureInWindow((_x, y) => {
        scroll.viewport.current?.measureInWindow((_vx, vy) => {
          const top = PRO_FEATURES[step!].barAtTop ? SPOT_TOP_UNDER_BAR : SPOT_TOP;
          scroll.scrollTo(Math.max(0, (scroll.offset.current ?? 0) + y - vy - top));
        });
      });
    }, 450);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [active, pulse, scroll, step]);

  return (
    <View ref={ref} testID={active ? `tour-spot-${id}` : undefined}>
      {children}
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={[
            s.glow,
            { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) },
          ]}
        />
      ) : null}
    </View>
  );
}

/** Starts the tour on the first Pro feature. */
export function startProTour(setProTour: (step: number | null) => void) {
  setProTour(0);
  router.push(PRO_FEATURES[0].href as Href);
}

/** The bar shown while the tour runs: above the tab bar, or at the top for features at the bottom. */
export function ProTourBar() {
  const { actions, showToast } = useStore();
  const step = useTourStep();
  const insets = useSafeAreaInsets();
  if (step == null) return null;
  const f = PRO_FEATURES[step];
  const last = step === PRO_FEATURES.length - 1;

  function go(to: number) {
    actions.setProTour(to);
    router.push(PRO_FEATURES[to].href as Href);
  }
  function finish() {
    actions.setProTour(null);
    if (router.canDismiss()) router.dismissAll();
    showToast({
      icon: 'check',
      title: 'That’s Studio Pro',
      body: 'Every feature stays on. The plan page lists them: Account › Studio Pro.',
    });
  }

  return (
    <View
      testID="pro-tour"
      style={[
        s.bar,
        f.barAtTop ? { top: insets.top + 62 } : { bottom: Math.max(insets.bottom, 10) + TAB_BAR },
      ]}
    >
      <View style={s.head}>
        <ProBadge label="PRO TOUR" />
        <Text style={s.count} testID="pro-tour-step">
          {step + 1} of {PRO_FEATURES.length}
        </Text>
        <View style={{ flex: 1 }} />
        <Pressable
          testID="pro-tour-close"
          onPress={() => actions.setProTour(null)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="End the tour"
        >
          <Ionicons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={s.icon}>
          <Ionicons name={f.icon} size={18} color={colors.proText} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.h3} testID="pro-tour-title">
            {f.title}
          </Text>
          <Text style={[type.small, { color: colors.text, marginTop: 2 }]}>{f.tip}</Text>
        </View>
      </View>
      <View style={s.buttons}>
        {step > 0 ? (
          <Pressable
            testID="pro-tour-back"
            onPress={() => {
              actions.setProTour(step - 1);
              if (router.canGoBack()) router.back();
            }}
            style={({ pressed }) => [s.btn, s.btnGhost, pressed && { opacity: 0.7 }]}
          >
            <Text style={s.btnGhostText}>Back</Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="pro-tour-next"
          onPress={() => (last ? finish() : go(step + 1))}
          style={({ pressed }) => [s.btn, s.btnPro, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.btnProText} numberOfLines={1}>
            {last ? 'Finish' : `Next: ${PRO_FEATURES[step + 1].title}`}
          </Text>
          <Ionicons name={last ? 'checkmark' : 'arrow-forward'} size={16} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  glow: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    left: -6,
    right: -6,
    borderRadius: radius.lg + 4,
    borderWidth: 2.5,
    borderColor: colors.pro,
  },
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    zIndex: 40,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.proBorder,
    padding: 14,
    gap: 8,
    shadowColor: '#11142B',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: { fontSize: 12.5, fontWeight: '800', color: colors.proText },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.proSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 2 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  btnPro: { backgroundColor: colors.proText, flexShrink: 1 },
  btnProText: { color: colors.white, fontWeight: '800', fontSize: 14, flexShrink: 1 },
  btnGhost: { backgroundColor: colors.surfaceAlt },
  btnGhostText: { color: colors.text, fontWeight: '700', fontSize: 14 },
});
