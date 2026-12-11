// Screen chrome shared by every screen: Collavue header, back row, five-tab bar and toasts.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { unreadCount } from '../store/selectors';
import { useStore } from '../store/store';
import { colors, space, type } from '../theme';
import { showDialog } from './dialog';
import { ScreenScroll } from './tour';
import { GuideOrb, Wordmark } from './brand';
import { ChannelIcon, OptionSheet, type IconName } from './ui';

export type TabName = 'index' | 'agencies' | 'campaigns' | 'inbox' | 'account';

const TABS: { name: TabName; label: string; icon: IconName; activeIcon: IconName }[] = [
  { name: 'index', label: 'Today', icon: 'calendar-clear-outline', activeIcon: 'calendar-clear' },
  { name: 'agencies', label: 'Agencies', icon: 'business-outline', activeIcon: 'business' },
  { name: 'campaigns', label: 'Campaigns', icon: 'megaphone-outline', activeIcon: 'megaphone' },
  {
    name: 'inbox',
    label: 'Inbox',
    icon: 'chatbox-ellipses-outline',
    activeIcon: 'chatbox-ellipses',
  },
  { name: 'account', label: 'Account', icon: 'person-outline', activeIcon: 'person' },
];

export const tabHref = (name: TabName): Href => (name === 'index' ? '/' : (`/${name}` as Href));

/** Leaves any detail screens and shows the chosen tab. */
export function goToTab(name: TabName) {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(tabHref(name));
}

