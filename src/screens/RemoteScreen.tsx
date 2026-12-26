import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ConnectionState, RemoteKey } from '../adapters/TvAdapter';
import { Icon, type IconName } from '../components/Icon';
import { RemoteButton } from '../components/RemoteButton';
import { DESIGN_WIDTH, MAX_FONT_SCALE, useScreenLayout } from '../components/useScreenLayout';
import { colors, fontFamily } from '../theme';

type RemoteScreenProps = {
  deviceName: string;
  connectionState: ConnectionState;
  onKey: (key: RemoteKey) => void;
  onPressDevice: () => void;
};

const statusViews: Record<ConnectionState['status'], { text: string; color: string }> = {
  connected: { text: 'Bağlı', color: colors.statusConnected },
  connecting: { text: 'Bağlanıyor…', color: colors.statusPending },
  awaitingApproval: { text: 'TV’de izin bekleniyor…', color: colors.statusPending },
  disconnected: { text: 'Bağlantı yok', color: colors.statusOffline },
  error: { text: 'Bağlantı yok', color: colors.statusOffline },
};

const shortcuts: { key: RemoteKey; icon: IconName; label: string }[] = [
  { key: 'back', icon: 'back', label: 'Geri' },
  { key: 'home', icon: 'home', label: 'Ana ekran' },
  { key: 'mute', icon: 'mute', label: 'Sessiz' },
];

// Dört bölümün toplam yüksekliği (60 + 312 + 84 + 116) ve aralarında en az 20'şer boşluk.
const MIN_CONTENT_HEIGHT = 572 + 3 * 20;

export function RemoteScreen({
  deviceName,
  connectionState,
  onKey,
  onPressDevice,
}: RemoteScreenProps) {
  const { paddingTop, paddingBottom, scale } = useScreenLayout(MIN_CONTENT_HEIGHT);
  const styles = useMemo(() => createStyles(scale), [scale]);

  const status = statusViews[connectionState.status];
  const disabled = connectionState.status !== 'connected';
  const dimmed = disabled && styles.dimmed;
  const buttonProps = { onKey, disabled };

  return (
    <View style={[styles.screen, { paddingTop, paddingBottom }]}>
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={deviceName}
              accessibilityHint="Cihazın IP adresini değiştirir"
              hitSlop={{ top: 12, bottom: 8, left: 12, right: 12 }}
              onPress={onPressDevice}
              style={({ pressed }) => [styles.device, pressed && styles.devicePressed]}
            >
              <Text
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                numberOfLines={1}
                style={styles.title}
              >
                {deviceName}
              </Text>
            </Pressable>
            <View style={styles.status}>
              <View style={[styles.statusDot, { backgroundColor: status.color }]} />
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                numberOfLines={1}
                style={styles.statusText}
              >
                {status.text}
              </Text>
            </View>
          </View>
          <View style={dimmed} needsOffscreenAlphaCompositing>
            <RemoteButton
              {...buttonProps}
              remoteKey="power"
              label="Aç / kapat"
              style={styles.power}
            >
              <Icon name="power" size={26 * scale} color={colors.power} />
            </RemoteButton>
          </View>
        </View>

        <View style={[styles.dial, dimmed]} needsOffscreenAlphaCompositing>
          <RemoteButton {...buttonProps} remoteKey="up" label="Yukarı" style={styles.arrow}>
            <Icon name="up" size={30 * scale} color={colors.text} />
          </RemoteButton>
          <View style={styles.dialRow}>
            <RemoteButton {...buttonProps} remoteKey="left" label="Sol" style={styles.arrowSide}>
              <Icon name="left" size={30 * scale} color={colors.text} />
            </RemoteButton>
            <RemoteButton
              {...buttonProps}
              remoteKey="ok"
              label="OK"
              variant="accent"
              style={styles.ok}
            >
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.okText}>
                OK
              </Text>
            </RemoteButton>
            <RemoteButton {...buttonProps} remoteKey="right" label="Sağ" style={styles.arrowSide}>
              <Icon name="right" size={30 * scale} color={colors.text} />
            </RemoteButton>
          </View>
          <RemoteButton {...buttonProps} remoteKey="down" label="Aşağı" style={styles.arrow}>
            <Icon name="down" size={30 * scale} color={colors.text} />
          </RemoteButton>
        </View>

        <View style={[styles.shortcuts, dimmed]} needsOffscreenAlphaCompositing>
          {shortcuts.map(({ key, icon, label }) => (
            <RemoteButton
              {...buttonProps}
              key={key}
              remoteKey={key}
              label={label}
              style={styles.shortcut}
            >
              <Icon name={icon} size={25 * scale} color={colors.text} />
              <Text
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                numberOfLines={1}
                style={styles.shortcutText}
              >
                {label}
              </Text>
            </RemoteButton>
          ))}
        </View>

        <View style={[styles.volume, dimmed]} needsOffscreenAlphaCompositing>
          <RemoteButton
            {...buttonProps}
            remoteKey="volumeDown"
            label="Sesi kıs"
            style={styles.volumeButton}
          >
            <Icon name="minus" size={36 * scale} color={colors.text} />
          </RemoteButton>
          <Text
            accessible={false}
            importantForAccessibility="no"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.volumeText}
          >
            Ses
          </Text>
          <RemoteButton
            {...buttonProps}
            remoteKey="volumeUp"
            label="Sesi aç"
            style={styles.volumeButton}
          >
            <Icon name="plus" size={36 * scale} color={colors.text} />
          </RemoteButton>
        </View>
      </View>
    </View>
  );
}

