import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { findDevice } from '../adapters/findDevice';
import type { ConnectionError, ConnectionState } from '../adapters/TvAdapter';
import { Button } from '../components/Button';
import { confirmPermissionReset } from '../components/confirmPermissionReset';
import { deniedHelp } from '../components/connectionHelp';
import { Icon } from '../components/Icon';
import { TvApprovalImage } from '../components/TvApprovalImage';
import { DESIGN_WIDTH, MAX_FONT_SCALE, useScreenLayout } from '../components/useScreenLayout';
import type { SavedDevice } from '../storage/savedDevice';
import { colors, fontFamily } from '../theme';
import { errorLabel } from '../utils/errorLabel';
import { checkLocalIp, normalizeIpInput } from '../utils/localIp';

export type AddDeviceOptions = {
  /** Cihazın kayıtlı izni silinir ve TV'de yeniden izin istenir. */
  resetPermission: boolean;
};

type AddDeviceScreenProps = {
  initialIp?: string;
  /** Bağlanırken TV'de izin beklendiğini bildirir. */
  awaitingApproval: boolean;
  /**
   * Cihaza bağlanır, bağlantının son durumunu döndürür. `connected` ise bu ekran kapanır.
   * Cihaz kaydedilemezse reddedilir.
   */
  onDeviceFound: (device: SavedDevice, options: AddDeviceOptions) => Promise<ConnectionState>;
  /** Verilmezse geri düğmesi görünmez. */
  onBack?: () => void;
  onCancelApproval: () => void;
};

const ipErrors = {
  invalid: 'Geçerli bir IP adresi yaz. Örnek: 192.168.1.20',
  notLocal: 'Bu bir ev ağı adresi değil.',
};

const findErrors = {
  unreachable:
    "Cihaza ulaşılamadı. TV'nin açık ve aynı Wi-Fi'da olduğunu, IP adresini ve yerel ağ iznini kontrol et.",
  unsupported: 'Bu adresteki cihaz desteklenen bir TV değil.',
};

const connectionErrors: Record<ConnectionError, string> = {
  unreachable: "TV'ye bağlanılamadı. TV'nin açık ve aynı Wi-Fi'da olduğunu kontrol et.",
  denied: `TV izin vermedi. ${deniedHelp}`,
  timeout: "TV'de izin verilmedi. Tekrar dene ve TV'de çıkan pencereyi onayla.",
  certificate:
    "Bu TV'nin güvenlik bilgisi değişmiş. TV'nin kendi TV'n olduğundan eminsen tekrar Bağlan'a bas, TV'de yeniden izin istenecek.",
  credentials: "Bu TV'nin telefondaki izin kaydı okunamadı. Tekrar dene veya izni sıfırla.",
  unsupported: 'Bu platformda henüz desteklenmiyor.',
  unknown: 'Bağlantı kurulamadı. Tekrar dene.',
};

