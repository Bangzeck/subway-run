// The DOM layer: title screen, HUD, pause and result screens. Plain elements, no framework.
import { t, getLang, setLang, LANGS, LANG_LABEL, type Key } from './i18n';
import type { PowerKind } from './sim/types';
import { POWER_TIME } from './config';
import { DEFAULT_PLAYER_STYLE, isPlayerStyleId, PLAYER_STYLES, type PlayerStyleId } from './playerStyles';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings, type MusicTrackId } from './audio';

export type Screen = 'start' | 'play' | 'pause' | 'over';
export interface UIHandlers {
  play(): void;
  resume(): void;
  pause(): void;
  restart(): void;
  home(): void;
  toggleMute(): void;
  audioSettingsChanged(settings: AudioSettings): void;
  playerStyleChanged(style: PlayerStyleId): void;
  langChanged(): void;
}

const ICON = {
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  coin: '<span class="coin-ico"></span>',
};
const POWER_ICON: Record<PowerKind, string> = { magnet: 'U', shoes: '⇧', double: '×2' };

export class UI {
  root: HTMLElement;
  private el: Record<string, HTMLElement> = {};
  screen: Screen = 'start';
  private hintTimer = 0;
  private toastTimer = 0;
  touch = matchMedia('(pointer: coarse)').matches;
  private last = { score: -1, coins: -1, mult: -1, power: '' };
  private audioSettings: AudioSettings;
  private muted: boolean;
  private audioSettingsReturn: 'start' | 'pause' = 'start';
  audioSettingsOpen = false;

