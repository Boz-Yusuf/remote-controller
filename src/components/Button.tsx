import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from '../theme';

export type ButtonProps = {
  /** Ekran okuyucunun okuduğu ad. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'surface' | 'accent';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

const variants = {
  surface: { normal: colors.surface, pressed: colors.surfacePressed },
  accent: { normal: colors.accent, pressed: colors.accentPressed },
};

/** Soluklaştırmayı ekran yapar: iç içe öğelerde opaklığın üst üste binmemesi için gruba uygulanır. */
export function Button({
  label,
  onPress,
  disabled = false,
  variant = 'surface',
  style,
  children,
}: ButtonProps) {
  const { normal, pressed: pressedColor } = variants[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        style,
        { backgroundColor: pressed ? pressedColor : normal },
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