export function AddDeviceScreen({
  initialIp = '',
  awaitingApproval,
  onDeviceFound,
  onBack,
  onCancelApproval,
}: AddDeviceScreenProps) {
  const { paddingTop, paddingBottom, scale } = useScreenLayout();
  const styles = useMemo(() => createStyles(scale), [scale]);

  const [ip, setIp] = useState(initialIp);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [showApproval, setShowApproval] = useState(false);

  const search = useRef<AbortController | null>(null);
  /** Sertifikası değişmiş cihazın adresi. Aynı adrese yeniden bağlanmak, izni sıfırlamayı onaylar. */
  const changedCertificateIp = useRef<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const connectBottom = useRef(0);
  const visibleHeight = useRef(0);

  // Ekrandan çıkılınca süren kontrol iptal edilir.
  useEffect(() => () => search.current?.abort(), []);

  // İzin gelince cihaz kaydedilene kadar forma dönülmez, bu yüzden hal burada tutulur.
  useEffect(() => {
    if (checking && awaitingApproval) setShowApproval(true);
  }, [checking, awaitingApproval]);

  // İzin beklenirken geri gitmek yalnızca beklemekten vazgeçer.
  const handleBack = showApproval ? onCancelApproval : onBack;

  useEffect(() => {
    if (!handleBack) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [handleBack]);

  // Klavye alanı daraltınca Bağlan düğmesini görünür alana getirir.
  const keepConnectVisible = useCallback(() => {
    if (!inputRef.current?.isFocused()) return;
    const y = connectBottom.current + 16 - visibleHeight.current;
    if (y > 0) scrollRef.current?.scrollTo({ y, animated: true });
  }, []);

  // iOS'ta yerleşim, klavye animasyonu bitmeden bildirilir ve kaydırma eski sınıra takılır.
  // Bu yüzden klavye tamamen açılınca bir kez daha kaydırılır.
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', keepConnectVisible);
    return () => subscription.remove();
  }, [keepConnectVisible]);

  function showError(message: string) {
    setError(message);
    // Android hatayı accessibilityLiveRegion ile kendisi okur.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }

  /** `resetDeviceId`, kullanıcının iznini sıfırlamayı onayladığı cihazdır. */
  async function connect(resetDeviceId?: string) {
    if (checking) return;

    const check = checkLocalIp(ip);
    if (check !== 'valid') {
      showError(ipErrors[check]);
      return;
    }

    const controller = new AbortController();
    search.current = controller;
    setError('');
    setChecking(true);
    try {
      const result = await findDevice(ip, controller.signal);
      if (controller.signal.aborted) return;

      if (result.status !== 'found') {
        showError(findErrors[result.status]);
        return;
      }

      const resetPermission =
        changedCertificateIp.current === ip || resetDeviceId === result.device.id;
      changedCertificateIp.current = null;
      const connection = await onDeviceFound(result.device, { resetPermission });
      if (controller.signal.aborted || connection.status !== 'error') return;

      if (connection.reason === 'certificate') changedCertificateIp.current = ip;
      showError(connectionErrors[connection.reason]);
      if (connection.reason === 'credentials') {
        confirmPermissionReset({ onReset: () => void connect(result.device.id) });
      }
    } catch (cause) {
      console.error('Cihaz kaydedilemedi:', errorLabel(cause));
      showError('Cihaz kaydedilemedi. Tekrar dene.');
    } finally {
      setChecking(false);
      setShowApproval(false);
    }
  }

  const connectLabel = checking ? 'Kontrol ediliyor…' : 'Bağlan';

  const header = (
    <View style={styles.header}>
      {onBack && (
        <Button label="Geri" onPress={() => handleBack?.()} style={styles.back}>
          <Icon name="left" size={26 * scale} color={colors.text} />
        </Button>
      )}
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={styles.title}
      >
        Cihaz ekle
      </Text>
    </View>
  );

  if (showApproval) {
    return (
      <View style={styles.screen}>
        <View style={[styles.content, { paddingTop, paddingBottom }]}>
          {header}
          <View accessibilityLiveRegion="polite" style={styles.approval}>
            <TvApprovalImage scale={scale} />
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.approvalTitle}>
              TV'nde izin ver
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.approvalText}>
              Ekranda çıkan pencerede kumandanla "İzin Ver"i seç. Bunu yalnızca bir kez yapacaksın.
            </Text>
          </View>
          <Button label="Vazgeç" onPress={onCancelApproval} style={styles.action}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cancelText}>
              Vazgeç
            </Text>
          </Button>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        alwaysBounceVertical={false}
        contentContainerStyle={[styles.content, { paddingTop, paddingBottom }]}
        keyboardShouldPersistTaps="handled"
        onLayout={({ nativeEvent: { layout } }) => {
          visibleHeight.current = layout.height;
          keepConnectVisible();
        }}
        style={styles.scroll}
      >
        {header}
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.intro}>
          TV'n açık ve telefonunla aynı Wi-Fi ağında olsun.
        </Text>
        <View style={styles.field}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.label}>
            IP adresi
          </Text>
          <TextInput
            ref={inputRef}
            accessibilityLabel="IP adresi"
            autoComplete="off"
            autoCorrect={false}
            editable={!checking}
            keyboardAppearance="dark"
            keyboardType="decimal-pad"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            onChangeText={(text) => {
              setIp(normalizeIpInput(text));
              setError('');
            }}
            onSubmitEditing={() => void connect()}
            placeholder="192.168.1.20"
            placeholderTextColor={colors.textPlaceholder}
            selectionColor={colors.accent}
            style={styles.input}
            value={ip}
          />
          <Text
            accessible={error !== ''}
            accessibilityLiveRegion="polite"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.error}
          >
            {error}
          </Text>
        </View>
        <View
          onLayout={({ nativeEvent: { layout } }) => {
            connectBottom.current = layout.y + layout.height;
          }}
        >
          <Button
            label={connectLabel}
            onPress={() => void connect()}
            disabled={checking}
            variant="accent"
            style={[styles.action, styles.connect]}
          >
            {checking && <ActivityIndicator color={colors.onAccent} />}
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.connectText}>
              {connectLabel}
            </Text>
          </Button>
        </View>
        <View style={styles.help}>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.helpTitle}
          >
            IP adresini nerede bulurum?
          </Text>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.helpText}>
            Samsung TV ve monitörlerde: Ayarlar, Tüm Ayarlar, Bağlantı, Ağ, Ağ Durumu, IP Ayarları.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(scale: number) {
  const s = (value: number) => value * scale;

  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scroll: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      alignSelf: 'center',
      width: s(DESIGN_WIDTH),
      paddingHorizontal: s(24),
      gap: s(28),
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      // Geri düğmesi yokken de başlık aynı yükseklikte kalır.
      minHeight: s(52),
      gap: s(16),
    },
    back: {
      width: s(52),
      height: s(52),
      borderRadius: s(26),
    },
    title: {
      flexShrink: 1,
      color: colors.text,
      fontFamily,
      fontSize: s(24),
      fontWeight: '700',
      lineHeight: s(30),
    },
    intro: {
      color: colors.textGroup,
      fontFamily,
      fontSize: s(16),
      fontWeight: '500',
      lineHeight: s(24),
    },
    field: {
      gap: s(10),
    },
    label: {
      color: colors.text,
      fontFamily,
      fontSize: s(15),
      fontWeight: '700',
      lineHeight: s(20),
    },
    input: {
      height: s(64),
      paddingHorizontal: s(20),
      paddingVertical: 0,
      borderRadius: s(20),
      backgroundColor: colors.surface,
      color: colors.text,
      fontFamily,
      fontSize: s(22),
      fontVariant: ['tabular-nums'],
      fontWeight: '600',
    },
    error: {
      minHeight: s(22),
      color: colors.textError,
      fontFamily,
      fontSize: s(15),
      fontWeight: '600',
      lineHeight: s(22),
    },
    action: {
      height: s(64),
      borderRadius: s(24),
    },
    connect: {
      flexDirection: 'row',
      gap: s(12),
    },
    connectText: {
      color: colors.onAccent,
      fontFamily,
      fontSize: s(18),
      fontWeight: '800',
    },
    help: {
      marginTop: 'auto',
      padding: s(22),
      gap: s(10),
      borderRadius: s(24),
      backgroundColor: colors.surfaceMuted,
    },
    helpTitle: {
      color: colors.text,
      fontFamily,
      fontSize: s(16),
      fontWeight: '700',
      lineHeight: s(22),
    },
    helpText: {
      color: colors.textGroup,
      fontFamily,
      fontSize: s(15),
      fontWeight: '500',
      lineHeight: s(23),
    },
    approval: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: s(24),
    },
    approvalTitle: {
      color: colors.text,
      fontFamily,
      fontSize: s(24),
      fontWeight: '700',
      lineHeight: s(32),
      textAlign: 'center',
    },
    approvalText: {
      maxWidth: s(290),
      color: colors.textGroup,
      fontFamily,
      fontSize: s(16),
      fontWeight: '500',
      lineHeight: s(25),
      textAlign: 'center',
    },
    cancelText: {
      color: colors.text,
      fontFamily,
      fontSize: s(17),
      fontWeight: '700',
    },
  });
}
