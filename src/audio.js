const SUSTAIN_START = 0.085;
const SUSTAIN_END = 0.285;
const SUSTAIN_XFADE = 0.045;
const HANDOFF_TIME = 0.24;
const DY_START = 0.54;

export class AndyAudio {
  constructor(url = '/andy.mp3') {
    this.url = url;
    this.ctx = null;
    this.buffer = null;
    this.sustainBuffer = null;
    this.analyser = null;
    this.timeData = null;
    this.loadingPromise = null;

    this.activeNodes = [];
    this.isCharging = false;
    this.chargeStartCtxTime = 0;
    this.sustainStarted = false;
    this.handoffTimer = null;
    this.sustainSource = null;
    this.sustainGain = null;
    this.mainSource = null;
    this.mainGain = null;
    this.isPlaying = false;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.45;
      this.analyser.connect(this.ctx.destination);
      this.timeData = new Uint8Array(this.analyser.fftSize);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /**
   * Builds a click-free loopable buffer from the sustained "An" vowel region
   * using overlap-add crossfading at the loop seam.
   */
  _buildSustainBuffer(decoded) {
    const sr = decoded.sampleRate;
    const startSample = Math.floor(SUSTAIN_START * sr);
    const endSample = Math.min(decoded.length, Math.floor(SUSTAIN_END * sr));
    const fadeSamples = Math.floor(SUSTAIN_XFADE * sr);
    const totalRaw = endSample - startSample;
    const loopLen = totalRaw - fadeSamples;

    if (loopLen <= fadeSamples) return null;

    const out = this.ctx.createBuffer(decoded.numberOfChannels, loopLen, sr);
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const src = decoded.getChannelData(ch);
      const dst = out.getChannelData(ch);
      for (let i = 0; i < loopLen; i++) {
        if (i < fadeSamples) {
          const t = i / fadeSamples;
          const fadeIn = Math.sin(t * Math.PI * 0.5);
          const fadeOut = Math.cos(t * Math.PI * 0.5);
          dst[i] = src[startSample + i] * fadeIn + src[startSample + loopLen + i] * fadeOut;
        } else {
          dst[i] = src[startSample + i];
        }
      }
    }
    return out;
  }

  async preload() {
    if (this.buffer) return this.buffer;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = fetch(this.url)
      .then((res) => res.arrayBuffer())
      .then((arrayBuffer) => {
        this._ensureContext();
        return this.ctx.decodeAudioData(arrayBuffer);
      })
      .then((decoded) => {
        this.buffer = decoded;
        this.sustainBuffer = this._buildSustainBuffer(decoded);
        return decoded;
      })
      .catch((err) => {
        console.warn('WebAudio preload failed:', err);
        this.loadingPromise = null;
        return null;
      });

    return this.loadingPromise;
  }

  _trackNode(source, gain) {
    const entry = { source, gain };
    this.activeNodes.push(entry);
    source.onended = () => {
      const idx = this.activeNodes.indexOf(entry);
      if (idx !== -1) this.activeNodes.splice(idx, 1);
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
      if (this.activeNodes.length === 0) {
        this.isPlaying = false;
      }
    };
  }

  /**
   * Called on pointerdown on Naidan: starts playing "An", and if still held
   * past HANDOFF_TIME seamlessly transitions into a looping stretched "An~~~".
   */
  async startCharge() {
    this._ensureContext();
    this.stop();
    this.isCharging = true;
    this.sustainStarted = false;

    if (!this.buffer) {
      await this.preload();
      // User may have already released while audio was loading
      if (!this.isCharging) {
        this._playFullOnce();
        return;
      }
    }
    if (!this.buffer || !this.ctx) return;

    const now = this.ctx.currentTime;
    this.chargeStartCtxTime = now;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1.0, now);
    gain.connect(this.analyser);

    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(gain);
    this._trackNode(src, gain);

    this.mainSource = src;
    this.mainGain = gain;
    this.isPlaying = true;
    src.start(now, 0);

