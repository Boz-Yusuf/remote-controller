import Svg, { Path, Rect } from 'react-native-svg';

import { colors } from '../theme';

/** Çizim docs/design/add-device-screen.html dosyasından gelir. */
export function TvApprovalImage({ scale }: { scale: number }) {
  return (
    <Svg width={132 * scale} height={108 * scale} viewBox="0 0 132 108" fill="none">
      <Rect x={4} y={4} width={124} height={78} rx={12} fill={colors.surface} />
      <Path
        d="M44 104h44M66 82v22"
        stroke={colors.tvStand}
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M48 43l12 12 24-24"
        stroke={colors.accent}
        strokeWidth={7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