function createStyles(scale: number) {
  const s = (value: number) => value * scale;

  return StyleSheet.create({
    screen: {
      flex: 1,
      alignItems: 'center',
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
      width: s(DESIGN_WIDTH),
      paddingHorizontal: s(24),
      justifyContent: 'space-between',
    },
    dimmed: {
      opacity: 0.5,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: s(16),
    },
    headerText: {
      flex: 1,
      gap: s(6),
    },
    device: {
      alignSelf: 'flex-start',
    },
    devicePressed: {
      opacity: 0.6,
    },
    title: {
      color: colors.text,
      fontFamily,
      fontSize: s(22),
      fontWeight: '700',
      lineHeight: s(28),
    },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: s(8),
    },
    statusDot: {
      width: s(9),
      height: s(9),
      borderRadius: s(4.5),
    },
    statusText: {
      flexShrink: 1,
      color: colors.textStatus,
      fontFamily,
      fontSize: s(15),
      fontWeight: '600',
      lineHeight: s(20),
    },
    power: {
      width: s(60),
      height: s(60),
      borderRadius: s(30),
    },
    dial: {
      alignSelf: 'center',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: s(312),
      height: s(312),
      paddingVertical: s(8),
      borderRadius: s(156),
      backgroundColor: colors.surface,
    },
    dialRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      alignSelf: 'stretch',
      paddingHorizontal: s(8),
    },
    arrow: {
      width: s(104),
      height: s(80),
      borderRadius: s(32),
    },
    arrowSide: {
      width: s(80),
      height: s(104),
      borderRadius: s(32),
    },
    ok: {
      width: s(120),
      height: s(120),
      borderRadius: s(60),
    },
    okText: {
      color: colors.onAccent,
      fontFamily,
      fontSize: s(26),
      fontWeight: '800',
    },
    shortcuts: {
      flexDirection: 'row',
      gap: s(12),
    },
    shortcut: {
      flex: 1,
      height: s(84),
      gap: s(8),
      borderRadius: s(24),
    },
    shortcutText: {
      color: colors.text,
      fontFamily,
      fontSize: s(14),
      fontWeight: '600',
    },
    volume: {
      flexDirection: 'row',
      height: s(116),
      borderRadius: s(36),
      backgroundColor: colors.surface,
    },
    volumeButton: {
      flex: 1,
      borderRadius: s(36),
    },
    volumeText: {
      alignSelf: 'center',
      width: s(64),
      color: colors.textGroup,
      fontFamily,
      fontSize: s(17),
      fontWeight: '700',
      textAlign: 'center',
    },
  });
}
