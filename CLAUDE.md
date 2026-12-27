# TV Kumanda Uygulaması

Telefonu akıllı TV ve monitör kumandasına çeviren mobil uygulama. İlk hedef geliştiricinin kendi Samsung Smart Monitor'ü (Tizen). Sonra diğer markalar eklenecek ve uygulama Google Play'de yayınlanacak.

**Öncelik:** Sağlam ve hızlı bağlantı. Cihaza hemen bağlanmak ve tuşa anında tepki vermek, yeni özellik eklemekten önce gelir.

Hedef değerler (gerçek telefonda ölçülür):

- Kayıtlı cihaza bağlanma: 1 saniyenin altında
- Tuşa basınca komutun gönderilmesi: 100 ms'nin altında

**Şu anki aşama:** Aşama 2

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
- Android sanal cihazı gerçek monitöre ulaşabiliyor, ara denemeler orada yapılabilir.
- Mac'ten veya sanal cihazdan bağlanırken "No route to host" çıkarsa önce macOS Yerel Ağ iznine bakılır (Sistem Ayarları, Gizlilik ve Güvenlik, Yerel Ağ).

Komutlar:

```bash
npm test               # testler, her işin sonunda
npx expo start         # günlük geliştirme
npx expo run:ios       # iOS build, native bir şey değişince
npx expo run:android   # Android build, native bir şey değişince
```

Android build için `JAVA_HOME` (Android Studio içindeki `jbr`) ve `ANDROID_HOME` (`~/Library/Android/sdk`) tanımlı olmalıdır.

`npm audit fix --force` çalıştırılmaz, Expo'nun uyumlu paket sürümlerini bozabilir.

### Testler

- Yeniden bağlanma kuralları `src/adapters/__tests__/TvConnection.test.ts` içinde sınanır. TV'nin yerine `FakeTvAdapter.ts` geçer, gerçek ağ veya cihaz kullanılmaz.
- `jest` yalnızca geliştirme bağımlılığıdır, uygulamaya girmez. Sahte zamanlayıcıları sayesinde saniyeler süren denemeler beklenmeden sınanır. TypeScript'i `expo` ile gelen `babel-preset-expo` çevirir (`jest.config.js`).
- `jest-expo` eklenmedi, çünkü şimdilik ekran veya native modül testi yok. Gerekirse o zaman eklenir.
- Testlerin geçmesi gerçek cihazda denemenin yerini tutmaz.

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
  | 'credentials'   // telefondaki izin kaydı okunamadı
  | 'unsupported'   // bu platformda henüz desteklenmiyor
  | 'unknown';

type ConnectionWarning = 'permissionNotSaved'; // sonraki açılışta yeniden izin istenir

type ConnectionState =
  | { status: 'disconnected' }
  | { status: 'connecting' }
  | { status: 'awaitingApproval' }
  | { status: 'connected'; warning?: ConnectionWarning }
  | { status: 'error'; reason: ConnectionError };

interface TvAdapter {
  /** Bu adaptörün gönderebildiği tuşlar. Diğerleri kumandada pasif görünür. */
  readonly supportedKeys: ReadonlySet<RemoteKey>;
  /** Deneme bitince tamamlanır. Reddedilmez, sonuç `onStateChange` ile bildirilir. */
  connect(): Promise<void>;
  disconnect(): void;
  /** TV bağlı değilse veya tuş gönderilemezse `KeySendError` ile reddedilir. */
  sendKey(key: RemoteKey): Promise<void>;
  /** Dinleyici eklenince şimdiki durumla hemen çağrılır. */
  onStateChange(listener: (state: ConnectionState) => void): () => void;
}
```

Önerilen klasör yapısı:

```
src/
  adapters/
    TvAdapter.ts      # ortak arayüz ve tipler
    TvConnection.ts   # tek bağlantı, yeniden bağlanma, bekleyen tuş (markayı bilmez)
    samsung/          # Samsung protokolü ve tuş kodları
  screens/
  components/
  storage/            # kayıtlı cihazlar ve token'lar