  constructor(root: HTMLElement, h: UIHandlers, muted: boolean, style: PlayerStyleId = DEFAULT_PLAYER_STYLE, audioSettings: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
    this.root = root;
    this.audioSettings = { ...audioSettings };
    this.muted = muted;
    root.innerHTML = `
      <div class="hud" id="hud">
        <div class="hud-left">
          <button class="icon-btn" id="btn-pause" aria-label="pause">${ICON.pause}</button>
          <button class="icon-btn" id="btn-mute" aria-label="mute"></button>
        </div>
        <div class="hud-right">
          <div class="score" id="score">0</div>
          <div class="hud-row"><span class="mult" id="mult">×1</span><span class="coins">${ICON.coin}<b id="coins">0</b></span></div>
          <div class="powers" id="powers"></div>
        </div>
        <div class="hint" id="hint"></div>
        <div class="toast" id="toast"></div>
      </div>
      <div class="flash" id="flash"></div>
      <section class="screen start" id="s-start">
        <div class="home-brand">
          <h1 data-k="title"></h1>
          <p class="tag" data-k="tagline"></p>
        </div>
        <div class="panel start-panel">
          <div class="stats"><div><small data-k="best"></small><b id="best">0</b></div><div><small data-k="coinsTotal"></small><b id="bank">0</b></div></div>
          <button class="big" id="btn-play" data-k="play"></button>
          <p class="ctrl" id="ctrl"></p>
          <div class="style-picker" id="style-picker">
            <span class="style-label" data-k="playerStyle"></span>
            <div class="style-swatches">
              ${PLAYER_STYLES.map((item) => `<button class="style-swatch" id="style-${item.id}" data-style="${item.id}" type="button" aria-pressed="false" style="--swatch:${item.swatch}"><i aria-hidden="true"></i></button>`).join('')}
            </div>
          </div>
          <div class="row">
            <button class="chip" id="btn-lang"></button>
            <button class="chip" id="btn-mute2"></button>
            <button class="chip" id="btn-audio-home" data-k="audioSettings"></button>
          </div>
        </div>
      </section>
      <section class="screen pause" id="s-pause">
        <div class="panel">
          <h2 data-k="paused"></h2>
          <button class="big" id="btn-resume" data-k="resume"></button>
          <button class="ghost" id="btn-audio-pause" data-k="audioSettings"></button>
          <button class="ghost" id="btn-restart" data-k="restart"></button>
          <button class="ghost" id="btn-home" data-k="home"></button>
        </div>
      </section>
      <section class="screen over" id="s-over">
        <div class="panel result-panel">
          <div class="over-heading">
            <h2 data-k="over"></h2>
          </div>
          <div class="badge" id="newbest" data-k="newBest"></div>
          <div class="result">
            <div class="result-score"><small data-k="score"></small><b id="r-score">0</b></div>
            <div class="result-grid">
              <div><small data-k="coins"></small><b id="r-coins">0</b></div>
              <div><small data-k="distance"></small><b id="r-dist">0</b></div>
              <div><small data-k="best"></small><b id="r-best">0</b></div>
            </div>
          </div>
          <div class="over-actions">
            <button class="big" id="btn-again" data-k="again"></button>
            <button class="ghost" id="btn-home2" data-k="home"></button>
          </div>
        </div>
      </section>`;
    root.insertAdjacentHTML('beforeend', `
      <section class="screen audio-settings" id="s-audio" aria-hidden="true">
        <div class="panel audio-panel" role="dialog" aria-modal="true" aria-labelledby="audio-title">
          <h2 id="audio-title" data-k="audioSettings"></h2>
          <label class="audio-control" for="music-volume">
            <span data-k="musicVolume"></span>
            <span class="audio-slider"><input id="music-volume" type="range" min="0" max="100" step="1"><output id="music-volume-value">28%</output></span>
          </label>
          <label class="audio-control" for="effects-volume">
            <span data-k="effectsVolume"></span>
            <span class="audio-slider"><input id="effects-volume" type="range" min="0" max="100" step="1"><output id="effects-volume-value">70%</output></span>
          </label>
          <label class="audio-control track-control" for="music-track">
            <span data-k="musicTrack"></span>
            <select id="music-track">
              <option value="kejar-koin" data-k="trackKejarKoin"></option>
              <option value="rel-lari-cepat" data-k="trackRelLariCepat"></option>
            </select>
          </label>
          <button class="ghost" id="btn-audio-close" data-k="close"></button>
        </div>
      </section>`);
    root.querySelectorAll<HTMLElement>('[id]').forEach((e) => (this.el[e.id] = e));
    const tap = (id: string, fn: () => void) => this.el[id].addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    tap('btn-play', () => h.play());
    tap('btn-pause', () => h.pause());
    tap('btn-resume', () => h.resume());
    tap('btn-restart', () => h.restart());
    tap('btn-home', () => h.home());
    tap('btn-home2', () => h.home());
    tap('btn-again', () => h.restart());
    tap('btn-mute', () => h.toggleMute());
    tap('btn-mute2', () => h.toggleMute());
    tap('btn-audio-home', () => this.openAudioSettings());
    tap('btn-audio-pause', () => this.openAudioSettings());
    tap('btn-audio-close', () => this.closeAudioSettings());
    this.el['music-volume'].addEventListener('input', () => {
      this.audioSettings.musicVolume = Number((this.el['music-volume'] as HTMLInputElement).value) / 100;
      this.setAudioSettings(this.audioSettings);
      h.audioSettingsChanged(this.audioSettings);
    });
    this.el['effects-volume'].addEventListener('input', () => {
      this.audioSettings.effectsVolume = Number((this.el['effects-volume'] as HTMLInputElement).value) / 100;
      this.setAudioSettings(this.audioSettings);
      h.audioSettingsChanged(this.audioSettings);
    });
    this.el['music-track'].addEventListener('change', () => {
      const track = (this.el['music-track'] as HTMLSelectElement).value;
      if (track !== 'kejar-koin' && track !== 'rel-lari-cepat') return;
      this.audioSettings.track = track as MusicTrackId;
      this.setAudioSettings(this.audioSettings);
      h.audioSettingsChanged(this.audioSettings);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((button) => {
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = button.dataset.style;
        if (!isPlayerStyleId(id)) return;
        this.setPlayerStyle(id);
        h.playerStyleChanged(id);
      });
    });
    tap('btn-lang', () => {
      const i = LANGS.indexOf(getLang());
      setLang(LANGS[(i + 1) % LANGS.length]);
      this.texts();
      h.langChanged();
    });
    // tap anywhere on the title screen panel background starts too
    this.el['s-start'].addEventListener('click', (e) => { if (e.target === this.el['s-start']) h.play(); });
    for (const b of root.querySelectorAll('button')) b.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.setMuted(muted);
    this.setAudioSettings(audioSettings);
    this.setPlayerStyle(style);
    this.texts();
  }

