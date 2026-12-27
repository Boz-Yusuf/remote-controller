import { Alert } from 'react-native';

type ConfirmPermissionResetOptions = {
  onReset: () => void;
  /** Verilmezse "Tekrar dene" düğmesi çıkmaz. */
  onRetry?: () => void;
};

/** Telefondaki izin kaydı okunamayınca ne olduğunu anlatır. Kayıt ancak kullanıcı onaylarsa silinir. */
export function confirmPermissionReset({ onReset, onRetry }: ConfirmPermissionResetOptions) {
  Alert.alert(
    'Kayıtlı izin okunamadı',
    "Telefon, bu TV'yi tanımak için sakladığı bilgiyi okuyamıyor. İzni sıfırlarsan bu bilgi silinir, TV ilk kez ekleniyormuş gibi tanınır ve TV'de yeniden izin istenir. Bunu kendi ev ağındayken yap.",
    [
      { text: 'Kapat', style: 'cancel' },
      ...(onRetry ? [{ text: 'Tekrar dene', onPress: onRetry }] : []),
      { text: 'İzni sıfırla', style: 'destructive', onPress: onReset },
    ],
  );
}