```

Uygulama kodu `src/` altında, tasarım kaynakları `docs/design/` altındadır.

Kurallar:

- Markaya özel kod (tuş kodları, mesaj formatı, port) yalnızca kendi adaptör klasöründe durur.
- Arayüzde `if (brand === 'samsung')` gibi kontroller yazılmaz.
- Yeni marka eklemek, yeni bir adaptör yazmak demektir. Mevcut ekranlar değişmemelidir.

## Ekranlar ve akış

- **Ana ekran kumandadır** (`RemoteScreen`). Kayıtlı cihaz varsa uygulama son kullanılan cihazın kumandasıyla açılır.
- **Cihaz ekle** (`AddDeviceScreen`) kayıtlı cihaz yoksa ilk açılan ekrandır. İlk açılışta geri düğmesi görünmez.
- Şimdilik cihaz yalnızca IP yazarak eklenir. Otomatik bulma gelince aynı ekranda bulunan cihazlar listelenir, IP girişi "TV'm listede yok" altında yedek yol olarak kalır.
- İki ekleme yolu da aynı bağlantı akışını kullanır: bağlan, TV'de izin bekle, cihazı kaydet, kumandayı aç.
- Birden fazla cihaz desteği gelince cihaz, kumandanın üstündeki ada dokununca alttan açılan panelden değiştirilir. Ayrı bir "Cihazlarım" ana ekranı yapılmaz.
- Bağlantı yokken kumanda tuşları soluk ve pasiftir. Yalnızca "Bağlanıyor…" sırasında üç ses tuşu basılabilir. Sahte "Bağlı" durumu gösterilmez.
- Ses seviyesi sayı olarak gösterilmez, monitörün bu bilgiyi gönderdiği doğrulanmadı.
- Sessiz tuşunun yazısı tahminle değiştirilmez. TV'nin bildirdiği duruma göre değişmesi `docs/gelecek-ozellikler.txt` içinde.

### Tasarım kaynakları

`docs/design/` altındaki PNG dosyaları hedef görünümü, HTML dosyaları renk, ölçü ve ikon değerlerini verir. HTML uygulamaya kopyalanmaz, WebView kullanılmaz, ekranlar native bileşenlerle yazılır.

- `remote-controller-design.html` ve `remove-controller-design.png`: kumanda ekranı
- `add-device-screen.html` ve `add-device-screen.png`: cihaz ekle ekranının üç hali (form, hatalı adres, TV'de izin bekleniyor)

## Yeniden bağlanma

Kurallar `src/adapters/TvConnection.ts` içindedir, adaptörler kendiliğinden yeniden bağlanmaz.

- Uygulama arka plana geçince veya ekran kapanınca bağlantıyı biz kapatırız. Arka planda deneme yapılmaz.
- Uygulama öne gelince eski sokete güvenilmez, hemen yeni bağlantı açılır.
- Kopunca hemen, sonra 1, 2 ve 4 saniye arayla toplam 4 deneme yapılır, olmazsa "Tekrar dene" görünür. İlk açılış ve öne gelme de aynı diziyi kullanır. Dizi ancak bağlantı 10 saniye açık kaldıysa baştan başlar.
- Dizi bitince uygulama önde kaldıkça 10 saniyede bir sessizce denenir: ekranda hata ve "Tekrar dene" kalır, tuşlar pasiftir. Böylece sonradan açılan TV'ye dokunmadan bağlanılır.
- Uygulama açıkken telefon Wi-Fi'a dönünce denemeler bitmiş olsa bile dizi hemen baştan başlar. `modules/tv-socket` varsayılan ağı izler (`LocalNetworkMonitor.kt`), mobil veriye geçiş bildirilmez.
- `denied`, `certificate`, `credentials`, `unsupported` ve `timeout` hatalarında kendiliğinden denenmez, uygulama öne gelince veya ağ dönünce de.
- **TV'de izin beklenirken biten deneme kendiliğinden yenilenmez**, yoksa TV'de pencere tekrar tekrar açılır. Beklerken uygulama arka plana geçerse `timeout` gösterilir, yeni pencere ancak kullanıcı dokununca açılır.
- Bilinen istisna: geçersiz token 3 saniye sonra anlaşılıyor. Bu sürede kopma olur veya uygulamadan çıkıp dönülürse ikinci bir pencere açılabilir.
- Token'a 3 saniye cevap gelmezse TV'nin açık olup olmadığına bakılır (`PowerState`, 0,5 ve 3 saniyede). Beklemedeyse veya cevap vermiyorsa izin penceresi sanılmaz, `unreachable` sayılır ve yeniden denenir.
- Cihaz ekle ekranında ilk bağlantı bir kez denenir.
- Bağlanırken basılan son ses tuşu en fazla 3 saniye bekletilir ve bağlanınca bir kez gönderilir. Geç gitmesi şaşırtacak tuşlar (yön, OK, geri, ana ekran, açma/kapama) bekletilmez, yalnızca bağlıyken çalışır.
- Alınan izin adaptörün belleğinde de tutulur, telefona kaydedilemese bile yeniden bağlanınca pencere açılmaz.
- Soket önce düzgün kapatılır, TV 1 saniyede cevap vermezse zorla kesilir. Süre Kotlin'dedir, çünkü React Native arka planda JS zamanlayıcılarını durdurur. Yeni bağlantı açılırken kapanmakta olan soketler beklenmeden kesilir.

## Kayıtlı cihazlar

```ts
type SavedDevice = { id: string; name: string; brand: 'samsung'; ip: string };
```

- Cihaz kaydı normal uygulama deposunda durur. Şimdilik tek kayıt tutulur.
- Token bu kayda konmaz, güvenli depolamada (`expo-secure-store`) tutulur.
- Cihaz IP ile değil, değişmeyen kimliğiyle tanınır, çünkü IP değişebilir. Samsung'da kimlik `/api/v2/` cevabındaki `device.id` alanından alınır. Monitör yeniden başlayınca aynı kaldığı henüz doğrulanmadı.
- Token geçersizse uygulama takılıp kalmaz, yeniden izin ister.
- İzin kaydı (token ve parmak izi) okunamazsa bir kez daha denenir. Yine olmazsa `credentials` hatası gösterilir, kayıt yalnızca kullanıcı "İzni sıfırla"ya dokunursa silinir. Kaydın kaybolduğunu anlamak için normal depoda gizli bilgi içermeyen bir işaret (`hasCredentials.<kimlik>`) tutulur.
- TV yeni token göndermezse kayıtlı token'ın üstüne boş değer yazılmaz.
- Cihaz silinince token'ı da silinir.
- Veriler yalnızca telefonda durur, sunucuya gönderilmez.

## Samsung (Tizen) notları

### Gerçek monitörde doğrulananlar

Mac'ten `curl` ve `wscat` ile denendi (Aralık 2026):

- `http://<IP>:8001/api/v2/` cihaz bilgisini JSON olarak döndürüyor. iOS simülatöründe uygulamadan da okundu: `device.id` `uuid:` ile başlıyor, `device.name` HTML kaçışlı geliyor (`&quot;`), `device.type` içinde "Samsung" geçiyor.
- Aynı cevapta `PowerState` var: açıkken `on`. Kapatılınca yaklaşık 20 saniye `standby` dönüyor ve 8002 portu açık kalıyor. Bu sürede `ms.channel.connect` çoğunlukla geliyor, bir denemede gelmedi. Sonra monitör ağdan tamamen çıkıyor.
- Aynı cevapta `TokenAuthSupport` true dönüyor, yani monitör token ile bağlantıyı destekliyor.
- `device.id` uygulamada cihazın kimliği olarak kullanılıyor.
- `wss://<IP>:8002/api/v2/channels/samsung.remote.control?name=<base64 uygulama adı>` adresine, sertifika doğrulaması kapatılarak bağlanılıyor.
- Bağlantı onaylanınca `ms.channel.connect` mesajı geliyor, token bu mesajdaki `data.token` alanında.
- `KEY_VOLUP` komutu sesi artırıyor.
- Bağlantı sırasında `ms.remote.touchEnable` ve `ms.remote.touchDisable` mesajları da geliyor. Bunlar yok sayılır, hata sayılmaz.

