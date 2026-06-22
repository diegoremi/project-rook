export type ConnectionState =
  | 'Connecting'
  | 'Connected'
  | 'Reconnecting'
  | 'Disconnected';

export interface ConnectionStatusLabel {
  text: string;
  cssClass: string;
}

const LABELS: Readonly<Record<ConnectionState, ConnectionStatusLabel>> = {
  Connecting: { text: 'Connecting', cssClass: 'status--connecting' },
  Connected: { text: 'Connected', cssClass: 'status--connected' },
  Reconnecting: { text: 'Reconnecting', cssClass: 'status--reconnecting' },
  Disconnected: { text: 'Disconnected', cssClass: 'status--disconnected' },
};

export function getConnectionStatusLabel(state: ConnectionState): ConnectionStatusLabel {
  return LABELS[state];
}

export function isValidConnectionState(value: string): value is ConnectionState {
  return value === 'Connecting'
    || value === 'Connected'
    || value === 'Reconnecting'
    || value === 'Disconnected';
}
