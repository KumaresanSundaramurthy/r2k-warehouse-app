import { useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { font, lux } from '@/lib/appTheme';
import { CarouselImage, ImageCarouselModal } from '@/lib/DetailSheet';
import { avatarTone, initialsOf } from '@/lib/invoiceKit';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';

interface RowAvatarProps {
  images: CarouselImage[];
  name: string;
  size?: number;     // default 40
  radius?: number;   // default 13
  inactive?: boolean;
}

/**
 * Common list-row thumbnail / initials avatar.
 * If images are present: shows first image with a count badge; tapping opens
 * a 5-second auto-slide full-screen carousel.
 * If no images: shows an initials-based coloured avatar.
 */
export function RowAvatar({ images, name, size = 40, radius = 13, inactive = false }: RowAvatarProps) {
  const [open, setOpen] = useState(false);

  if (images.length > 0) {
    return (
      <>
        <Pressable
          onPress={(e) => { e.stopPropagation(); setOpen(true); }}
          hitSlop={4}
          style={[st.wrap, { width: size, height: size, borderRadius: radius }]}
          accessibilityRole="button"
          accessibilityLabel={`Preview ${name} images`}
        >
          <Image
            source={{ uri: images[0].url }}
            style={[st.img, { width: size, height: size, borderRadius: radius }]}
            resizeMode="cover"
          />
          {images.length > 1 && (
            <View style={st.badge}>
              <T style={st.badgeTxt}>{images.length}</T>
            </View>
          )}
        </Pressable>
        <ImageCarouselModal
          visible={open}
          images={images}
          title={name}
          onClose={() => setOpen(false)}
        />
      </>
    );
  }

  const av = avatarTone(name, inactive);
  return (
    <View style={[st.avatar, { width: size, height: size, borderRadius: radius, backgroundColor: av.bg }]}>
      <T style={[st.avatarTxt, { color: av.fg }]}>{initialsOf(name)}</T>
    </View>
  );
}

export type { RowAvatarProps };

const st = StyleSheet.create({
  wrap: { position: 'relative', flexShrink: 0 },
  img: { backgroundColor: lux.surfaceSoft },
  badge: {
    position: 'absolute', right: -4, bottom: -4,
    minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3,
    backgroundColor: lux.emerald, borderWidth: 1.5, borderColor: lux.white,
    alignItems: 'center', justifyContent: 'center',
  },
  badgeTxt: { fontFamily: font.bold, fontSize: 8.5, color: '#FFFFFF' },
  avatar: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontSize: 13, fontFamily: font.bold },
});
