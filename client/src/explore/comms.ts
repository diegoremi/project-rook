// Optional, ephemeral messages for the online playtest. Never part of a room save.
export const chatRadii = { whisper: 2, say: 7, shout: 14 } as const;
export type ChatRange = keyof typeof chatRadii;
export type VoiceMode = 'off' | 'listen' | 'push' | 'auto';
export const VOICE_RADIUS = chatRadii.say;
export type VoiceSignal =
  | { type: 'ready' }
  | { type: 'failed' }
  | { type: 'offer' | 'answer'; sdp: string };
export type VoiceMessage = { type: 'voice-signal'; link: string; signal: VoiceSignal };
export type CommsRequest =
  | { type: 'chat'; text: string; range: ChatRange }
  | { type: 'voice'; enabled: boolean }
  | VoiceMessage;
export type CommsEvent =
  | {
      type: 'chat';
      from: number;
      selected: number;
      text: string;
      range: ChatRange;
      delivered: number;
    }
  | { type: 'system'; text: string }
  | { type: 'voice-link'; link: string | null }
  | VoiceMessage;
