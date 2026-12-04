// Campaign cover with a "Change image" button: pick a photo from the phone, or a built-in one.
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { coverSource, photos, type PhotoKey } from '../lib/images';
import { colors, radius } from '../theme';
import { showDialog } from './dialog';
import { OptionSheet } from './ui';

export interface CoverValue {
  cover?: PhotoKey;
  coverUri?: string;
}

const BUILT_IN: { key: PhotoKey; label: string }[] = [
  { key: 'cover', label: 'Iced coffee' },
  { key: 'glass', label: 'Iced latte close-up' },
  { key: 'latte', label: 'Latte and croissant' },
  { key: 'kit', label: 'Tasting kit' },
];

/**
 * On the web, a picked photo is shrunk to a JPEG data URL so it fits in browser storage.
 * On iOS and Android the picker's file URI is kept as is. In production, photos go to cloud storage.
 */
async function shrinkForWeb(uri: string): Promise<string> {
  const g = globalThis as unknown as {
    Image: new () => {
      onload: () => void;
      onerror: () => void;
      src: string;
      width: number;
      height: number;
    };
    document: {
      createElement: (t: 'canvas') => {
        width: number;
        height: number;
        getContext: (k: '2d') => { drawImage: (...a: unknown[]) => void } | null;
        toDataURL: (t: string, q: number) => string;
      };
    };
  };
  return new Promise((resolve) => {
    const img = new g.Image();
    img.onload = () => {
      const scale = Math.min(1, 1200 / img.width);
      const canvas = g.document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => resolve(uri);
    img.src = uri;
  });
}

export async function pickPhoto(): Promise<string | undefined> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 9],
    quality: 0.8,
  });
  if (result.canceled || !result.assets?.[0]) return undefined;
  const uri = result.assets[0].uri;
  return Platform.OS === 'web' ? shrinkForWeb(uri) : uri;
}

export function CoverPicker({
  value,
  onChange,
  height = 140,
  testID,
}: {
  value: CoverValue;
  onChange: (next: CoverValue) => void;
  height?: number;
  testID?: string;
}) {
  const [open, setOpen] = useState(false);

  async function upload() {
    try {
      const uri = await pickPhoto();
      if (uri) onChange({ ...value, coverUri: uri });
    } catch {
      showDialog({
        title: 'Couldn’t open your photos',
        body: 'Allow photo access for Collavue in Settings, then try again.',
      });
    }
  }

  return (
    <View style={{ marginBottom: 16 }}>
      <Image source={coverSource(value)} style={[s.image, { height }]} resizeMode="cover" />
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel="Change campaign image"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [s.button, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="image-outline" size={16} color={colors.white} />
        <Text style={s.buttonText}>Change image</Text>
      </Pressable>
      <OptionSheet
        visible={open}
        title="Campaign image"
        selected={value.coverUri ? '__photo' : (value.cover ?? 'cover')}
        options={[
          {
            value: '__upload',
            label: 'Choose from your photos',
            description: 'Use your own product or campaign shot',
            left: <Ionicons name="images-outline" size={26} color={colors.primary} />,
          },
          ...(value.coverUri
            ? [
                {
                  value: '__photo',
                  label: 'Your photo',
                  left: <Image source={{ uri: value.coverUri }} style={s.thumb} />,
                },
              ]
            : []),
          ...BUILT_IN.map((b) => ({
            value: b.key,
            label: b.label,
            left: <Image source={photos[b.key]} style={s.thumb} />,
          })),
        ]}
        onSelect={(v) => {
          if (v === '__upload') {
            // Let the sheet close before the system picker opens.
            setTimeout(upload, 250);
          } else if (v !== '__photo') {
            onChange({ cover: v as PhotoKey, coverUri: undefined });
          }
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  image: { width: '100%', borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  button: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(91, 33, 182, 0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  buttonText: { color: colors.white, fontWeight: '700', fontSize: 14 },
  thumb: { width: 56, height: 36, borderRadius: 6 },
});