Android sanal cihazından, `modules/tv-socket` ile denendi (Aralık 2026):

- Kendinden imzalı sertifikayla bağlanılıyor. Yanlış parmak izi, monitöre istek gitmeden reddediliyor.
- Soket yaklaşık 0,5 saniyede, izin verilmeden önce açılıyor. `ms.channel.connect` ancak onaydan sonra geliyor.
- `KEY_VOLUP` uygulamadan gönderilince monitörün sesi artıyor.
- Monitör ping'e cevap veriyor, 10 saniyelik ping aralığıyla bağlantı en az 3 dakika açık kaldı.
- `KEY_VOLDOWN` ve `KEY_MUTE` çalışıyor.
- Kayıtlı token'la izin penceresi çıkmadan bağlanılıyor.
- Geçersiz token'da monitör hata mesajı göndermiyor, izin penceresini yeniden açıyor.
- Kumanda ve cihaz ekle ekranlarından da denendi: üç ses tuşu, izin istemeden yeniden açılış ve aynı cihazı yeniden ekleme çalışıyor.
- Pencereye dokunulmazsa monitör yaklaşık 30 saniye sonra `ms.channel.timeOut` gönderiyor.
- Reddedilince `ms.channel.unauthorized` geliyor ve monitör uygulamayı engelliyor: sonraki denemelerde pencere çıkmadan hemen `ms.channel.unauthorized` dönüyor.

