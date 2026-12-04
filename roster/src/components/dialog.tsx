// A small cross-platform dialog. React Native's Alert does nothing on web, and the
// demo also runs in a browser preview, so Collavue uses its own.
import { useEffect, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { colors, radius, space, type } from '../theme';

export interface DialogAction {
  label: string;
  style?: 'default' | 'cancel' | 'destructive' | 'primary';
  onPress?: (input: string) => void;
}

export interface DialogOptions {
  title: string;
  body?: string;
  input?: { placeholder?: string; initial?: string; multiline?: boolean };
  actions?: DialogAction[];
}

let listener: ((d: DialogOptions | null) => void) | null = null;

export function showDialog(d: DialogOptions) {
  listener?.(d);
}

export function DialogHost() {
  const [dialog, setDialog] = useState<DialogOptions | null>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    listener = (d) => {
      setText(d?.input?.initial ?? '');
      setDialog(d);
    };
    return () => {
      listener = null;
    };
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setDialog(null);
      return true;
    });
    return () => sub.remove();
  }, [dialog]);

  if (!dialog) return null;
  const actions = dialog.actions?.length
    ? dialog.actions
    : [{ label: 'OK', style: 'primary' as const }];

  return (
    <View style={[StyleSheet.absoluteFill, s.layer]}>
      <KeyboardAvoidingView behavior="padding" style={s.backdrop}>
        <View style={s.box} accessibilityRole="alert">
          <Text style={type.h2}>{dialog.title}</Text>
          {dialog.body ? (
            <Text style={[type.body, { color: colors.textMuted, marginTop: 8 }]}>
              {dialog.body}
            </Text>
          ) : null}
          {dialog.input ? (
            <TextInput
              autoFocus
              value={text}
              onChangeText={setText}
              placeholder={dialog.input.placeholder}
              placeholderTextColor={colors.textFaint}
              multiline={dialog.input.multiline}
              style={[
                s.input,
                dialog.input.multiline && { minHeight: 90, textAlignVertical: 'top' },
              ]}
            />
          ) : null}
          <View style={s.actions}>
            {actions.map((a) => {
              const primary = a.style === 'primary';
              const destructive = a.style === 'destructive';
              return (
                <Pressable
                  key={a.label}
                  accessibilityRole="button"
                  onPress={() => {
                    setDialog(null);
                    a.onPress?.(text);
                  }}
                  style={({ pressed }) => [
                    s.action,
                    primary && { backgroundColor: colors.primary, borderColor: colors.primary },
                    destructive && { borderColor: colors.danger },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text
                    style={[
                      s.actionText,
                      primary && { color: colors.white },
                      destructive && { color: colors.danger },
                    ]}
                  >
                    {a.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  layer: { zIndex: 200, elevation: 200 },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: space.xl,
  },
  box: {
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    padding: space.xl,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  input: {
    marginTop: space.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: space.lg,
  },
  action: {
    paddingHorizontal: 16,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 16, fontWeight: '700', color: colors.text },
});