export function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(showEvt, () => setVisible(true));
    const b = Keyboard.addListener(hideEvt, () => setVisible(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return visible;
}

export function TabBar({
  active,
  onSelect,
}: {
  active?: TabName;
  onSelect: (name: TabName) => void;
}) {
  const insets = useSafeAreaInsets();
  const { state } = useStore();
  const unread = unreadCount(state);
  const keyboard = useKeyboardVisible();
  if (keyboard) return null;
  return (
    <View
      style={[s.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}
      accessibilityRole="tablist"
    >
      {TABS.map((t) => {
        const isActive = t.name === active;
        const color = isActive ? colors.primary : colors.textMuted;
        return (
          <Pressable
            key={t.name}
            testID={`tab-${t.label.toLowerCase()}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={t.name === 'inbox' && unread ? `Inbox, ${unread} unread` : t.label}
            onPress={() => onSelect(t.name)}
            style={s.tabItem}
          >
            <View>
              <Ionicons name={isActive ? t.activeIcon : t.icon} size={25} color={color} />
              {t.name === 'inbox' && unread > 0 ? (
                <View style={s.badge}>
                  <Text style={s.badgeText}>{unread}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[s.tabLabel, { color, fontWeight: isActive ? '800' : '500' }]}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AppHeader() {
  const { state } = useStore();
  const unread = unreadCount(state);
  return (
    <View style={s.header}>
      <Wordmark size={24} />
      <View style={{ flex: 1 }} />
      <Pressable
        testID="guide-button"
        accessibilityRole="button"
        accessibilityLabel="Ask Collavue Guide"
        onPress={() => router.push('/guide' as Href)}
        hitSlop={8}
        style={({ pressed }) => [s.guideBtn, pressed && { opacity: 0.85 }]}
      >
        <GuideOrb size={26} />
        <Text style={s.guideLabel}>Ask Guide</Text>
      </Pressable>
      <Pressable
        testID="bell"
        accessibilityLabel={unread ? `${unread} unread messages` : 'Notifications'}
        onPress={() => {
          if (router.canDismiss()) router.dismissAll();
          router.navigate({ pathname: '/inbox', params: { unread: unread ? '1' : '0' } });
        }}
        hitSlop={10}
      >
        <Ionicons name="notifications-outline" size={27} color={colors.text} />
        {unread > 0 ? <View style={s.bellDot} /> : null}
      </Pressable>
    </View>
  );
}

export function WorkspaceSwitcher() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        style={s.workspace}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        testID="workspace"
      >
        <Ionicons name="storefront-outline" size={22} color={colors.text} />
        <Text style={[type.body, { fontSize: 18, marginLeft: 10 }]}>{state.workspace.name}</Text>
        <Ionicons name="caret-down" size={16} color={colors.text} style={{ marginLeft: 8 }} />
      </Pressable>
      <OptionSheet
        visible={open}
        title="Brand workspaces"
        selected="current"
        options={[
          {
            value: 'current',
            label: state.workspace.name,
            description: `${state.workspace.city} · ${state.subscription.plan}`,
          },
          {
            value: 'add',
            label: 'Add a brand workspace',
            description: 'Each brand has its own subscription, channels and agencies',
          },
        ]}
        onSelect={(v) => {
          if (v === 'add') {
            showDialog({
              title: 'Add a brand workspace',
              body: `Each brand workspace has its own WhatsApp Business number, PR mailbox and subscription (Studio Monthly ₹2,499 or Studio Pro ₹4,999 a month in this demo). Adding brands is switched off in the demo.`,
            });
          }
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

export function BackRow({
  label,
  icon,
  right,
  onBack,
}: {
  label?: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  onBack?: () => void;
}) {
  return (
    <View style={s.backRow}>
      <Pressable
        testID="back"
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={12}
        onPress={() => {
          if (onBack) onBack();
          else if (router.canGoBack()) router.back();
          else router.navigate('/');
        }}
      >
        <Ionicons name="arrow-back" size={26} color={colors.text} />
      </Pressable>
      {label ? (
        <View style={s.backPill}>
          {icon}
          <Text
            style={[type.body, { fontWeight: '600', marginLeft: icon ? 8 : 0 }]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      ) : null}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

/**
 * Standard screen: header, scrolling content, optional sticky footer, and the five-tab bar.
 * Tab screens get their tab bar from the tab navigator, so they leave `tab` unset.
 */
export function Screen({
  tab,
  header = true,
  children,
  scroll = true,
  footer,
  scrollRef,
}: {
  tab?: TabName;
  /** Hide the Collavue header on screens that need the height, like a conversation. */
  header?: boolean;
  children: React.ReactNode;
  scroll?: boolean;
  footer?: React.ReactNode;
  scrollRef?: React.RefObject<ScrollViewInstance | null>;
}) {
  const insets = useSafeAreaInsets();
  // The Pro tour scrolls to a highlighted section, so the screen needs a handle on its scroll
  // view: the screen's own scrollRef, if it passed one.
  const viewport = useRef<HostInstance>(null);
  const ownRef = useRef<ScrollViewInstance | null>(null);
  const listRef = scrollRef ?? ownRef;
  const offset = useRef(0);
  const scrollCtx = useMemo(
    () => ({
      viewport,
      offset,
      scrollTo: (y: number) => listRef.current?.scrollTo({ y, animated: true }),
    }),
    [listRef],
  );
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      {header ? <AppHeader /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {scroll ? (
          <View ref={viewport} style={{ flex: 1 }}>
            <ScreenScroll.Provider value={scrollCtx}>
              <ScrollView
                ref={listRef}
                style={{ flex: 1 }}
                contentContainerStyle={s.content}
                keyboardShouldPersistTaps="handled"
                onScroll={(e) => {
                  offset.current = e.nativeEvent.contentOffset.y;
                }}
                scrollEventThrottle={32}
              >
                {children}
              </ScrollView>
            </ScreenScroll.Provider>
          </View>
        ) : (
          <View style={{ flex: 1 }}>{children}</View>
        )}
        {footer ? <View style={s.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
      {tab ? <TabBar active={tab} onSelect={goToTab} /> : null}
    </View>
  );
}

export function ToastHost() {
  const { toast, dismissToast } = useStore();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <Pressable
      testID="toast"
      accessibilityRole="alert"
      onPress={() => {
        dismissToast();
        if (toast.href) router.push(toast.href as Href);
      }}
      style={[s.toast, { top: insets.top + 8 }]}
    >
      <View style={s.toastIcon}>
        {toast.icon === 'whatsapp' || toast.icon === 'email' ? (
          <ChannelIcon channel={toast.icon} size={22} />
        ) : (
          <Ionicons
            name={toast.icon === 'alert' ? 'alert-circle-outline' : 'checkmark-circle'}
            size={22}
            color={toast.icon === 'alert' ? colors.danger : colors.successText}
          />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '800' }]} numberOfLines={1}>
          {toast.title}
        </Text>
        {toast.body ? (
          <Text style={type.small} numberOfLines={2}>
            {toast.body}
          </Text>
        ) : null}
      </View>
      {toast.href ? <Ionicons name="chevron-forward" size={18} color={colors.text} /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    paddingBottom: space.md,
    gap: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  guideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: 999,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
  },
  guideLabel: { color: colors.primaryText, fontWeight: '800', fontSize: 14 },
  bellDot: {
    position: 'absolute',
    top: 1,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg,
  },
  content: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    paddingBottom: space.md,
    backgroundColor: colors.bg,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
    paddingTop: 10,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 4 },
  tabLabel: { fontSize: 12.5 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -11,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.bg,
  },
  badgeText: { color: colors.white, fontSize: 11, fontWeight: '800' },
  workspace: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.sm,
    alignSelf: 'flex-start',
  },
  backRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, gap: 14 },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: 260,
  },
  toast: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 60,
    zIndex: 100,
  },
  toastIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
