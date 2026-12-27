import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { SavedDevice } from '../../storage/savedDevice';
import type { ConnectionError, RemoteKey } from '../TvAdapter';
import { TvConnection, type OpenOptions } from '../TvConnection';
import { FakeTvAdapter } from './FakeTvAdapter';

const device: SavedDevice = { id: 'test-tv', name: 'Test TV', brand: 'samsung', ip: 'test' };

let connection: TvConnection;
/** Oluşturulan bütün adaptörler. */
let adapters: FakeTvAdapter[];
/** Son açılan bağlantının adaptörü. */
let tv: FakeTvAdapter;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  adapters = [];
  connection = new TvConnection(() => {
    const adapter = new FakeTvAdapter();
    adapters.push(adapter);
    return adapter;
  });
});

afterEach(() => {
  // Hangi durum denenirse denensin, aynı anda tek bağlantı olmalıdır.
  expect(adapters.flatMap((adapter) => adapter.violations)).toEqual([]);
  expect(adapters.filter((adapter) => adapter.isLive).length).toBeLessThanOrEqual(1);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function open(options?: OpenOptions) {
  const result = connection.open(device, options);
  tv = adapters[adapters.length - 1]!;
  return result;
}

const wait = (ms: number) => jest.advanceTimersByTime(ms);
const state = () => connection.getSnapshot().state;
const enabledKeys = () => [...connection.getSnapshot().enabledKeys].sort();
const keyFailed = () => connection.getSnapshot().keyFailed;

/** İlk deneme dahil dizideki dört denemenin de başarısız olmasını sağlar. */
function failWholeSeries() {
  for (const delay of [1000, 2000, 4000]) {
    tv.fail('unreachable');
    wait(delay);
  }
  tv.fail('unreachable');
  expect(tv.connectCount).toBe(4);
}

describe('arka plan', () => {
  test('alta alınınca kapanır, öne gelince yeniden bağlanır', () => {
    void open();
    tv.accept();

    connection.suspend();
    expect(tv.isLive).toBe(false);
    expect(state()).toEqual({ status: 'disconnected' });
    wait(60_000);
    expect(tv.connectCount).toBe(1);

    connection.resume();
    expect(tv.connectCount).toBe(2);
    tv.accept();
    expect(state()).toEqual({ status: 'connected' });

    connection.resume();
    expect(tv.connectCount).toBe(2);
  });

  test('denemeler arasında alta alınırsa bekleyen deneme iptal edilir', () => {
    void open();
    tv.fail('unreachable');
    connection.suspend();
    wait(60_000);
    expect(tv.connectCount).toBe(1);
  });

  test('arka plandayken açılan bağlantı uygulama öne gelince kurulur', async () => {
    connection.suspend();
    await open();
    expect(tv.connectCount).toBe(0);
    connection.resume();
    expect(tv.connectCount).toBe(1);
  });
});

describe('yeniden deneme', () => {
  test('kopunca hemen, sonra 1, 2 ve 4 saniye arayla dener, sonra 10 saniyede bir sessizce', () => {
    void open();
    tv.accept();
    wait(20_000);
    tv.drop();
    expect(state()).toEqual({ status: 'connecting' });
    wait(0);
    expect(tv.connectCount).toBe(2);

    let attempts = 2;
    for (const delay of [1000, 2000, 4000]) {
      tv.fail('unreachable');
      expect(state()).toEqual({ status: 'connecting' });
      wait(delay - 1);
      expect(tv.connectCount).toBe(attempts);
      wait(1);
      attempts += 1;
      expect(tv.connectCount).toBe(attempts);
    }

    const unreachable = { status: 'error', reason: 'unreachable' };
    tv.fail('unreachable');
    expect(state()).toEqual(unreachable);
    wait(9_999);
    expect(tv.connectCount).toBe(5);
    wait(1);
    expect(tv.connectCount).toBe(6);
    // Sessiz deneme sürerken "Tekrar dene" ekranda kalır, tuşlar pasiftir.
    expect(state()).toEqual(unreachable);
    expect(enabledKeys()).toEqual([]);
    tv.fail('unreachable');
    wait(10_000);
    expect(tv.connectCount).toBe(7);

    tv.fail('unreachable');
    connection.suspend();
    expect(state()).toEqual(unreachable);
    wait(60_000);
    expect(tv.connectCount).toBe(7);
    connection.resume();
    expect(tv.connectCount).toBe(8);
    expect(state()).toEqual({ status: 'connecting' });
  });

  test('bağlanıp hemen kopan TV denemeleri baştan başlatmaz', () => {
    void open();
    for (let second = 0; second < 80; second += 4) {
      if (state().status !== 'connected' && tv.isLive) tv.accept();
      if (state().status === 'connected') tv.drop();
      wait(4000);
    }
    // Dört deneme, ardından kalan sürede 10 saniyede en fazla bir sessiz deneme.
    expect(tv.connectCount).toBeGreaterThan(4);
    expect(tv.connectCount).toBeLessThanOrEqual(4 + 7);
  });

  const userActionErrors: ConnectionError[] = [
    'denied',
    'certificate',
    'credentials',
    'unsupported',
    'timeout',
  ];
  test.each(userActionErrors)('%s hatasında yalnızca kullanıcı isteyince dener', (reason) => {
    void open();
    tv.fail(reason);
    wait(60_000);
    connection.suspend();
    connection.resume();
    wait(60_000);
    expect(tv.connectCount).toBe(1);
    expect(state()).toEqual({ status: 'error', reason });

    connection.retry(device);
    expect(tv.connectCount).toBe(2);
    // Adaptör korunur: kaydedilememiş izin yalnızca onun belleğindedir.
    expect(adapters).toHaveLength(1);
  });
});

describe('sessiz deneme', () => {
  test('sonradan açılan TV’ye bağlanır, sonraki kopmada görünür biçimde dener', () => {
    void open();
    failWholeSeries();
    wait(10_000);
    tv.accept();
    expect(state()).toEqual({ status: 'connected' });

    wait(20_000);
    tv.drop();
    expect(state()).toEqual({ status: 'connecting' });
    wait(0);
    expect(tv.isLive).toBe(true);
    expect(state()).toEqual({ status: 'connecting' });
  });

  test('TV’de izin penceresi çıkarsa ikincisini açtırmaz', () => {
    void open();
    failWholeSeries();
    wait(10_000);
    tv.askApproval();
    expect(state()).toEqual({ status: 'awaitingApproval' });

    const attempts = tv.connectCount;
    tv.fail('timeout');
    wait(120_000);
    expect(tv.connectCount).toBe(attempts);
    expect(state()).toEqual({ status: 'error', reason: 'timeout' });
  });

  test('sürerken "Tekrar dene" görünür bir dizi başlatır', () => {
    void open();
    failWholeSeries();
    wait(10_000);
    connection.retry(device);
    expect(state()).toEqual({ status: 'connecting' });
    tv.fail('unreachable');
    expect(state()).toEqual({ status: 'connecting' });
  });

  test('beklerken bağlantı kapatılırsa denemez', () => {
    void open();
    failWholeSeries();
    connection.close();
    wait(60_000);
    expect(tv.connectCount).toBe(4);
  });
});

describe('TV’de izin', () => {
  test('beklenirken alta alınırsa timeout gösterilir, dönünce bağlanmaz', async () => {
    const result = open({ retry: false });
    tv.askApproval();
    connection.suspend();
    await expect(result).resolves.toEqual({ status: 'error', reason: 'timeout' });
    connection.resume();
    wait(60_000);
    expect(tv.connectCount).toBe(1);
  });

  test('beklenirken bağlantı koparsa kendiliğinden denemez', () => {
    void open();
    tv.askApproval();
    tv.fail('unreachable');
    wait(60_000);
    connection.suspend();
    connection.resume();
    expect(tv.connectCount).toBe(1);
  });

  test('reddedildiyse alta alınınca hata değişmez', () => {
    void open();
    tv.askApproval();
    tv.fail('denied');
    connection.suspend();
    expect(state()).toEqual({ status: 'error', reason: 'denied' });
  });

  test('verildikten sonra kopan bağlantı yeniden kurulur', () => {
    void open({ retry: false });
    tv.askApproval();
    tv.accept();
    tv.drop();
    wait(1000);
    expect(tv.connectCount).toBe(2);
  });
});

describe('cihaz ekleme', () => {
  test('ilk bağlantı bir kez denenir', async () => {
    const result = open({ retry: false });
    tv.fail('unreachable');
    await expect(result).resolves.toEqual({ status: 'error', reason: 'unreachable' });
    wait(60_000);
    expect(tv.connectCount).toBe(1);
  });

  test('bağlanır bağlanmaz alta alınsa da bağlandı sayılır', async () => {
    const result = open({ retry: false });
    tv.reportConnected();
    connection.suspend();
    await expect(result).resolves.toEqual({ status: 'connected' });
    connection.resume();
    expect(tv.connectCount).toBe(2);
  });

  test('vazgeçilince disconnected döner, eski adaptör yeni bağlantıyı etkilemez', async () => {
    const result = open({ retry: false });
    tv.askApproval();
    connection.close();
    await expect(result).resolves.toEqual({ status: 'disconnected' });

    const previous = tv;
    void open();
    previous.reportConnected();
    expect(state()).toEqual({ status: 'connecting' });
  });
});

describe('tuşlar', () => {
  test('bağlanırken yalnızca son basılan tutulur ve bir kez gönderilir', () => {
    void open();
    connection.sendKey('volumeUp');
    connection.sendKey('volumeUp');
    connection.sendKey('volumeDown');
    wait(2900);
    tv.accept();
    tv.warnPermissionNotSaved();
    expect(tv.sentKeys).toEqual(['volumeDown']);
    wait(5000);
    expect(tv.sentKeys).toEqual(['volumeDown']);
    expect(keyFailed()).toBe(false);
  });

  test('iki deneme arasında basılan tuş sonraki denemede gönderilir', () => {
    void open();
    tv.fail('unreachable');
    connection.sendKey('mute');
    wait(1000);
    tv.accept();
    expect(tv.sentKeys).toEqual(['mute']);
  });

  test('3 saniyede gönderilemeyen tuş atılır ve kısa süre uyarılır', () => {
    void open();
    connection.sendKey('volumeUp');
    wait(3000);
    expect(keyFailed()).toBe(true);
    tv.accept();
    expect(tv.sentKeys).toEqual([]);
    wait(3000);
    expect(keyFailed()).toBe(false);
  });

  test('alta alınınca bekleyen tuş atılır', () => {
    void open();
    connection.sendKey('volumeUp');
    connection.suspend();
    connection.resume();
    tv.accept();
    expect(tv.sentKeys).toEqual([]);
  });

  test('bağlanırken üç ses tuşu aktiftir, izin beklenirken hiçbiri', () => {
    void open();
    expect(enabledKeys()).toEqual(['mute', 'volumeDown', 'volumeUp']);
    tv.askApproval();
    expect(enabledKeys()).toEqual([]);
  });

  const connectedOnlyKeys: RemoteKey[] = ['up', 'down', 'left', 'right', 'ok', 'back', 'home'];
  test.each(connectedOnlyKeys)('%s yalnızca bağlıyken çalışır, bekletilmez', async (key) => {
    void open();
    expect(enabledKeys()).not.toContain(key);
    connection.sendKey('volumeUp');
    connection.sendKey(key);
    await jest.advanceTimersByTimeAsync(0);
    tv.accept();
    // Bekleyen ses tuşu gider, yerine bu tuş geçmez.
    expect(tv.sentKeys).toEqual(['volumeUp']);

    expect(enabledKeys()).toContain(key);
    connection.sendKey(key);
    expect(tv.sentKeys).toEqual(['volumeUp', key]);
  });

  test('bağlıyken gönderilemeyen tuş uyarılır', async () => {
    void open();
    tv.accept();
    tv.rejectKeys = true;
    connection.sendKey('mute');
    await jest.advanceTimersByTimeAsync(0);
    expect(keyFailed()).toBe(true);
  });
});

describe('ağ dönünce', () => {
  test('bitmiş dizi hemen yeniden başlar, bağlıyken bir şey olmaz', () => {
    void open();
    failWholeSeries();
    expect(state()).toEqual({ status: 'error', reason: 'unreachable' });
    connection.networkAvailable();
    expect(tv.connectCount).toBe(5);
    tv.accept();
    connection.networkAvailable();
    expect(tv.connectCount).toBe(5);
  });

  test('bekleyen deneme öne alınır, eski zamanlayıcı ikinci bir deneme açmaz', () => {
    void open();
    tv.fail('unreachable');
    connection.networkAvailable();
    expect(tv.connectCount).toBe(2);
    wait(1000);
    expect(tv.connectCount).toBe(2);
  });

  test('süren deneme bozulmaz', () => {
    void open();
    connection.networkAvailable();
    expect(tv.connectCount).toBe(1);
    tv.accept();
    expect(state()).toEqual({ status: 'connected' });
  });

  test('izin, ret, arka plan ve cihaz ekleme durumlarında denemez', () => {
    void open();
    tv.askApproval();
    tv.fail('timeout');
    connection.networkAvailable();
    expect(tv.connectCount).toBe(1);

    void open();
    tv.fail('denied');
    connection.networkAvailable();
    expect(tv.connectCount).toBe(1);

    void open();
    tv.accept();
    connection.suspend();
    connection.networkAvailable();
    expect(tv.connectCount).toBe(1);
    connection.resume();

    void open({ retry: false });
    tv.fail('unreachable');
    connection.networkAvailable();
    expect(tv.connectCount).toBe(1);
  });
});
