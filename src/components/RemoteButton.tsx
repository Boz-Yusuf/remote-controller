import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import type { RemoteKey } from '../adapters/TvAdapter';
import { colors } from '../theme';

type RemoteButtonProps = {
  remoteKey: RemoteKey;
  /** Ekran okuyucunun okuduğu ad. */
  label: string;
  onKey: (key: RemoteKey) => void;
  disabled: boolean;
  variant?: 'surface' | 'accent';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

const variants = {
  surface: { normal: colors.surface, pressed: colors.surfacePressed },
  accent: { normal: colors.accent, pressed: colors.accentPressed },
};

/** Soluklaştırmayı ekran yapar: iç içe öğelerde opaklığın üst üste binmemesi için gruba uygulanır. */
export function RemoteButton({
  remoteKey,
  label,
  onKey,
  disabled,
  variant = 'surface',
  style,
  children,
}: RemoteButtonProps) {
  const { normal, pressed: pressedColor } = variants[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => onKey(remoteKey)}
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
