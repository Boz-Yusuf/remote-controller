import Svg, { Path } from 'react-native-svg';

// Çizimler docs/design/remote-controller-design.html dosyasından gelir.
const icons = {
  power: { strokeWidth: 2.2, paths: ['M12 3v9', 'M6.6 6.8a8 8 0 1 0 10.8 0'] },
  up: { strokeWidth: 2.4, paths: ['M5 15l7-7 7 7'] },
  down: { strokeWidth: 2.4, paths: ['M5 9l7 7 7-7'] },
  left: { strokeWidth: 2.4, paths: ['M15 5l-7 7 7 7'] },
  right: { strokeWidth: 2.4, paths: ['M9 5l7 7-7 7'] },
  back: { strokeWidth: 2.1, paths: ['M9 6L4 11l5 5', 'M4 11h10a5 5 0 0 1 0 10h-2'] },
  home: { strokeWidth: 2.1, paths: ['M4 11l8-7 8 7v9h-5v-6H9v6H4z'] },
  mute: {
    strokeWidth: 2.1,
    paths: ['M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
  },
  minus: { strokeWidth: 2.4, paths: ['M5 12h14'] },
  plus: { strokeWidth: 2.4, paths: ['M5 12h14', 'M12 5v14'] },
} as const;

export type IconName = keyof typeof icons;

type IconProps = {
  name: IconName;
  size: number;
  color: string;
};

export function Icon({ name, size, color }: IconProps) {
  const { strokeWidth, paths } = icons[name];

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {paths.map((d) => (
        <Path
          key={d}
          d={d}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
