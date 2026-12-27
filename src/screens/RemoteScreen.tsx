import { useMemo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ConnectionError, ConnectionState, RemoteKey } from '../adapters/TvAdapter';
import { confirmPermissionReset } from '../components/confirmPermissionReset';
import { deniedHelp } from '../components/connectionHelp';
import { Icon, type IconName } from '../components/Icon';
import { RemoteButton } from '../components/RemoteButton';
import { DESIGN_WIDTH, MAX_FONT_SCALE, useScreenLayout } from '../components/useScreenLayout';
import { colors, fontFamily } from '../theme';

type RemoteScreenProps = {
  deviceName: string;
  connectionState: ConnectionState;
  /** Bağlıyken yalnızca bu tuşlar aktiftir. */
  supportedKeys: ReadonlySet<RemoteKey>;
  /** Son basılan tuş gönderilemedi. */
  keyFailed: boolean;
  onKey: (key: RemoteKey) => void;
  onRetry: () => void;
  /** Kayıtlı izni siler ve TV'de yeniden izin ister. */
  onResetPermission: () => void;
  onPressDevice: () => void;
};

const statusViews: Record<ConnectionState['status'], { text: string; color: string }> = {
  connected: { text: 'Bağlı', color: colors.statusConnected },
  connecting: { text: 'Bağlanıyor…', color: colors.statusPending },
  awaitingApproval: { text: 'TV’de izin bekleniyor…', color: colors.statusPending },
  disconnected: { text: 'Bağlantı yok', color: colors.statusOffline },
  error: { text: 'Bağlantı yok', color: colors.statusOffline },
};

const errorTexts: Record<ConnectionError, string> = {
  unreachable: 'TV’ye ulaşılamadı',
  denied: 'TV izin vermedi',
  timeout: 'TV’de izin verilmedi',
  certificate: 'TV’nin güvenlik bilgisi değişmiş',
  credentials: 'Kayıtlı izin okunamadı',
  unsupported: 'Bu platformda henüz desteklenmiyor',
  unknown: 'Bağlanılamadı',
};

