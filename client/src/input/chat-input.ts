export type ChatInputAction = 'send' | 'cancel' | 'none';

export function resolveChatInputKey(key: string, hasText: boolean): ChatInputAction {
  if (key === 'Enter' && hasText) {
    return 'send';
  }
  if (key === 'Escape') {
    return 'cancel';
  }
  return 'none';
}
