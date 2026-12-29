class SoundEngine {
  constructor() {
    this.ctx = null; this.muted = false; this.master = null;
    this.hbTimer = 0; this.hbIntensity = 0; this.speaking = false;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.44;
    this.master.connect(this.ctx.destination);
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = 46; g.gain.value = 0.08;
    osc.connect(g); g.connect(this.master); osc.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.44;
    if (m) this.stopSpeech();
  }

  tone(freq, dur, type = 'sine', vol = 0.14, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(25, slideTo), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.03);
  }

  noise(dur, vol = 0.12, lp = 900) {
    if (!this.ctx || this.muted) return;
    const sr = this.ctx.sampleRate, len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp;
    const g = this.ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }

  step(vol = 0.05) { this.noise(0.08, vol, 320); }
  jump() { this.tone(160, 0.14, 'sine', 0.12, 290); }
  land() { this.noise(0.12, 0.16, 220); }
  click() { this.tone(620, 0.06, 'triangle', 0.12, 340); }
  drawer() { this.noise(0.28, 0.14, 550); this.tone(180, 0.18, 'triangle', 0.08, 120); }
  gear() { this.tone(240, 0.11, 'sawtooth', 0.08, 170); }
  error() { this.tone(145, 0.25, 'sawtooth', 0.14, 85); }
  solve() { this.tone(440, 0.22, 'triangle', 0.15); setTimeout(() => this.tone(660, 0.4, 'triangle', 0.16), 130); }
  smokeHiss() { this.noise(1.8, 0.22, 620); this.tone(110, 1.4, 'sine', 0.12, 48); }
  monsterRoar() { this.tone(130, 0.55, 'sawtooth', 0.22, 52); this.noise(0.42, 0.18, 420); }
  gunshot() { this.noise(0.32, 0.42, 2400); this.tone(170, 0.18, 'square', 0.24, 42); }
  pickup() { this.tone(720, 0.1, 'sine', 0.14, 960); }
  thunder() { this.noise(1.1, 0.3, 450); this.tone(75, 0.9, 'sawtooth', 0.22, 35); }

  speakQueue(sentences, lang, onDone) {
    this.stopSpeech();
    if (this.muted || !sentences?.length || !('speechSynthesis' in window)) {
      this.speaking = false; onDone?.(); return;
    }
    this.speaking = true;
    const vs = window.speechSynthesis.getVoices();
    const match = vs.find(v => v.lang?.toLowerCase().startsWith(lang.slice(0, 2)));
    let idx = 0;
    const next = () => {
      if (!this.speaking || idx >= sentences.length) { this.speaking = false; onDone?.(); return; }
      try {
        const u = new SpeechSynthesisUtterance(sentences[idx++]);
        u.lang = lang; u.rate = lang.startsWith('ja') ? 0.96 : 0.95; u.pitch = lang.startsWith('ja') ? 0.80 : 0.88;
        if (match) u.voice = match;
        u.onend = () => next();
        u.onerror = () => { this.speaking = false; onDone?.(); };
        window.speechSynthesis.speak(u);
      } catch { this.speaking = false; onDone?.(); }
    };
    next();
  }

  castAnimeSpell(spellId, jpPhrase) {
    if (spellId === 'SHADOW') { this.tone(180, 0.7, 'triangle', 0.16, 460); this.noise(0.6, 0.14, 1400); }
    else if (spellId === 'LIGHTNING') { this.thunder(); this.tone(880, 0.3, 'sawtooth', 0.18, 220); }
    else if (spellId === 'SILENCE') { this.tone(520, 0.8, 'sine', 0.14, 780); }
    else if (spellId === 'FLAME') { this.noise(0.8, 0.25, 1800); this.tone(210, 0.5, 'sawtooth', 0.18, 95); }
    else if (spellId === 'WIND') { this.noise(0.6, 0.16, 2200); this.tone(360, 0.5, 'sine', 0.14, 620); }
    else if (spellId === 'TRUTH') { this.tone(660, 0.6, 'sine', 0.15, 990); }
    else if (spellId === 'ICE') { this.tone(980, 0.4, 'triangle', 0.16, 520); this.noise(0.3, 0.15, 3200); }
    else if (spellId === 'SHIELD') { this.tone(280, 0.7, 'triangle', 0.16, 560); }
    this.speakQueue([jpPhrase], 'ja-JP');
  }

  narrateStory(text, onDone) {
    const chunks = String(text).split(/(?<=[.!؟،])\s+/).filter(Boolean);
    this.speakQueue(chunks.length ? chunks : [text], 'ar-SA', onDone);
  }

  stopSpeech() { this.speaking = false; if ('speechSynthesis' in window) try { window.speechSynthesis.cancel(); } catch {} }

  tickHeartbeat(dt) {
    if (this.hbIntensity <= 0.15) return;
    this.hbTimer -= dt;
    if (this.hbTimer <= 0) { this.hbTimer = 0.88 - this.hbIntensity * 0.45; this.tone(56, 0.14, 'sine', 0.24 * this.hbIntensity, 34); }
  }
}

export const SFX = new SoundEngine();
