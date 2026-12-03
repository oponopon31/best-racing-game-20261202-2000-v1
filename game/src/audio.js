// audio.js — all sound is synthesised with WebAudio: an engine hum whose pitch
// follows speed, a skid hiss while drifting, countdown beeps and a finish
// arpeggio. No audio files, nothing fetched. Audio starts on the first user
// gesture, as browsers require; M toggles mute.

export function makeAudio() {
  return {
    context: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineFilter: null,
    engineGain: null,
    skidSource: null,
    skidGain: null,
    muted: false,
    started: false,
  };
}

export function startAudio(audio) {
  if (audio.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    audio.context = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(ctx.destination);

    // Engine: two detuned sawtooths through a low-pass filter.
    audio.engineFilter = ctx.createBiquadFilter();
    audio.engineFilter.type = 'lowpass';
    audio.engineFilter.frequency.value = 900;
    audio.engineGain = ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc = ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 70;
    audio.engineOsc2 = ctx.createOscillator();
    audio.engineOsc2.type = 'sawtooth';
    audio.engineOsc2.frequency.value = 105;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.5;
    audio.engineOsc.connect(audio.engineFilter);
    audio.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(audio.engineFilter);
    audio.engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();
    audio.engineOsc2.start();

    // Skid: looped white noise through a band-pass filter.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.skidSource = ctx.createBufferSource();
    audio.skidSource.buffer = buffer;
    audio.skidSource.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1100;
    skidFilter.Q.value = 0.8;
    audio.skidGain = ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skidSource.connect(skidFilter);
    skidFilter.connect(audio.skidGain);
    audio.skidGain.connect(audio.master);
    audio.skidSource.start();

    audio.started = true;
  } catch {
    // No audio on this browser: the game plays silent.
    audio.started = false;
  }
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.context) {
    audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.context.currentTime, 0.05);
  }
}

// Called every frame while racing: engine pitch follows speed, skid follows drift.
export function updateAudio(audio, speedRatio, drifting, scraping, racing) {
  if (!audio.started || !audio.context) return;
  const t = audio.context.currentTime;
  const rpm = 62 + speedRatio * 175;
  audio.engineOsc.frequency.setTargetAtTime(rpm, t, 0.06);
  audio.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.06);
  audio.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1600, t, 0.1);
  audio.engineGain.gain.setTargetAtTime(racing ? 0.055 + speedRatio * 0.075 : 0, t, 0.1);
  const skid = drifting ? 0.14 : scraping ? 0.06 : 0;
  audio.skidGain.gain.setTargetAtTime(skid, t, 0.05);
}

export function beep(audio, frequency, duration, when = 0) {
  if (!audio.started || !audio.context) return;
  const ctx = audio.context;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.12, ctx.currentTime + when);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + duration);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(ctx.currentTime + when);
  osc.stop(ctx.currentTime + when + duration + 0.02);
}

// Three short beeps and a long high one for 3-2-1-GO.
export function countdownBeeps(audio, step) {
  beep(audio, 440, 0.14, 0);
  beep(audio, 440, 0.14, step);
  beep(audio, 440, 0.14, step * 2);
  beep(audio, 880, 0.4, step * 3);
}

// A small rising arpeggio when the player crosses the finish line.
export function finishFanfare(audio) {
  const notes = [523, 659, 784, 1047];
  notes.forEach((freq, i) => beep(audio, freq, 0.22, i * 0.11));
}