Gerçek telefonda denendi (Galaxy S24, Android 17, geliştirme sürümü, Aralık 2026):

- İzin, token ve üç ses tuşu çalışıyor. Uygulama yeniden açılınca izin istenmeden bağlanılıyor.
- Soket 50-200 ms'de açılıyor. Monitöre son saniyelerde bağlanılmışsa toplam bağlanma 220-340 ms sürüyor.
- Son bağlantının üzerinden yaklaşık 20 saniye veya daha fazla geçmişse toplam 1,5-1,7 saniye sürüyor. Fark, monitörün `ms.channel.connect` göndermesini beklemekle geçiyor. 1 saniye hedefi bu durumda tutmuyor.
- Telefonun ekranı kapanınca açık bağlantı `SocketException` ile kopuyordu. Artık bağlantıyı biz kapatıyoruz (bkz. "Yeniden bağlanma").
- Release sürümü de telefona kuruldu ve monitöre bağlandı: ses tuşları, kapatıp açma ve kısa süre alta alıp dönme sorunsuz (kullanıcı denemesi, süre ölçülmedi). Ekran kendiliğinden kapanınca bağlantı burada da kopuyor.

Otomatik yeniden bağlanma, Android sanal cihazında **sahte TV sunucusuyla** denendi (release sürümü, Aralık 2026):

- Alta alma, ekranı kapatma, kopma, ağın kesilmesi, izin beklerken ekranın kapanması ve tuş bekletme kurallara uygun çalışıyor.
- TV kapatma mesajına cevap vermeyince soket 1 saniyede zorla kapanıyor.
- Denemeler bittikten sonra açılan TV'ye dokunmadan bağlanılıyor, ekran kapalıyken deneme yapılmıyor.

Galaxy S24 ve gerçek monitörle denendi:

- 2-10 saniye altta kalıp dönünce yeniden bağlanma 190-210 ms sürdü (4 deneme), izin istenmedi.
- Monitöre en az 25 saniye bağlanılmamışsa veya önceki bağlantı uzun süre açık kalmışsa 1,4 ve 2,1 saniye sürdü (birer deneme).
- Ekran 5 saniye kapalı kalınca bağlanma 195 ms, yaklaşık 1 dakika kapalı kalınca 1,5 saniye sürdü.
- Bağlanırken basılan ses tuşu bağlanınca bir kez gitti (kullanıcı denemesi).
- Wi-Fi kapatılınca kopma hemen fark edildi, dört denemeden sonra "Tekrar dene" çıktı.
- Wi-Fi dönünce ve monitör sonradan açılınca dokunmadan bağlandı (kullanıcı denemesi).
- Monitör kapatıldıktan sonra uygulama 20-30 saniye "Bağlı" gösterebiliyor: monitör yaklaşık 20 saniye bağlantıları onaylıyor, ağdan çıkınca kopmanın fark edilmesi 10 saniyeye kadar sürüyor.
- Monitör ağdan çıkmışken dört deneme yapılıp "TV'ye ulaşılamadı" gösterildi. Monitör açılınca öne gelen uygulama 1,6 saniyede bağlandı.
- İzin penceresi açıkken telefonun ekranı kapanınca (bağlantı kapanıyor) monitördeki pencere kapanmıyor. Dönünce "TV'de izin verilmedi" yazdı, kendiliğinden denenmedi ve yeni pencere çıkmadı. "Tekrar dene" 8,7 saniyede bağladı, bu süre yeniden onay beklendiğini düşündürüyor.
- Kapalı TV'yi izin penceresinden ayırma yalnızca sahte TV'yle görüldü.