const dialKeys: RemoteKey[] = ['up', 'down', 'left', 'right', 'ok'];
const volumeKeys: RemoteKey[] = ['volumeUp', 'volumeDown'];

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
  supportedKeys,
  keyFailed,
  onKey,
  onRetry,
  onResetPermission,
  onPressDevice,
}: RemoteScreenProps) {
  const { paddingTop, paddingBottom, scale } = useScreenLayout(MIN_CONTENT_HEIGHT);
  const styles = useMemo(() => createStyles(scale), [scale]);

  const status = statusViews[connectionState.status];
  const error = connectionState.status === 'error' ? connectionState.reason : null;
  const warning = connectionState.status === 'connected' ? connectionState.warning : undefined;
  const showKeyFailed = connectionState.status === 'connected' && keyFailed;
  const statusText = getStatusText();
  const canRetry =
    connectionState.status === 'disconnected' || (error !== null && error !== 'unsupported');

  const canPressStatus = canRetry || warning !== undefined;

  function getStatusText() {
    if (error) return errorTexts[error];
    if (showKeyFailed) return 'Tuş gönderilemedi';
    if (warning === 'permissionNotSaved') return `${status.text} · İzin kaydedilemedi`;
    return status.text;
  }

  const isDisabled = (key: RemoteKey) =>
    connectionState.status !== 'connected' || !supportedKeys.has(key);
  const dimIfDisabled = (...keys: RemoteKey[]) => keys.every(isDisabled) && styles.dimmed;
  const buttonProps = (remoteKey: RemoteKey) => ({
    remoteKey,
    onKey,
    disabled: isDisabled(remoteKey),
  });

  // Yeniden denemenin tek başına çözmediği hatalarda önce ne yapılacağı anlatılır.
  function handlePressStatus() {
    if (warning === 'permissionNotSaved') {
      Alert.alert(
        'İzin kaydedilemedi',
        'Kumandayı şimdi kullanabilirsin, ama uygulamayı yeniden açtığında TV’de tekrar izin istenebilir.',
        [{ text: 'Tamam' }],
      );
    } else if (error === 'credentials') {
      confirmPermissionReset({ onReset: onResetPermission, onRetry });
    } else if (error === 'denied') {
      Alert.alert('TV izin vermedi', deniedHelp, [
        { text: 'Kapat', style: 'cancel' },
        { text: 'Tekrar dene', onPress: onRetry },
      ]);
    } else if (error === 'certificate') {
      Alert.alert(
        'TV’nin güvenlik bilgisi değişmiş',
        'Bu TV’nin kendi TV’n olduğundan eminsen cihazı yeniden ekle. TV’de tekrar izin istenecek.',
        [
          { text: 'Kapat', style: 'cancel' },
          { text: 'Yeniden ekle', onPress: onPressDevice },
        ],
      );
    } else {
      onRetry();
    }
  }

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
            <Pressable
              accessibilityRole={canPressStatus ? 'button' : undefined}
              accessibilityHint={
                warning ? 'Ayrıntıyı gösterir' : canRetry ? 'Yeniden bağlanır' : undefined
              }
              disabled={!canPressStatus}
              hitSlop={{ top: 4, bottom: 12, left: 12, right: 12 }}
              onPress={handlePressStatus}
              style={({ pressed }) => [styles.status, pressed && styles.devicePressed]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      showKeyFailed || warning ? colors.statusPending : status.color,
                  },
                ]}
              />
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                numberOfLines={2}
                style={styles.statusText}
              >
                {statusText}
                {canRetry && <Text style={styles.retryText}> · Tekrar dene</Text>}
              </Text>
            </Pressable>
          </View>
          <View style={dimIfDisabled('power')} needsOffscreenAlphaCompositing>
            <RemoteButton
              {...buttonProps('power')}
              label="Aç / kapat"
              style={styles.power}
            >
              <Icon name="power" size={26 * scale} color={colors.power} />
            </RemoteButton>
          </View>
        </View>

        <View style={[styles.dial, dimIfDisabled(...dialKeys)]} needsOffscreenAlphaCompositing>
          <RemoteButton {...buttonProps('up')} label="Yukarı" style={styles.arrow}>
            <Icon name="up" size={30 * scale} color={colors.text} />
          </RemoteButton>
          <View style={styles.dialRow}>
            <RemoteButton {...buttonProps('left')} label="Sol" style={styles.arrowSide}>
              <Icon name="left" size={30 * scale} color={colors.text} />
            </RemoteButton>
            <RemoteButton
              {...buttonProps('ok')}
              label="OK"
              variant="accent"
              style={styles.ok}
            >
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.okText}>
                OK
              </Text>
            </RemoteButton>
            <RemoteButton {...buttonProps('right')} label="Sağ" style={styles.arrowSide}>
              <Icon name="right" size={30 * scale} color={colors.text} />
            </RemoteButton>
          </View>
          <RemoteButton {...buttonProps('down')} label="Aşağı" style={styles.arrow}>
            <Icon name="down" size={30 * scale} color={colors.text} />
          </RemoteButton>
        </View>

        <View style={styles.shortcuts}>
          {shortcuts.map(({ key, icon, label }) => (
            <View
              key={key}
              style={[styles.shortcutSlot, dimIfDisabled(key)]}
              needsOffscreenAlphaCompositing
            >
              <RemoteButton {...buttonProps(key)} label={label} style={styles.shortcut}>
                <Icon name={icon} size={25 * scale} color={colors.text} />
                <Text
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  numberOfLines={1}
                  style={styles.shortcutText}
                >
                  {label}
                </Text>
              </RemoteButton>
            </View>
          ))}
        </View>

        <View style={[styles.volume, dimIfDisabled(...volumeKeys)]} needsOffscreenAlphaCompositing>
          <RemoteButton
            {...buttonProps('volumeDown')}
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
            {...buttonProps('volumeUp')}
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
    retryText: {
      color: colors.text,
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
    shortcutSlot: {
      flex: 1,
    },
    shortcut: {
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
