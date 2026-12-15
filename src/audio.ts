// Sound effects use WebAudio; background tracks are streamed from public/audio.
export type MusicTrackId = 'kejar-koin' | 'rel-lari-cepat';
export interface AudioSettings {
  musicVolume: number;
  effectsVolume: number;
  track: MusicTrackId;
}
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  musicVolume: 0.28,
  effectsVolume: 0.7,
  track: 'kejar-koin',
};
export function normalizeAudioSettings(value: unknown): AudioSettings {
  const raw = value && typeof value === 'object' ? value as Partial<AudioSettings> : {};
  const volume = (candidate: unknown, fallback: number) =>
    typeof candidate === 'number' && Number.isFinite(candidate) ? Math.max(0, Math.min(1, candidate)) : fallback;
  return {
    musicVolume: volume(raw.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume),
    effectsVolume: volume(raw.effectsVolume, DEFAULT_AUDIO_SETTINGS.effectsVolume),
    track: raw.track === 'rel-lari-cepat' ? 'rel-lari-cepat' : DEFAULT_AUDIO_SETTINGS.track,
  };
}
const MUSIC_TRACKS: Record<MusicTrackId, string> = {
  'kejar-koin': 'audio/kejar-koin.mp3',
  'rel-lari-cepat': 'audio/rel-lari-cepat.mp3',
};

export class Audio {
  ctx: AudioContext | null = null;
  private effectsGain!: GainNode;
  private noise!: AudioBuffer;
  muted = false;
  private musicOn = false;
  private musicElement: HTMLAudioElement | null = null;
  private settings: AudioSettings;

  constructor(settings: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
    this.settings = normalizeAudioSettings(settings);
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.effectsGain = this.ctx.createGain();
      this.effectsGain.gain.value = this.muted ? 0 : this.settings.effectsVolume;
      const comp = this.ctx.createDynamicsCompressor();
      this.effectsGain.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.effectsGain.gain.setTargetAtTime(m ? 0 : this.settings.effectsVolume, this.ctx.currentTime, 0.02);
    if (this.musicElement) this.musicElement.volume = m ? 0 : this.settings.musicVolume;
  }

  setMusicVolume(volume: number) {
    this.settings.musicVolume = Math.max(0, Math.min(1, volume));
    if (this.musicElement) this.musicElement.volume = this.muted ? 0 : this.settings.musicVolume;
  }

  setEffectsVolume(volume: number) {
    this.settings.effectsVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx) this.effectsGain.gain.setTargetAtTime(this.muted ? 0 : this.settings.effectsVolume, this.ctx.currentTime, 0.02);
  }

  selectTrack(track: MusicTrackId) {
    if (this.settings.track === track) return;
    this.settings.track = track;
    if (!this.musicElement) return;
    const element = this.musicElement;
    const wasPlaying = this.musicOn;
    element.pause();
    this.musicOn = false;
    element.src = MUSIC_TRACKS[track];
    element.load();
    element.volume = this.muted ? 0 : this.settings.musicVolume;
    if (wasPlaying) this.startMusic();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, when = 0, out?: AudioNode) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out || this.effectsGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  private hiss(dur: number, vol: number, f0: number, f1: number, when = 0, type: BiquadFilterType = 'bandpass', out?: AudioNode) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out || this.effectsGain);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  jump(sup: boolean) {
    this.tone(sup ? 260 : 330, sup ? 0.32 : 0.18, 'square', 0.12, sup ? 1100 : 760);
    if (sup) this.tone(520, 0.3, 'sine', 0.1, 1600, 0.04);
  }
  slide() { this.hiss(0.28, 0.35, 2400, 500); }
  lane() { this.hiss(0.1, 0.18, 900, 2600, 0, 'bandpass'); }
  bump() { this.tone(140, 0.12, 'triangle', 0.25, 80); }
  land() { this.tone(110, 0.08, 'sine', 0.25, 60); }
  coin(streak: number) {
    const step = Math.min(streak, 12);
    const f = 880 * Math.pow(2, (step % 6) / 12);
    this.tone(f, 0.09, 'square', 0.07);
    this.tone(f * 1.5, 0.16, 'square', 0.06, undefined, 0.055);
  }
  power() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.14, 'square', 0.08, undefined, i * 0.06));
  }
  powerEnd() { this.tone(660, 0.18, 'triangle', 0.1, 330); }
  stumble() {
    this.hiss(0.18, 0.5, 1500, 300);
    this.tone(200, 0.2, 'sawtooth', 0.12, 90);
  }
  crash() {
    this.hiss(0.6, 0.8, 3000, 120, 0, 'lowpass');
    this.tone(160, 0.5, 'sawtooth', 0.22, 40);
    this.tone(90, 0.7, 'sine', 0.35, 30, 0.02);
  }
  click() { this.tone(660, 0.05, 'square', 0.06); }
  level() { [660, 880].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, undefined, i * 0.08)); }

  // ------------------------------------------------ moving trains: horn + rumble that grows as they come
  private rumbleGain: GainNode | null = null;
  horn() {
    // two-note horn
    [[311, 0], [262, 0.32]].forEach(([f, w]) => {
      this.tone(f, 0.42, 'sawtooth', 0.09, undefined, w);
      this.tone(f * 1.5, 0.42, 'square', 0.04, undefined, w);
    });
  }
  rumble(level: number) {
    const c = this.ctx;
    if (!c) return;
    if (!this.rumbleGain) {
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 160;
      this.rumbleGain = c.createGain();
      this.rumbleGain.gain.value = 0;
      s.connect(f).connect(this.rumbleGain).connect(this.effectsGain);
      s.start();
    }
    this.rumbleGain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.9, c.currentTime, 0.08);
  }

  // ------------------------------------------------ background music
  startMusic() {
    if (this.musicOn) return;
    this.musicOn = true;
    if (!this.musicElement) {
      const element = document.createElement('audio');
      element.src = MUSIC_TRACKS[this.settings.track];
      element.preload = 'auto';
      element.loop = true;
      this.musicElement = element;
    }
    const element = this.musicElement;
    element.volume = this.muted ? 0 : this.settings.musicVolume;
    void element.play().catch((error: unknown) => {
      if (this.musicElement !== element) return;
      if (element.paused) this.musicOn = false;
      console.warn('Could not play background music:', error);
    });
  }
  pauseMusic() {
    this.musicOn = false;
    this.musicElement?.pause();
  }
  stopMusic() {
    this.pauseMusic();
    if (this.musicElement) {
      this.musicElement.currentTime = 0;
      this.musicElement.removeAttribute('src');
      this.musicElement.load();
      this.musicElement = null;
    }
  }
}