### Bağlantı kuralları

- İlk bağlantıda token gönderilmez. Alınan token güvenli depolamada saklanır, sonraki bağlantılarda adrese `&token=<token>` olarak eklenir.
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

- Normal kapanma token hatası sayılmaz, izin penceresi yeniden açılmaz.
- Bağlandıktan sonra gelen `ms.channel.unauthorized` bağlantıyı kapatır ve `denied` gösterir. Ancak bağlıyken izin monitörün Cihaz Listesi'nden kaldırılınca uygulama bunu fark etmedi: durum "Bağlı" kaldı, tuşlar monitörde etkisizdi (Aralık 2026). Uygulama bu durumu şimdilik gösteremiyor.
- Ping aralığı ve `TCP_USER_TIMEOUT` 5 saniyedir, kopma en geç yaklaşık 10 saniyede fark edilir. `TCP_USER_TIMEOUT` yalnızca Android 8 ve üstünde uygulanır. Kısa kesintide basılan tuşlar ağ dönünce yine topluca gidebilir.
- Monitör tuş komutuna cevap mesajı göndermeyebilir. Cevap gelmemesi tek başına hata sayılmaz.

### Henüz doğrulanmayanlar

Topluluk bilgisine dayanır, gerçek cihazda denenmelidir.

- Bağlantı kapandıktan sonra, açık kalan izin penceresinde verilen iznin geçerli olup olmadığı
- Uygulamada açılan ama monitörde denenmemiş tuş kodları: `KEY_UP`, `KEY_DOWN`, `KEY_LEFT`, `KEY_RIGHT`, `KEY_ENTER`, `KEY_RETURN`, `KEY_HOME`
- `KEY_POWER` (uygulamada henüz açılmadı, güç tuşu pasif)

### Bilinen riskler

- **Sertifika:** 8002 portu kendinden imzalı sertifika kullanır. React Native'in yerleşik WebSocket'i bunu büyük ihtimalle reddeder. Bu yüzden OkHttp kullanan küçük bir Kotlin Expo modülü (`modules/tv-socket`) yazıldı. İlk bağlantıda sertifikanın parmak izi kaydedilir, sonra yalnızca o sertifika kabul edilir. İstisna yalnızca kullanıcının eklediği yerel cihaza uygulanır, tüm uygulamada doğrulama kapatılmaz.
- **Şifresiz trafik:** Android varsayılan olarak `http://` ve `ws://` isteklerini engelleyebilir. Yapılandırma gerekebilir.
- **Yerel ağ izni:** Android 17'de `ACCESS_LOCAL_NETWORK` izni var. Hedef SDK 36 iken sanal cihazda ve telefonda verilmiş görünüyor. Sanal cihazda geri alınmış haldeyken uygulama yalnızca zaman aşımı gördü. Hedef SDK seçilirken güncel belgelerden kontrol edilir.
- **Açma:** Cihaz tamamen kapalıyken WebSocket çalışmayabilir. Açmak için Wake-on-LAN gerekebilir.
- **IP değişimi:** Modem cihaza yeni IP verebilir. Kayıtlı IP'ye ulaşılamazsa kullanıcıya anlaşılır mesaj gösterilir.

## Yol haritası

### Aşama 0: Protokol doğrulama (tamamlandı)

- [x] Cihaz bilgisi alınıyor
- [x] Monitöre bağlanılıyor ve token alınıyor
- [x] Ses açma komutu monitörde çalışıyor

