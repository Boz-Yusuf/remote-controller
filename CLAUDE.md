# TV Kumanda Uygulaması

Telefonu akıllı TV ve monitör kumandasına çeviren mobil uygulama. İlk hedef geliştiricinin kendi Samsung Smart Monitor'ü (Tizen). Sonra diğer markalar eklenecek ve uygulama Google Play'de yayınlanacak.

**Öncelik:** Sağlam ve hızlı bağlantı. Cihaza hemen bağlanmak ve tuşa anında tepki vermek, yeni özellik eklemekten önce gelir.

Hedef değerler (gerçek telefonda ölçülür):

- Kayıtlı cihaza bağlanma: 1 saniyenin altında
- Tuşa basınca komutun gönderilmesi: 100 ms'nin altında

**Şu anki aşama:** Aşama 1

## Teknolojiler

- React Native + Expo
- TypeScript (strict)
- Expo development build. **Expo Go kullanılmaz**, çünkü özel native modüllere ihtiyaç olacak.
- Native modüller önce Android için Kotlin ile yazılır. iOS (Swift) sonraya bırakılır.

Yeni bir kütüphane eklemeden önce nedenini açıkla ve onay al.

## Geliştirme ortamı

- Geliştirme Mac'te yapılır.
- Ekranlar iPhone simülatöründe denenebilir.
- Bağlantı, izin, token ve hız **gerçek Android telefonda** denenir. Simülatör veya emülatör sonucu yeterli sayılmaz.

Komutlar:

```bash
npx expo start         # günlük geliştirme
npx expo run:ios       # iOS build, native bir şey değişince
npx expo run:android   # Android build, native bir şey değişince
```

`npm audit fix --force` çalıştırılmaz, Expo'nun uyumlu paket sürümlerini bozabilir.

## Mimari

Her marka ayrı bir adaptördür. Arayüz ve uygulama mantığı hangi markaya bağlı olduğunu bilmez, sadece ortak arayüzü kullanır. Telefon ile TV aynı yerel ağda doğrudan konuşur, arada sunucu yoktur.

```ts
type RemoteKey =
  | 'power' | 'volumeUp' | 'volumeDown' | 'mute'
  | 'up' | 'down' | 'left' | 'right' | 'ok'
  | 'back' | 'home';

type ConnectionError =
  | 'unreachable'   // cihaza ulaşılamadı
  | 'denied'        // kullanıcı TV'de izin vermedi
  | 'timeout'       // izin penceresi veya bağlantı zaman aşımına uğradı
  | 'certificate'   // sertifika kabul edilmedi veya değişti
  | 'unknown';

type ConnectionState =
  | { status: 'disconnected' }
  | { status: 'connecting' }
  | { status: 'awaitingApproval' }
  | { status: 'connected' }
  | { status: 'error'; reason: ConnectionError };

interface TvAdapter {
  connect(): Promise<void>;
  disconnect(): void;
  sendKey(key: RemoteKey): Promise<void>;
  onStateChange(listener: (state: ConnectionState) => void): () => void;
}
```

Önerilen klasör yapısı:

```
src/
  adapters/
    TvAdapter.ts      # ortak arayüz ve tipler
    samsung/          # Samsung protokolü ve tuş kodları
  screens/
  components/
  storage/            # kayıtlı cihazlar ve token'lar
```

Kurallar:

- Markaya özel kod (tuş kodları, mesaj formatı, port) yalnızca kendi adaptör klasöründe durur.
- Arayüzde `if (brand === 'samsung')` gibi kontroller yazılmaz.
- Yeni marka eklemek, yeni bir adaptör yazmak demektir. Mevcut ekranlar değişmemelidir.

## Samsung (Tizen) notları

### Gerçek monitörde doğrulananlar

Mac'ten `curl` ve `wscat` ile denendi (Aralık 2026):

- `http://<IP>:8001/api/v2/` cihaz bilgisini JSON olarak döndürüyor.
- `wss://<IP>:8002/api/v2/channels/samsung.remote.control?name=<base64 uygulama adı>` adresine, sertifika doğrulaması kapatılarak bağlanılıyor.
- Bağlantı onaylanınca `ms.channel.connect` mesajı geliyor, token bu mesajdaki `data.token` alanında.
- `KEY_VOLUP` komutu sesi artırıyor.
- Bağlantı sırasında `ms.remote.touchEnable` ve `ms.remote.touchDisable` mesajları da geliyor. Bunlar yok sayılır, hata sayılmaz.

### Bağlantı kuralları

- İlk bağlantıda token gönderilmez. Alınan token saklanır, sonraki bağlantılarda adrese `&token=<token>` olarak eklenir.
- **`ms.channel.connect` gelmeden tuş komutu gönderilmez.** Soketin açılması bağlantının hazır olduğu anlamına gelmez.
- Tuş mesajı:

```json
{
  "method": "ms.remote.control",
  "params": {
    "Cmd": "Click",
    "DataOfCmd": "KEY_VOLUP",
    "Option": "false",
    "TypeOfRemote": "SendRemoteKey"
  }
}
```

- Monitör tuş komutuna cevap mesajı göndermeyebilir. Cevap gelmemesi tek başına hata sayılmaz.

### Henüz doğrulanmayanlar

Topluluk bilgisine dayanır, gerçek cihazda denenmelidir.

- Token'la bağlanınca izin penceresinin tekrar çıkmaması
- İzin reddedilince `ms.channel.unauthorized`, süre dolunca `ms.channel.timeOut` mesajının gelmesi
- Diğer tuş kodları: `KEY_VOLDOWN`, `KEY_MUTE`, `KEY_POWER`, `KEY_UP`, `KEY_DOWN`, `KEY_LEFT`, `KEY_RIGHT`, `KEY_ENTER`, `KEY_RETURN`, `KEY_HOME`

### Bilinen riskler

- **Sertifika:** 8002 portu kendinden imzalı sertifika kullanır. React Native'in yerleşik WebSocket'i bunu büyük ihtimalle reddeder. Plan: OkHttp kullanan küçük bir Kotlin Expo modülü. İlk bağlantıda sertifikanın parmak izi kaydedilir, sonra yalnızca o sertifika kabul edilir. İstisna yalnızca kullanıcının eklediği yerel cihaza uygulanır, tüm uygulamada doğrulama kapatılmaz.
- **Şifresiz trafik:** Android varsayılan olarak `http://` ve `ws://` isteklerini engelleyebilir. Yapılandırma gerekebilir.
- **Yerel ağ izni:** Yeni Android sürümleri yerel ağa erişim için ayrı izin isteyebilir. Hedef SDK seçilirken güncel belgelerden kontrol edilir.
- **Açma:** Cihaz tamamen kapalıyken WebSocket çalışmayabilir. Açmak için Wake-on-LAN gerekebilir.
- **IP değişimi:** Modem cihaza yeni IP verebilir. Kayıtlı IP'ye ulaşılamazsa kullanıcıya anlaşılır mesaj gösterilir.

## Yol haritası

### Aşama 0: Protokol doğrulama (tamamlandı)

- [x] Cihaz bilgisi alınıyor
- [x] Monitöre bağlanılıyor ve token alınıyor
- [x] Ses açma komutu monitörde çalışıyor

### Aşama 1: İskelet (şu anki aşama)

- [ ] Expo projesi ve development build Android telefonda çalışıyor
- [ ] IP adresi elle giriliyor
- [ ] Monitöre bağlanılıyor ve izin penceresi onaylanıyor
- [ ] Token kaydediliyor, ikinci bağlantıda tekrar izin istenmiyor
- [ ] Ses açma tuşu çalışıyor

Ses açma tuşu uygulamadan, gerçek telefonda çalışmadan diğer tuşlara ve tasarıma geçilmez.

### Aşama 2: Kullanılabilir kumanda

- [ ] Bağlantı koptuğunda ve uygulama öne geldiğinde otomatik yeniden bağlanma
- [ ] Tüm temel tuşlar
- [ ] Anlaşılır hata mesajları
- [ ] Ağdaki cihazları otomatik bulma (SSDP / mDNS)

### Aşama 3: Diğer markalar

- [ ] LG
- [ ] Roku
- [ ] Android TV / Google TV (kodla eşleştirme ve şifreli bağlantı)

### Aşama 4: Google Play

- [ ] Arayüz cilası
- [ ] Gelir modeli kararı
- [ ] Nötr uygulama adı ve ikonu (marka adı veya logosu kullanılmaz)
- [ ] Android paket adı (tire içeremez, yayından sonra değiştirilemez)
- [ ] Mağaza sayfası ve gizlilik politikası

### Sonraya bırakılan fikirler

- Kızılötesi: yalnızca IR vericisi olan Android telefonlarda, eski TV'ler ve kapalı TV'yi açmak için.

## Çalışma kuralları

- Yalnızca bulunulan aşamanın işleri yapılır, sonraki aşamalar için önden kod yazılmaz.
- Küçük adımlarla ilerlenir, her adım gerçek cihazda denenir.
- Cihazda denenmemiş bir şey için "çalışıyor" denmez, neyin test edilmesi gerektiği söylenir.
- Bağlantı hataları sessizce yutulmaz. Durum kullanıcıya gösterilir ve loglanır.
- Token'lar loglara yazılmaz ve repoya eklenmez. Gerçek IP adresleri de repoya yazılmaz.
- Cihazda yeni bir şey doğrulanınca bu dosyadaki ilgili not güncellenir.