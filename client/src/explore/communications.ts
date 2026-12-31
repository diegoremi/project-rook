import type { ChatRange, CommsEvent } from './comms';
import { CommsPanel } from './comms-panel';
import type { Frame } from './duo';
import type { CommsChannel } from './duo-client';
import { heroes } from './equipment';
import type { Tile } from './motion';
import { ProximityVoice } from './proximity-voice';

type View = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };
type Rect = { x: number; y: number; width: number; height: number };

class Speech {
  private node = document.createElement('div');
  private text = '';
  private until = 0;
  private speaking = false;

  constructor(mine: boolean) {
    this.node.className = 'speech' + (mine ? ' mine' : '');
    this.node.setAttribute('aria-hidden', 'true');
    this.node.hidden = true;
    document.body.append(this.node);
  }

  say(text: string, range: ChatRange) {
    const chars = Array.from(text);
    this.text = chars.length > 90 ? chars.slice(0, 89).join('') + '…' : text;
    this.node.dataset.range = range;
    this.until = performance.now() + 4600;
    this.update();
  }

  clear() {
    if (!this.text) return;
    this.text = '';
    this.update();
  }

  talking(value: boolean) {
    if (value === this.speaking) return;
    this.speaking = value;
    this.node.classList.toggle('talking', value);
    this.update();
  }

  private update() {
    this.node.textContent = this.text || (this.speaking ? 'Hablando' : '');
    this.node.hidden = !this.node.textContent;
  }

  render(camera: View, feet?: Tile, avoid?: Rect) {
    if (this.text && performance.now() >= this.until) this.clear();
    if (!this.text && !this.speaking) return;
    const { width, height, zoom, scrollX, scrollY } = camera;
    const cx = feet ? (feet.x - scrollX - width / 2) * zoom + width / 2 : -1;
    const cy = feet ? (feet.y - scrollY - height / 2) * zoom + height / 2 : -1;
    this.node.hidden = cx < 0 || cx > width || cy < 0 || cy > height;
    if (this.node.hidden) return;
    const w = this.node.offsetWidth;
    const h = this.node.offsetHeight;
    const x = Math.round(Math.max(5, Math.min(width - w - 5, cx - w / 2)));
    let y = Math.round(cy - 91 * zoom - 6 - h);
    if (
      avoid &&
      x < avoid.x + avoid.width &&
      x + w > avoid.x &&
      y + h >= avoid.y &&
      y <= avoid.y + avoid.height
    )
      y = avoid.y - h - 4;
    if (y < 4) y = Math.min(height - h - 4, Math.round(cy + 14 * zoom));
    this.node.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
    return { x, y, width: w, height: h };
  }

  dispose() {
    this.node.remove();
  }
}

export class Communications {
  private panel: CommsPanel;
  private voice: ProximityVoice;
  private mine = new Speech(true);
  private other = new Speech(false);
  private muted = false;
  private below?: boolean;
  private peer?: number;

  constructor(
    private channel: CommsChannel,
    stop: () => void,
  ) {
    this.panel = new CommsPanel(
      {
        stop,
        chat: (text, range) => {
          if (!channel.send({ type: 'chat', text, range }))
            this.system('No se pudo enviar el mensaje.');
        },
        mode: (mode) => void this.voice.choose(mode),
        pressed: (active) => this.voice.press(active),
        mute: (value) => this.voice.mute(value),
        muteChat: (value) => {
          this.muted = value;
          if (value) this.other.clear();
        },
        volume: (percent) => this.voice.setVolume(percent),
      },
      channel.voiceAvailable,
    );
    this.voice = new ProximityVoice(channel, (mode, status, speaking, hearing) => {
      this.panel.voice(mode, status, speaking, hearing);
      this.mine.talking(speaking);
      this.other.talking(hearing);
    });
    channel.onEvent = (event) => this.accept(event);
    channel.onFrame = (frame) => this.position(frame);
    channel.onDisconnect = () => {
      this.mine.clear();
      this.other.clear();
      this.voice.stop();
    };
    channel.onReconnect = () => {
      this.panel.availability(channel.voiceAvailable);
      this.system('Conexión restablecida. La voz está desactivada.');
    };
    if (channel.frame) this.position(channel.frame);
  }

  private system(text: string) {
    this.panel.line('Sistema', text);
  }

  private accept(event: CommsEvent) {
    if (event.type === 'system') return this.system(event.text);
    if (event.type !== 'chat') return this.voice.receive(event);
    const mine = event.from === this.channel.frame?.me.id;
    if (!mine && this.muted) return;
    this.panel.line(mine ? 'Tú' : heroes[event.selected], event.text, event.range);
    (mine ? this.mine : this.other).say(event.text, event.range);
    if (mine && !event.delivered) this.system('Nadie más estaba al alcance de tu mensaje.');
  }

  private position(frame: Frame) {
    const { me, peer } = frame;
    if (this.below !== undefined) {
      if (this.below !== me.below) {
        this.mine.clear();
        this.system(me.below ? 'Entraste en las cavernas.' : 'Volviste a la superficie.');
      }
      if (this.peer !== peer?.id)
        this.system(peer ? 'Tu compañero se unió a la partida.' : 'Tu compañero dejó la partida.');
    }
    if (this.peer !== peer?.id || this.below !== me.below || peer?.below !== me.below)
      this.other.clear();
    this.peer = peer?.id;
    this.below = me.below;
    this.voice.position(frame);
  }

  render(camera: View, me: Tile, peer?: Tile) {
    const first = this.mine.render(camera, me);
    this.other.render(camera, peer, first);
  }

  dispose() {
    const c = this.channel;
    c.onEvent = c.onFrame = c.onDisconnect = c.onReconnect = undefined;
    this.voice.dispose();
    this.panel.dispose();
    this.mine.dispose();
    this.other.dispose();
  }
}
