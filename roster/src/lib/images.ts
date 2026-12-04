// Demo imagery. Portraits and photos are placeholders taken from the Collavue design mockups;
// replace them with licensed images before any public release.
import type { ImageSourcePropType } from 'react-native';

export const avatars = {
  aanya: require('../../assets/images/avatar-aanya.jpg'),
  kabir: require('../../assets/images/avatar-kabir.jpg'),
  sara: require('../../assets/images/avatar-sara.jpg'),
  dev: require('../../assets/images/avatar-dev.jpg'),
} satisfies Record<string, ImageSourcePropType>;

export const photos = {
  cover: require('../../assets/images/photo-cover.jpg'),
  glass: require('../../assets/images/photo-glass.jpg'),
  kit: require('../../assets/images/photo-kit.jpg'),
  latte: require('../../assets/images/photo-latte.jpg'),
} satisfies Record<string, ImageSourcePropType>;

/** A campaign's cover: the manager's own photo if they picked one, else a built-in photo. */
export function coverSource(c: { cover?: PhotoKey; coverUri?: string }): ImageSourcePropType {
  return c.coverUri ? { uri: c.coverUri } : photos[c.cover ?? 'cover'];
}

export type AvatarKey = keyof typeof avatars;
export type PhotoKey = keyof typeof photos;
