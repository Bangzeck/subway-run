// Languages can be picked from the browser or changed in the title screen.
import { load, save } from './storage';

export type Lang = 'zh-TW' | 'zh-CN' | 'en' | 'id';
const S = {
  'zh-TW': {
    title: '地鐵跑酷', tagline: '閃過列車，一路狂奔', play: '開始', best: '最高紀錄', coinsTotal: '金幣',
    ctrlKeys: '←→ 或 A D 換軌　↑ W 空白鍵 跳　↓ S 滑行　Esc 暫停',
    ctrlTouch: '左右滑換軌　往上滑跳　往下滑滑行',
    tapToStart: '點一下或按空白鍵開始', pauseButton: '暫停', paused: '暫停', resume: '繼續', restart: '重來', home: '回首頁',
    over: '被抓到了！', score: '分數', coins: '金幣', distance: '距離', newBest: '新紀錄！', again: '再玩一次',
    preparing: '準備中…', loading: '載入中', loadFail: '載入失敗，請重新整理',
    hintJumpKeys: '按 ↑ 跳過去', hintJumpTouch: '往上滑跳過去',
    hintSlideKeys: '按 ↓ 從下面滑過', hintSlideTouch: '往下滑從下面滑過',
    hintLaneKeys: '按 ← → 換軌閃開', hintLaneTouch: '左右滑換軌閃開',
    hintRamp: '跑上斜坡可以上車頂',
    magnet: '磁鐵', shoes: '彈簧鞋', double: '雙倍分數', careful: '小心！再撞一次就會被抓', mute: '靜音', sound: '音效',
    mult: '倍率', meters: '公尺', lang: '語言', playerStyle: '跑者造型',
    settings: '音訊設定', audioSettings: '音訊設定', musicVolume: '背景音樂', effectsVolume: '遊戲音效', musicTrack: '選擇歌曲',
    trackKejarKoin: '追逐金幣', trackRelLariCepat: '快速鐵軌', close: '返回',
    styleClassic: '經典', styleOcean: '海洋', styleEmber: '烈焰', styleViolet: '紫霓',
  },
  'zh-CN': {
    title: '地铁跑酷', tagline: '躲开列车，一路狂奔', play: '开始', best: '最高纪录', coinsTotal: '金币',
    ctrlKeys: '←→ 或 A D 换道　↑ W 空格 跳　↓ S 滑铲　Esc 暂停',
    ctrlTouch: '左右滑换道　上滑跳　下滑滑铲',
    tapToStart: '点一下或按空格开始', pauseButton: '暂停', paused: '暂停', resume: '继续', restart: '重新开始', home: '返回首页',
    over: '被抓住了！', score: '得分', coins: '金币', distance: '距离', newBest: '新纪录！', again: '再来一局',
    preparing: '准备中…', loading: '加载中', loadFail: '加载失败，请刷新页面',
    hintJumpKeys: '按 ↑ 跳过去', hintJumpTouch: '上滑跳过去',
    hintSlideKeys: '按 ↓ 从下面滑过去', hintSlideTouch: '下滑从下面滑过去',
    hintLaneKeys: '按 ← → 换道躲开', hintLaneTouch: '左右滑换道躲开',
    hintRamp: '跑上斜坡就能上车顶',
    magnet: '磁铁', shoes: '弹簧鞋', double: '双倍得分', careful: '小心！再撞一次就会被抓住', mute: '静音', sound: '音效',
    mult: '倍数', meters: '米', lang: '语言', playerStyle: '跑者造型',
    settings: '音频设置', audioSettings: '音频设置', musicVolume: '背景音乐', effectsVolume: '游戏音效', musicTrack: '选择歌曲',
    trackKejarKoin: '追逐金币', trackRelLariCepat: '快速铁轨', close: '返回',
    styleClassic: '经典', styleOcean: '海洋', styleEmber: '烈焰', styleViolet: '紫霓',
  },
  en: {
    title: 'Subway Run', tagline: 'Dodge the trains. Keep running.', play: 'Play', best: 'Best', coinsTotal: 'Coins',
    ctrlKeys: '← → / A D change lane · ↑ W Space jump · ↓ S roll · Esc pause',
    ctrlTouch: 'Swipe left/right to change lane · up to jump · down to roll',
    tapToStart: 'Tap or press Space to start', pauseButton: 'Pause', paused: 'Paused', resume: 'Resume', restart: 'Restart', home: 'Home',
    over: 'Caught!', score: 'Score', coins: 'Coins', distance: 'Distance', newBest: 'New best!', again: 'Play again',
    preparing: 'Getting ready…', loading: 'Loading', loadFail: 'Could not load. Please refresh.',
    hintJumpKeys: 'Press ↑ to jump', hintJumpTouch: 'Swipe up to jump',
    hintSlideKeys: 'Press ↓ to roll under', hintSlideTouch: 'Swipe down to roll under',
    hintLaneKeys: 'Press ← → to dodge', hintLaneTouch: 'Swipe left or right to dodge',
    hintRamp: 'Run up the ramp onto the train',
    magnet: 'Magnet', shoes: 'Spring shoes', double: 'Double score', careful: 'Careful! One more hit and you are caught', mute: 'Mute', sound: 'Sound',
    mult: 'Multiplier', meters: 'm', lang: 'Language', playerStyle: 'Runner style',
    settings: 'Audio settings', audioSettings: 'Audio settings', musicVolume: 'Music volume', effectsVolume: 'Sound effects', musicTrack: 'Choose track',
    trackKejarKoin: 'Kejar Koin', trackRelLariCepat: 'Rel Lari Cepat', close: 'Back',
    styleClassic: 'Classic', styleOcean: 'Ocean', styleEmber: 'Ember', styleViolet: 'Violet',
  },
  id: {
    title: 'Subway Run', tagline: 'Hindari kereta. Terus berlari.', play: 'Main', best: 'Terbaik', coinsTotal: 'Koin',
    ctrlKeys: '← → / A D pindah jalur · ↑ W Spasi lompat · ↓ S berguling · Esc jeda',
    ctrlTouch: 'Geser kiri/kanan untuk pindah jalur · atas untuk melompat · bawah untuk berguling',
    tapToStart: 'Ketuk atau tekan Spasi untuk mulai', pauseButton: 'Jeda', paused: 'Dijeda', resume: 'Lanjutkan', restart: 'Mulai ulang', home: 'Beranda',
    over: 'Kamu tertangkap!', score: 'Skor', coins: 'Koin', distance: 'Jarak', newBest: 'Rekor baru!', again: 'Main lagi',
    preparing: 'Bersiap…', loading: 'Memuat', loadFail: 'Gagal memuat. Silakan muat ulang halaman.',
    hintJumpKeys: 'Tekan ↑ untuk melompat', hintJumpTouch: 'Geser ke atas untuk melompat',
    hintSlideKeys: 'Tekan ↓ untuk berguling ke bawah', hintSlideTouch: 'Geser ke bawah untuk berguling',
    hintLaneKeys: 'Tekan ← → untuk menghindar', hintLaneTouch: 'Geser kiri atau kanan untuk menghindar',
    hintRamp: 'Naiki tanjakan untuk mencapai atap kereta',
    magnet: 'Magnet', shoes: 'Sepatu pegas', double: 'Skor ganda', careful: 'Hati-hati! Sekali lagi tertabrak, permainan selesai.', mute: 'Bisukan', sound: 'Suara',
    mult: 'Pengali', meters: 'm', lang: 'Bahasa', playerStyle: 'Gaya pelari',
    settings: 'Pengaturan audio', audioSettings: 'Pengaturan audio', musicVolume: 'Volume musik', effectsVolume: 'Volume efek suara', musicTrack: 'Pilih lagu',
    trackKejarKoin: 'Kejar Koin', trackRelLariCepat: 'Rel Lari Cepat', close: 'Kembali',
    styleClassic: 'Klasik', styleOcean: 'Laut', styleEmber: 'Bara', styleViolet: 'Ungu',
  },
};
export type Key = keyof (typeof S)['en'];

export function detectLang(): Lang {
  const saved = load<string | null>('lang', null);
  if (saved === 'zh-TW' || saved === 'zh-CN' || saved === 'en' || saved === 'id') return saved;
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map((l) => l.toLowerCase());
  for (const l of list) {
    if (l.startsWith('zh')) {
      if (/hant|tw|hk|mo/.test(l)) return 'zh-TW';
      return 'zh-CN';
    }
    if (l.startsWith('id')) return 'id';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}

let lang: Lang = detectLang();
export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  save('lang', l);
  document.documentElement.lang = l;
}
export const t = (k: Key) => S[lang][k];
export const LANGS: Lang[] = ['zh-TW', 'zh-CN', 'en', 'id'];
export const LANG_LABEL: Record<Lang, string> = { 'zh-TW': '繁中', 'zh-CN': '简中', en: 'EN', id: 'ID' };
