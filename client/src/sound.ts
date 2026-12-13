// Kart karma sesi: dosya yok, tarayıcının ses motoruyla (Web Audio) anında üretilir.

const KEY = 'bk_sound';
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* gizli sekme: yok say */
  }
}

function audio(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** iPhone'da ses ancak bir dokunuştan sonra açılır; ilk dokunuşta ses motorunu uyandırır. */
export function unlockAudio() {
  const once = () => {
    audio();
    window.removeEventListener('pointerdown', once);
    window.removeEventListener('keydown', once);
  };
  window.addEventListener('pointerdown', once);
  window.addEventListener('keydown', once);
}

/** Kısa bir kart "tık"ı: süzülmüş gürültü patlaması. */
function flick(c: AudioContext, at: number, freq: number, vol: number, len: number) {
  const src = c.createBufferSource();
  src.buffer = noise;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 1.4;
  const g = c.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(at, Math.random() * 0.8, len + 0.02);
}

/** Desteyi birleştirme sesi: kısa, yumuşak "şırrr". */
function bridge(c: AudioContext, at: number, dur: number) {
  const src = c.createBufferSource();
  src.buffer = noise;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(5000, at);
  lp.frequency.exponentialRampToValueAtTime(900, at + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(0.18, at + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(lp).connect(g).connect(c.destination);
  src.start(at, 0, dur + 0.05);
}

/** Bir riffle: kartlar giderek hızlanan tıkırtılarla birbirine geçer. */
function riffle(c: AudioContext, at: number, dur: number) {
  const count = 30;
  for (let i = 0; i < count; i++) {
    const p = i / count;
    const t = at + dur * (1 - Math.pow(1 - p, 1.6)); // sona doğru sıklaşır
    flick(c, t + Math.random() * 0.006, 2600 + Math.random() * 2600, 0.22 + Math.random() * 0.12, 0.022 + Math.random() * 0.012);
  }
  bridge(c, at + dur + 0.02, 0.22);
}

/** Karma animasyonuyla aynı zamanlama: iki riffle, sonra dağıtım. */
export function playShuffle(dealCount: number) {
  if (!soundOn()) return;
  const c = audio();
  if (!c || !noise) return;
  const go = () => {
    const t0 = c.currentTime + 0.05;
    riffle(c, t0 + 0.15, 0.42);
    riffle(c, t0 + 0.85, 0.42);
    for (let i = 0; i < dealCount; i++) flick(c, t0 + 1.6 + i * 0.07, 1800 + Math.random() * 900, 0.16, 0.05);
  };
  if (c.state === 'running') go();
  else c.resume().then(() => c.state === 'running' && go(), () => {});
}

// Ses kayıtları (client/public/sounds):
// kink: Ağır Gömmeli'de 13 ve üstü ihale, Koz Maça'da 13 söz söylenince çalar.
// artirma: ihalede bir oyuncu öncekinin söylediğini artırınca çalar ("ne dersen bir fazlası").
export type Clip = 'kink' | 'artirma' | 'sure' | 'as' | 'son' | 'bacak' | 'kiz' | 'yarma';
const clips = new Map<Clip, Promise<AudioBuffer | null>>();
function loadClip(c: AudioContext, name: Clip): Promise<AudioBuffer | null> {
  let p = clips.get(name);
  if (!p) {
    p = fetch(`/sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => new Promise<AudioBuffer>((ok, bad) => c.decodeAudioData(b, ok, bad)))
      .catch(() => {
        clips.delete(name);
        return null;
      });
    clips.set(name, p);
  }
  return p;
}

export function playClip(name: Clip) {
  if (!soundOn()) return;
  const c = audio();
  if (!c) return;
  void loadClip(c, name).then((buf) => {
    if (!buf) return;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(c.destination);
    src.start();
  });
}

/** Kayıtları önceden indirir, ilk çalışta gecikme olmasın. */
export function preloadClips() {
  const c = audio();
  if (c) for (const n of ['kink', 'artirma', 'sure', 'as', 'son', 'bacak', 'kiz', 'yarma'] as Clip[]) void loadClip(c, n);
}
