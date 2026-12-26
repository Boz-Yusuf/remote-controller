import type { RemoteKey } from '../adapters/TvAdapter';
import { Button, type ButtonProps } from './Button';

type RemoteButtonProps = Omit<ButtonProps, 'onPress' | 'disabled'> & {
  remoteKey: RemoteKey;
  onKey: (key: RemoteKey) => void;
  disabled: boolean;
};

export function RemoteButton({ remoteKey, onKey, ...buttonProps }: RemoteButtonProps) {
  return <Button {...buttonProps} onPress={() => onKey(remoteKey)} />;
}
