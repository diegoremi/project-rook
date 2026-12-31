import type { CommsEvent, VoiceMode } from './comms';
import type { Frame } from './duo';
import type { CommsChannel } from './duo-client';
import { cavern, surface } from './havenreach';
import { acousticPath, VoiceAudio, type AcousticPath } from './voice-audio';
import { VoiceLink } from './voice-link';

type VoiceEvent = Extract<CommsEvent, { type: 'voice-link' | 'voice-signal' }>;
type Report = (mode: VoiceMode, status: string, speaking: boolean, hearing: boolean) => void;

export class ProximityVoice {
  private mode: VoiceMode = 'off';
  private path: AcousticPath;
  private audio?: VoiceAudio;
  private link?: VoiceLink;
  private connected = false;
  private held = false;
  private muted = false;
  private volume = 1;
  private timer?: number;
  private revision = 0;
  private changing = false;
  private last = '';
  private events = new AbortController();

  constructor(
    private channel: CommsChannel,
    private report: Report,
  ) {
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && this.audio) this.stop('Voz desactivada al ocultar el juego.');
      },
      { signal: this.events.signal },
    );
  }

  async choose(mode: VoiceMode) {
    if (mode === 'off') return this.stop();
    if (!this.channel.voiceAvailable || document.hidden) return;
    const revision = ++this.revision;
    this.changing = true;
    this.held = false;
    let mic: MediaStream | undefined;
    try {
      const audio = (this.audio ??= new VoiceAudio());
      audio.levels(false, false, false, false);
      if (mode === 'listen') audio.stopMic();
      await audio.resume();
      if (this.revision !== revision) return;
      if (mode !== 'listen' && !audio.hasMic) {
        this.report(mode, 'Esperando permiso para el micrófono…', false, false);
        mic = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        if (this.revision !== revision) {
          mic.getTracks().forEach((track) => track.stop());
          return;
        }
        for (const track of mic.getAudioTracks()) {
          track.enabled = false;
          track.onended = () => {
            if (audio === this.audio && audio.hasMic) this.stop('El micrófono se desconectó.');
          };
        }
        audio.input(mic);
      }
      if (this.mode === 'off') {
        if (!this.channel.send({ type: 'voice', enabled: true }))
          return this.stop('Sala desconectada.');
        this.timer = window.setInterval(() => this.sample(), 30);
      }
      this.changing = false;
      this.mode = mode;
      this.last = '';
      this.sample();
    } catch {
      mic?.getTracks().forEach((track) => track.stop());
      if (this.revision === revision)
        this.stop(
          mode === 'listen'
            ? 'El navegador no pudo reproducir audio.'
            : 'Micrófono no disponible. Revisa el permiso o elige «Solo escuchar».',
        );
    }
  }

  position({ me, peer }: Frame) {
    if (!this.channel.voiceAvailable) return;
    const world = me.below ? cavern : surface;
    this.path = acousticPath(me, peer, (x, y) => world.terrain.canStandAt(x, y));
    if (this.link && !this.path) this.unlink();
    this.mix();
  }

  receive(event: VoiceEvent) {
    const audio = this.audio;
    if (!audio || this.mode === 'off') return;
    const id = event.link;
    if (event.type === 'voice-signal') {
      if (this.link?.id === id) this.link.receive(event.signal);
      return;
    }
    this.unlink();
    if (!id || !this.path) return;
    const fail = () => this.stop('No se pudo conectar la voz. Vuelve a elegir un modo.');
    try {
      this.link = new VoiceLink(
        id,
        audio.stream,
        (signal) => {
          if (
            this.link?.id === id &&
            !this.channel.send({ type: 'voice-signal', link: id, signal })
          )
            fail();
        },
        (track) => {
          if (this.link?.id !== id) return;
          audio.listen(track);
          this.connected = true;
          this.mix();
        },
        fail,
      );
    } catch {
      fail();
    }
  }

  press(active: boolean) {
    this.held = active && this.mode === 'push' && this.connected;
    this.sample();
  }

  mute(muted: boolean) {
    this.muted = muted;
    this.mix();
  }

  setVolume(percent: number) {
    this.volume = percent / 100;
    this.mix();
  }

  private mix() {
    this.audio?.position(this.path, this.muted ? 0 : this.volume);
  }

  private sample() {
    if (this.changing || !this.audio || this.mode === 'off') return;
    const active = this.connected && !!this.path && !document.hidden;
    const { speaking, hearing } = this.audio.levels(
      active,
      this.mode === 'auto',
      this.held,
      !this.muted && this.volume > 0,
    );
    const status = !this.link
      ? 'Esperando a un compañero cercano con voz.'
      : !active
        ? 'Conectando…'
        : speaking
          ? 'Hablando'
          : hearing
            ? 'Escuchando a tu compañero'
            : this.mode === 'push'
              ? 'Mantén M o el micrófono para hablar.'
              : this.mode === 'listen'
                ? 'Escuchando · Micrófono apagado'
                : 'Detección de voz activa';
    const key = status + speaking + hearing;
    if (this.last === key) return;
    this.last = key;
    this.report(this.mode, status, speaking, hearing);
  }

  private unlink() {
    this.link?.close();
    this.link = undefined;
    this.connected = this.held = false;
    this.audio?.unlisten();
    this.sample();
  }

  stop(status = 'Voz desactivada') {
    this.revision++;
    this.changing = false;
    if (this.mode !== 'off') this.channel.send({ type: 'voice', enabled: false });
    this.mode = 'off';
    window.clearInterval(this.timer);
    this.unlink();
    this.audio?.close();
    this.audio = undefined;
    this.report('off', status, false, false);
  }

  dispose() {
    this.events.abort();
    this.stop();
  }
}
