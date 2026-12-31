import type { VillagerEvent } from './villagers';

const clips = import.meta.glob<string>('./art/voices/*.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
});
const preference = 'project-rook.explore.villager-muted';

function mix(context: AudioContext) {
  const gain = context.createGain();
  const stereo = context.createStereoPanner();
  gain.connect(stereo).connect(context.destination);
  return { input: gain, gain: gain.gain, pan: stereo.pan };
}

// A single local channel. NPC clips never enter the microphone or proximity voice graph.
export class VillagerAudio {
  private readonly events = new AbortController();
  private silent = false;
  private focused = document.hasFocus();
  private context?: AudioContext;
  private output?: ReturnType<typeof mix>;
  private source?: AudioBufferSourceNode;
  private request?: AbortController;
  private last?: { url: string; buffer: AudioBuffer };

  constructor(private readonly urls = clips) {
    try {
      this.silent = localStorage.getItem(preference) === '1';
    } catch {
      // Storage is optional.
    }
    const { signal } = this.events;
    // Touchend also counts as activation on Safari. Retry on later gestures after interruptions.
    for (const event of ['pointerdown', 'keydown', 'touchend'])
      window.addEventListener(event, () => this.unlock(), { capture: true, passive: true, signal });
    window.addEventListener(
      'focus',
      () => {
        this.focused = true;
      },
      { signal },
    );
    window.addEventListener(
      'blur',
      () => {
        this.focused = false;
        this.stop();
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.stop();
      },
      { signal },
    );
  }

  get muted() {
    return this.silent;
  }

  setMuted(value: boolean) {
    this.silent = value;
    if (value) this.stop();
    else this.unlock();
    try {
      localStorage.setItem(preference, value ? '1' : '0');
    } catch {
      // Keep the session preference even if the browser blocks storage.
    }
  }

  private get audible() {
    return !this.silent && !this.events.signal.aborted && !document.hidden && this.focused;
  }

  private unlock() {
    if (!this.audible) return;
    const Context =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    try {
      const context = (this.context ??= new Context());
      if (context.state !== 'running')
        void context.resume().catch(() => {
          // Activation may require another user gesture. Subtitles remain available.
        });
    } catch {
      // Some browsers limit the number of open contexts. Try again on the next gesture.
    }
  }

  play({ id, line }: VillagerEvent) {
    this.stop();
    const url = this.urls[`./art/voices/${id}-${line}.mp3`];
    if (!url || !this.audible) return;
    this.unlock();
    if (!this.context) return;
    this.request = new AbortController();
    const { signal } = this.request;
    void this.start(this.context, url, signal).catch(() => {
      if (!signal.aborted) console.warn('No se pudo reproducir la voz de', id, line);
    });
  }

  private async start(context: AudioContext, url: string, signal: AbortSignal) {
    this.output ??= mix(context);
    const { gain, pan } = this.output;
    gain.cancelScheduledValues(0);
    pan.cancelScheduledValues(0);
    gain.value = 1;
    pan.value = 0;
    // Keep just the most recent line decoded for replay.
    if (this.last?.url !== url) {
      const response = await fetch(url, { signal });
      if (!response.ok) throw Error('Missing voice clip');
      const data = await response.arrayBuffer();
      if (signal.aborted) return;
      const buffer = await context.decodeAudioData(data);
      if (signal.aborted) return;
      this.last = { url, buffer };
    }
    if (!this.audible || context.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = this.last.buffer;
    source.connect(this.output.input);
    source.onended = () => {
      source.disconnect();
      if (this.source === source) this.source = undefined;
    };
    source.start();
    this.source = source;
  }

  spatial(volume: number, pan: number) {
    if (!this.output || !this.context) return;
    const now = this.context.currentTime;
    this.output.gain.setTargetAtTime(Math.min(1, Math.max(0, volume)), now, 0.025);
    this.output.pan.setTargetAtTime(Math.min(1, Math.max(-1, pan)), now, 0.035);
  }

  stop() {
    this.request?.abort();
    this.request = undefined;
    this.source?.stop();
    this.source = undefined;
  }

  dispose() {
    this.events.abort();
    this.stop();
    this.last = undefined;
    this.output = undefined;
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }
}