  texts() {
    document.documentElement.lang = getLang();
    document.title = t('title');
    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (e.textContent = t(e.dataset.k as Key)));
    this.el.ctrl.textContent = this.touch ? t('ctrlTouch') : t('ctrlKeys');
    this.el['btn-lang'].textContent = t('lang') + ' · ' + LANG_LABEL[getLang()];
    this.el['btn-pause'].setAttribute('aria-label', t('pauseButton'));
    this.el['style-picker'].setAttribute('aria-label', t('playerStyle'));
    PLAYER_STYLES.forEach((style) => this.el[`style-${style.id}`].setAttribute('aria-label', t(style.label as Key)));
    this.setMuted(this.muted);
  }

  setPlayerStyle(style: PlayerStyleId) {
    PLAYER_STYLES.forEach((item) => {
      this.el[`style-${item.id}`].setAttribute('aria-pressed', String(item.id === style));
    });
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.el['btn-mute'].innerHTML = m ? ICON.muted : ICON.sound;
    this.el['btn-mute'].setAttribute('aria-label', t(m ? 'sound' : 'mute'));
    this.el['btn-mute2'].innerHTML = (m ? ICON.muted : ICON.sound) + `<span>${t(m ? 'mute' : 'sound')}</span>`;
  }

  setAudioSettings(settings: AudioSettings) {
    this.audioSettings = { ...settings };
    (this.el['music-volume'] as HTMLInputElement).value = String(Math.round(settings.musicVolume * 100));
    (this.el['effects-volume'] as HTMLInputElement).value = String(Math.round(settings.effectsVolume * 100));
    (this.el['music-track'] as HTMLSelectElement).value = settings.track;
    this.el['music-volume-value'].textContent = `${Math.round(settings.musicVolume * 100)}%`;
    this.el['effects-volume-value'].textContent = `${Math.round(settings.effectsVolume * 100)}%`;
  }

  openAudioSettings() {
    if (this.audioSettingsOpen) return;
    this.audioSettingsReturn = this.screen === 'pause' ? 'pause' : 'start';
    this.audioSettingsOpen = true;
    this.el['s-audio'].classList.add('on');
    this.el['s-audio'].setAttribute('aria-hidden', 'false');
    this.el['music-volume'].focus({ preventScroll: true });
  }

  closeAudioSettings() {
    if (!this.audioSettingsOpen) return;
    this.audioSettingsOpen = false;
    this.el['s-audio'].classList.remove('on');
    this.el['s-audio'].setAttribute('aria-hidden', 'true');
    const button = this.audioSettingsReturn === 'pause' ? 'btn-audio-pause' : 'btn-audio-home';
    this.el[button].focus({ preventScroll: true });
  }

  show(s: Screen) {
    if (this.audioSettingsOpen) this.closeAudioSettings();
    this.screen = s;
    this.root.dataset.screen = s;
    for (const k of ['start', 'pause', 'over'] as const) this.el['s-' + k].classList.toggle('on', s === k);
    this.el.hud.classList.toggle('on', s === 'play' || s === 'pause');
    if (s !== 'play') this.hint('');
    if (s === 'start') this.el['btn-play'].focus({ preventScroll: true });
    if (s === 'over') this.el['btn-again'].focus({ preventScroll: true });
    if (s === 'pause') this.el['btn-resume'].focus({ preventScroll: true });
  }

  setStart(best: number, bank: number) {
    this.el.best.textContent = String(best);
    this.el.bank.textContent = String(bank);
  }

  hud(score: number, coins: number, mult: number, power: Record<PowerKind, number>) {
    if (score !== this.last.score) {
      this.el.score.textContent = String(score).padStart(6, '0');
      this.last.score = score;
    }
    if (coins !== this.last.coins) {
      this.el.coins.textContent = String(coins);
      this.last.coins = coins;
      this.el.coins.parentElement!.classList.remove('pop');
      void this.el.coins.offsetWidth;
      this.el.coins.parentElement!.classList.add('pop');
    }
    if (mult !== this.last.mult) {
      this.el.mult.textContent = '×' + mult;
      this.el.mult.classList.toggle('hot', mult > 1);
      this.last.mult = mult;
    }
    const key = (Object.keys(power) as PowerKind[]).map((k) => (power[k] > 0 ? k + Math.ceil(power[k] * 10) : '')).join();
    if (key !== this.last.power) {
      this.last.power = key;
      this.el.powers.innerHTML = (Object.keys(power) as PowerKind[])
        .filter((k) => power[k] > 0)
        .map((k) => `<div class="pw ${k}"><i>${POWER_ICON[k]}</i><span>${t(k)}</span><em style="transform:scaleX(${(power[k] / POWER_TIME[k]).toFixed(3)})"></em></div>`)
        .join('');
    }
  }

  hint(text: string, ms = 2200) {
    const e = this.el.hint;
    window.clearTimeout(this.hintTimer);
    e.textContent = text;
    e.classList.toggle('on', !!text);
    if (text) this.hintTimer = window.setTimeout(() => e.classList.remove('on'), ms);
  }

  toast(text: string, ms = 1400) {
    const e = this.el.toast;
    window.clearTimeout(this.toastTimer);
    e.textContent = text;
    e.classList.add('on');
    this.toastTimer = window.setTimeout(() => e.classList.remove('on'), ms);
  }

  flash(kind: 'hit' | 'crash' | 'power') {
    const e = this.el.flash;
    e.className = 'flash';
    void e.offsetWidth;
    e.className = 'flash ' + kind;
  }

  result(r: { score: number; coins: number; distance: number; best: number; newBest: boolean }) {
    this.el['r-score'].textContent = String(r.score);
    this.el['r-coins'].textContent = String(r.coins);
    this.el['r-dist'].textContent = r.distance + ' ' + t('meters');
    this.el['r-best'].textContent = String(r.best);
    this.el.newbest.classList.toggle('on', r.newBest);
  }
}
