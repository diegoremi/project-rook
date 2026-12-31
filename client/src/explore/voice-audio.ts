import { VOICE_RADIUS } from './comms';
import type { PlayerView } from './duo';
import { distance, hasSight, type Walkable } from './motion';

type Location = Pick<PlayerView, 'below' | 'tile' | 'position'>;
const falloff = [1, 1, 1, 0.85, 0.7, 0.5, 0.3, 0.15, 0];

export function acousticPath(me: Location, peer: Location | undefined, open: Walkable) {
  // Only confirmed tiles decide the boundary. Interpolation softens audible steps.
  if (!peer || peer.below !== me.below || distance(me.tile, peer.tile) > VOICE_RADIUS) return;
  const gap = Math.min(VOICE_RADIUS, distance(me.position, peer.position));
  const near = Math.floor(gap);
  const blend = gap - near;
  const level = falloff[near] * (1 - blend) + falloff[near + 1] * blend;
  const wall = !hasSight(me.tile, peer.tile, open);
  return {
    volume: level * (wall ? 0.35 : 1),
    pan: Math.max(-0.85, Math.min(0.85, (peer.position.x - me.position.x) / VOICE_RADIUS)),
    cutoff: wall ? 950 : 18000,
    echo: me.below ? 0.11 : 0,
  };
}
export type AcousticPath = ReturnType<typeof acousticPath>;

// A short hold keeps normal pauses between syllables from chopping off words.
class SpeechMeter {
  private samples = new Float32Array(1024);
  private until = 0;
  readonly analyser: AnalyserNode;
  constructor(context: AudioContext) {
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = this.samples.length;
  }
  speaking(now: number) {
    this.analyser.getFloatTimeDomainData(this.samples);
    let power = 0;
    for (const sample of this.samples) power += sample * sample;
    if (power > this.samples.length * 0.012 ** 2) this.until = now + 225;
    return now < this.until;
  }
}

export class VoiceAudio {
  private context = new AudioContext();
  private publication = this.context.createMediaStreamDestination();
  private micMeter = new SpeechMeter(this.context);
  private peerMeter = new SpeechMeter(this.context);
  private gate = this.context.createGain();
  private filter = this.context.createBiquadFilter();
  private panner = this.context.createStereoPanner();
  private gain = this.context.createGain();
  private echo = this.context.createGain();
  private mic?: MediaStreamAudioSourceNode;
  private remote?: MediaStreamAudioSourceNode;
  private element = new Audio();

  constructor() {
    this.publication.channelCount = 1;
    this.gain.gain.value = this.gate.gain.value = this.echo.gain.value = 0;
    const lookahead = this.context.createDelay();
    lookahead.delayTime.value = 0.055;
    this.micMeter.analyser.connect(lookahead).connect(this.gate).connect(this.publication);
    const reflection = this.context.createDelay();
    reflection.delayTime.value = 0.075;
    this.filter.type = 'lowpass';
    this.filter.Q.value = -3;
    this.peerMeter.analyser.connect(this.filter).connect(this.panner).connect(this.gain);
    this.panner.connect(reflection).connect(this.echo).connect(this.gain);
    this.gain.connect(this.context.destination);
    // Some browsers require an attached media element to pull remote samples.
    // Only the spatial mix plays through the speakers.
    this.element.muted = true;
  }

  get stream() {
    return this.publication.stream;
  }
  get hasMic() {
    return !!this.mic;
  }

  resume() {
    return this.context.resume();
  }

  input(stream: MediaStream) {
    this.mic = this.context.createMediaStreamSource(stream);
    this.mic.connect(this.micMeter.analyser);
  }

  stopMic() {
    this.gate.gain.value = 0;
    if (!this.mic) return;
    this.mic.disconnect();
    for (const track of this.mic.mediaStream.getTracks()) track.stop();
    this.mic = undefined;
  }

  listen(track: MediaStreamTrack) {
    this.unlisten();
    const stream = new MediaStream([track]);
    this.element.srcObject = stream;
    void this.element.play().catch(() => {});
    this.remote = this.context.createMediaStreamSource(stream);
    this.remote.connect(this.peerMeter.analyser);
  }

  unlisten() {
    this.gain.gain.cancelScheduledValues(0);
    this.gain.gain.value = 0;
    this.remote?.disconnect();
    this.remote = undefined;
    this.element.srcObject = null;
    this.gate.gain.value = 0;
  }

  position(path: AcousticPath, volume: number) {
    const now = this.context.currentTime;
    const level = (path?.volume ?? 0) * volume;
    if (!level) {
      this.gain.gain.cancelScheduledValues(now);
      this.gain.gain.value = 0;
    } else this.gain.gain.setTargetAtTime(level, now, 0.025);
    if (!path) return;
    this.filter.frequency.setTargetAtTime(path.cutoff, now, 0.03);
    this.panner.pan.setTargetAtTime(path.pan, now, 0.035);
    this.echo.gain.setTargetAtTime(path.echo, now, 0.03);
  }

  levels(active: boolean, auto: boolean, held: boolean, audible: boolean) {
    const now = performance.now();
    const capture = active && (auto || held);
    if (this.mic) {
      const [track] = this.mic.mediaStream.getAudioTracks();
      if (track.enabled !== capture) track.enabled = capture;
    }
    const speaking = !!this.mic && capture && (auto ? this.micMeter.speaking(now) : held);
    this.gate.gain.value = speaking ? 1 : 0;
    const hearing = active && audible && !!this.remote && this.peerMeter.speaking(now);
    return { speaking, hearing };
  }

  close() {
    this.stopMic();
    this.unlisten();
    for (const track of this.stream.getTracks()) track.stop();
    void this.context.close().catch(() => {});
  }
}