### Aşama 1: İskelet (tamamlandı)

- [x] Expo projesi ve development build Android telefonda çalışıyor
- [x] Kumanda ekranı görsel olarak hazır (yalnızca üç ses tuşu aktif, diğerleri soluk)
- [x] Cihaz ekle ekranı: IP elle giriliyor ve cihaz kaydediliyor
- [x] Monitöre bağlanılıyor ve izin penceresi onaylanıyor
- [x] Token kaydediliyor, ikinci bağlantıda tekrar izin istenmiyor
- [x] Ses açma tuşu çalışıyor

Ses açma tuşu uygulamadan, gerçek telefonda çalışmadan diğer tuşlara geçilmez. Kumanda ve cihaz ekle ekranlarının görsel olarak önden yapılması bilinçli bir istisnadır, başka ekran eklenmez.

### Aşama 2: Kullanılabilir kumanda (şu anki aşama)

- [x] Bağlantı koptuğunda, uygulama öne geldiğinde ve ağ döndüğünde otomatik yeniden bağlanma
- [ ] Ping aralığını ve `TCP_USER_TIMEOUT` süresini 5 saniyenin altına indirmek yeniden ölçülsün
- [ ] Tüm temel tuşlar
- [ ] Monitör kapalıyken "Bağlı" yerine "TV kapalı" (`PowerState`), açma/kapama tuşuyla birlikte
- [ ] Anlaşılır hata mesajları
- [ ] Ağdaki cihazları otomatik bulma (SSDP / mDNS)
- [ ] Cihaz ekle ekranında bulunan cihazlar listesi, IP girişi "TV'm listede yok" altında
- [ ] Birden fazla kayıtlı cihaz ve cihaz seçim paneli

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

### Sonraya bırakılan düzeltmeler

- Yeni cihaz bağlanır ama cihaz kaydı yazılamazsa (`App.tsx`, `storeSavedDevice`) izin kaydı güvenli depolamada sahipsiz kalıyor.

### Sonraya bırakılan fikirler

- Kızılötesi: yalnızca IR vericisi olan Android telefonlarda, eski TV'ler ve kapalı TV'yi açmak için.

## Çalışma kuralları

- Her işin sonunda `npm test` çalıştırılır. Test geçmiyorsa iş bitmiş sayılmaz.
- Yalnızca bulunulan aşamanın işleri yapılır, sonraki aşamalar için önden kod yazılmaz.
- Küçük adımlarla ilerlenir, her adım gerçek cihazda denenir.
- Cihazda denenmemiş bir şey için "çalışıyor" denmez, neyin test edilmesi gerektiği söylenir.
- Bağlantı hataları sessizce yutulmaz. Durum kullanıcıya gösterilir ve loglanır.
- Token'lar loglara yazılmaz ve repoya eklenmez. Gerçek IP adresleri de repoya yazılmaz.
- IP adresi ve cihaz kimliği de loglanmaz. Hata nesnesi veya metni doğrudan yazılmaz, `errorLabel` ile yalnızca adı ve kodu yazılır.
- Cihazda yeni bir şey doğrulanınca bu dosyadaki ilgili not güncellenir.

## Geliştirme döngüsü

- Pano: https://app.notion.com/p/4432e68b632c814b97e8cfb40b4ad666
- Uygulama: Kumanda (yalnızca bu uygulamanın task'leriyle ilgilen)
- Kritik alanlar: TV bağlantısı, izin ve token saklama, sertifika kontrolü, Kotlin modülü

Kurallar:
- Kod işleri `/task UYG-<no>` ile yürür. Plan onaylanmadan kod yazılmaz.
- Kapsam, öncelik ve kabul kriterleri planlama sohbetinde değişir. Claude Code yalnızca durumu, raporu ve test adımlarını yazar, yeni bulduğu işleri "Fikir" olarak açar.
- "Kullanıcı testi: Gerekli" olan task'i yalnızca kullanıcı onayı "Bitti" yapar.
- `main` her zaman çalışan sürümdür.
- Bu dosyaya yalnızca kalıcı kurallar ve mimari kararlar yazılır. İş durumu Notion'dadır.