    // Schedule seamless handoff into stretched "An~~~" loop if user keeps holding
    this.handoffTimer = window.setTimeout(() => {
      this.handoffTimer = null;
      if (!this.isCharging || !this.sustainBuffer || !this.ctx) return;
      this._enterSustainLoop();
    }, Math.max(20, (HANDOFF_TIME - 0.03) * 1000));
  }

  _enterSustainLoop() {
    if (!this.ctx || !this.sustainBuffer) return;
    const now = this.ctx.currentTime;
    const xfade = 0.035;
    this.sustainStarted = true;

    // Fade out mainSource before it reaches "dy"
    if (this.mainGain && this.mainSource) {
      const mg = this.mainGain;
      const ms = this.mainSource;
      mg.gain.cancelScheduledValues(now);
      mg.gain.setValueAtTime(mg.gain.value, now);
      mg.gain.linearRampToValueAtTime(0.0, now + xfade);
      try {
        ms.stop(now + xfade + 0.01);
      } catch {
        // ignore
      }
      this.mainSource = null;
      this.mainGain = null;
    }

    // Fade in seamless looping "An~~~"
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.0, now);
    sGain.gain.linearRampToValueAtTime(1.0, now + xfade);
    sGain.connect(this.analyser);

    const sSrc = this.ctx.createBufferSource();
    sSrc.buffer = this.sustainBuffer;
    sSrc.loop = true;
    sSrc.connect(sGain);
    this._trackNode(sSrc, sGain);

    this.sustainSource = sSrc;
    this.sustainGain = sGain;
    this.isPlaying = true;
    sSrc.start(now);
  }

  /**
   * Subtly raises pitch tension as charge climbs from 0 -> 1 while holding.
   */
  setChargeProgress(charge) {
    if (this.sustainSource && this.ctx && this.isCharging) {
      const targetRate = 1.0 + charge * 0.12;
      this.sustainSource.playbackRate.setTargetAtTime(targetRate, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Called on pointerup:
   * - If released quickly before sustain loop began, lets the full "An⬆️dy⬇️~~" play out naturally.
   * - If released after stretching "An~~~", crossfades cleanly into "dy⬇️~~".
   */
  releaseCharge() {
    if (!this.isCharging) return;
    this.isCharging = false;

    if (this.handoffTimer !== null) {
      clearTimeout(this.handoffTimer);
      this.handoffTimer = null;
    }

    if (!this.sustainStarted) {
      // Quick tap: mainSource is already playing "An⬆️dy⬇️~~" cleanly to completion!
      return;
    }

    if (!this.ctx || !this.buffer) return;
    const now = this.ctx.currentTime;
    const xfade = 0.025;

    // Fade out sustained "An~~~"
    if (this.sustainGain && this.sustainSource) {
      const sg = this.sustainGain;
      const ss = this.sustainSource;
      sg.gain.cancelScheduledValues(now);
      sg.gain.setValueAtTime(sg.gain.value, now);
      sg.gain.linearRampToValueAtTime(0.0, now + xfade);
      try {
        ss.stop(now + xfade + 0.01);
      } catch {
        // ignore
      }
      this.sustainSource = null;
      this.sustainGain = null;
    }

    // Play the "dy⬇️~~" release tail
    const dyGain = this.ctx.createGain();
    dyGain.gain.setValueAtTime(0.0, now);
    dyGain.gain.linearRampToValueAtTime(1.0, now + 0.015);
    dyGain.connect(this.analyser);

    const dySrc = this.ctx.createBufferSource();
    dySrc.buffer = this.buffer;
    dySrc.connect(dyGain);
    this._trackNode(dySrc, dyGain);

    this.isPlaying = true;
    dySrc.start(now, DY_START);
  }

  _playFullOnce() {
    if (!this.ctx || !this.buffer) return;
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1.0, now);
    gain.connect(this.analyser);

    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(gain);
    this._trackNode(src, gain);

    this.isPlaying = true;
    src.start(now, 0);
  }

  stop() {
    if (this.handoffTimer !== null) {
      clearTimeout(this.handoffTimer);
      this.handoffTimer = null;
    }
    this.isCharging = false;
    this.sustainStarted = false;
    this.mainSource = null;
    this.mainGain = null;
    this.sustainSource = null;
    this.sustainGain = null;

    const toStop = this.activeNodes.slice();
    this.activeNodes.length = 0;
    for (const { source, gain } of toStop) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
        gain.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.isPlaying = false;
  }

  getLevel() {
    if (!this.isPlaying || !this.analyser || !this.timeData) {
      return 0;
    }
    this.analyser.getByteTimeDomainData(this.timeData);
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);
    return Math.min(1, rms * 3.8);
  }
}
