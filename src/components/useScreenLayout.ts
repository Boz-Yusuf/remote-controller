import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

export const DESIGN_WIDTH = 390;
// Sistem yazı boyutu büyütüldüğünde yazıların tuşlardan taşmaması için üst sınır.
export const MAX_FONT_SCALE = 1.2;
const MAX_SCALE = 1.25;

/**
 * Çentik payını ve 390 birimlik tasarıma göre ölçeği verir.
 * minContentHeight verilirse içerik kaydırmadan sığacak kadar küçülür.
 */
export function useScreenLayout(minContentHeight?: number) {
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();

  const paddingTop = insets.top + 12;
  const paddingBottom = Math.max(insets.bottom + 6, 24);
  const widthScale = (frame.width - insets.left - insets.right) / DESIGN_WIDTH;
  const heightScale = minContentHeight
    ? (frame.height - paddingTop - paddingBottom) / minContentHeight
    : MAX_SCALE;

  return { paddingTop, paddingBottom, scale: Math.min(widthScale, heightScale, MAX_SCALE) };
}
