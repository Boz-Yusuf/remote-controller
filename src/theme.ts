// Değerler docs/design altındaki HTML dosyalarından gelir.
export const colors = {
  background: '#131518',
  surface: '#24282D',
  surfacePressed: '#343A41',
  surfaceMuted: '#1C1F23',
  accent: '#FFB454',
  accentPressed: '#FFC87F',
  onAccent: '#1D1303',
  text: '#EEF0F2',
  textStatus: '#A9B0B8',
  textGroup: '#B9C0C7',
  textPlaceholder: '#959DA6',
  textError: '#FF9B87',
  tvStand: '#4A5159',
  power: '#FF8A73',
  statusConnected: '#6FD08C',
  statusPending: '#FFB454',
  statusOffline: '#FF8A73',
} as const;

// Dosyalar app.json içindeki expo-font eklentisiyle uygulamaya gömülür.
export const fontFamily = 'Manrope';
