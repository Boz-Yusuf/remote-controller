import type { SavedDevice } from '../storage/savedDevice';
import { SamsungAdapter } from './samsung/SamsungAdapter';
import type { TvAdapter } from './TvAdapter';

/** Markaya göre adaptör seçilen tek yer. */
export function createAdapter(device: SavedDevice): TvAdapter {
  switch (device.brand) {
    case 'samsung':
      return new SamsungAdapter(device);
  }
}
