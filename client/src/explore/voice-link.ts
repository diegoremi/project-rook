import type { VoiceSignal } from './comms';

// One ephemeral connection to the SFU per eligible encounter. The other player's
// SDP and ICE addresses are never exposed or used as a fallback.
export class VoiceLink {
  private pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
    bundlePolicy: 'max-bundle',
  });
  private closed = false;
  private ready = false;
  private timeout: number;
  private pending: Promise<void>;

  constructor(
    readonly id: string,
    publication: MediaStream,
    private signal: (value: VoiceSignal) => void,
    private playback: (track: MediaStreamTrack) => void,
    private failed: () => void,
  ) {
    const pc = this.pc;
    this.timeout = window.setTimeout(failed, 22000);
    pc.ontrack = ({ track }) => {
      if (this.closed || track.kind !== 'audio') return;
      window.clearTimeout(this.timeout);
      track.onended = () => {
        if (!this.closed) failed();
      };
      this.playback(track);
    };
    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.connectionState === 'failed') return failed();
      if (pc.connectionState === 'connected' && !this.ready) {
        this.ready = true;
        this.signal({ type: 'ready' });
      }
    };
    const [track] = publication.getAudioTracks();
    pc.addTransceiver(track, { direction: 'sendonly', streams: [publication] });
    this.pending = this.describe('offer').catch(() => this.fail());
  }

  receive(signal: VoiceSignal) {
    if (signal.type === 'failed') return this.fail();
    if (signal.type === 'ready') return;
    this.pending = this.pending
      .then(async () => {
        if (this.closed) return;
        await this.pc.setRemoteDescription(signal);
        if (signal.type === 'offer' && !this.closed) await this.describe('answer');
      })
      .catch(() => this.fail());
  }

  private async describe(type: 'offer' | 'answer') {
    const pc = this.pc;
    await pc.setLocalDescription(
      type === 'offer' ? await pc.createOffer() : await pc.createAnswer(),
    );
    // The SFU exchanges complete descriptions, without trickled ICE. A blocked
    // STUN server must not stall the connection to its public media endpoint.
    if (pc.iceGatheringState !== 'complete' && !this.closed) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          window.clearTimeout(timer);
          pc.onicegatheringstatechange = null;
          resolve();
        };
        const timer = window.setTimeout(finish, 1500);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') finish();
        };
      });
    }
    if (!this.closed) this.signal({ type, sdp: pc.localDescription!.sdp });
  }

  private fail() {
    if (!this.closed) this.failed();
  }

  close() {
    this.closed = true;
    window.clearTimeout(this.timeout);
    this.pc.ontrack = this.pc.onconnectionstatechange = null;
    this.pc.close();
  }
}
