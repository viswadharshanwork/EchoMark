import type { SoundProtocolKey } from '../types/attendance';

/**
 * EchoMark acoustic transmission & reception engine built on top of ggwave
 * (https://github.com/ggerganov/ggwave, MIT License — see /vendor/LICENSE-ggwave.txt).
 */

const GGWAVE_SCRIPT_SRC = '/vendor/ggwave.js';
const BUFFER_SIZE = 1024;

let scriptLoadPromise: Promise<void> | null = null;
let moduleLoadPromise: Promise<GgwaveModule> | null = null;
const textDecoder = new TextDecoder('utf-8');

/** Helper matching upstream ggwave-js example for safe typed-array conversion. */
export function convertTypedArray<T extends ArrayBufferView>(
  src: ArrayBufferView,
  TargetType: new (buffer: ArrayBuffer) => T,
): T {
  const buffer = new ArrayBuffer(src.byteLength);
  const srcBytes = new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
  new Uint8Array(buffer).set(srcBytes);
  return new TargetType(buffer);
}

function getAudioContextConstructor(): typeof AudioContext {
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext || win.webkitAudioContext;
  if (!Ctor) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  return Ctor;
}

function loadGgwaveScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('ggwave requires a browser environment.'));
  }
  if (typeof window.ggwave_factory === 'function') {
    return Promise.resolve();
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GGWAVE_SCRIPT_SRC}"]`);
    if (existing) {
      if (typeof window.ggwave_factory === 'function') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load ggwave.js script.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GGWAVE_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      if (typeof window.ggwave_factory === 'function') {
        resolve();
      } else {
        reject(new Error('ggwave.js loaded but ggwave_factory was not exposed.'));
      }
    };
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Could not load /vendor/ggwave.js. Ensure the vendor asset is deployed.'));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/** Lazily loads and initializes the ggwave WebAssembly module once. */
export async function loadGgwaveModule(): Promise<GgwaveModule> {
  if (moduleLoadPromise) return moduleLoadPromise;

  moduleLoadPromise = (async () => {
    await loadGgwaveScript();
    if (typeof window.ggwave_factory !== 'function') {
      throw new Error('ggwave_factory is unavailable.');
    }
    const mod = await window.ggwave_factory();
    // Silence verbose stderr logs inside the browser console
    if (typeof mod.disableLog === 'function') {
      mod.disableLog();
    }
    return mod;
  })();

  try {
    return await moduleLoadPromise;
  } catch (err) {
    moduleLoadPromise = null;
    throw err;
  }
}

function resolveProtocolId(mod: GgwaveModule, key: SoundProtocolKey): GgwaveEnumValue {
  switch (key) {
    case 'AUDIBLE_NORMAL':
      return mod.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_NORMAL;
    case 'AUDIBLE_FAST':
      return mod.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST;
    case 'AUDIBLE_FASTEST':
      return mod.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FASTEST;
    case 'ULTRASOUND_NORMAL':
      return mod.ProtocolId.GGWAVE_PROTOCOL_ULTRASOUND_NORMAL;
    case 'ULTRASOUND_FAST':
      return mod.ProtocolId.GGWAVE_PROTOCOL_ULTRASOUND_FAST;
    default:
      return mod.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST;
  }
}

function createGgwaveInstance(mod: GgwaveModule, sampleRate: number, mode: 'tx' | 'rx'): number {
  const params = mod.getDefaultParameters();
  params.sampleRateInp = sampleRate;
  params.sampleRateOut = sampleRate;
  params.sampleRate = sampleRate;
  params.samplesPerFrame = BUFFER_SIZE;
  params.sampleFormatInp = mod.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
  params.sampleFormatOut = mod.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
  params.operatingMode =
    mode === 'tx' ? mod.GGWAVE_OPERATING_MODE_TX : mod.GGWAVE_OPERATING_MODE_RX;
  return mod.init(params);
}

/**
 * Teacher-side acoustic transmitter using ggwave + Web Audio API.
 * Must be triggered from a user gesture so AudioContext can unlock.
 */
export class EchoTransmitter {
  private mod: GgwaveModule | null = null;
  private instance: number | null = null;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private playing = false;

  async ensureReady(): Promise<AudioContext> {
    if (!this.context || this.context.state === 'closed') {
      const AudioCtx = getAudioContextConstructor();
      // Let browser pick native hardware rate (48kHz / 44.1kHz) for clearest playback
      this.context = new AudioCtx();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyser.connect(this.context.destination);
    }

    if (this.context.state === 'suspended') {
      await this.context.resume();
    }

    if (!this.mod) {
      this.mod = await loadGgwaveModule();
    }

    if (this.instance === null) {
      this.instance = createGgwaveInstance(this.mod, this.context.sampleRate, 'tx');
    }

    return this.context;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  stopCurrent(): void {
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore if already stopped
      }
      this.activeSource = null;
    }
    this.playing = false;
  }

  /**
   * Encodes `payload` into a real ggwave FSK waveform and plays it via Web Audio API.
   * Resolves with the playback duration in seconds once finished.
   */
  async transmit(
    payload: string,
    protocol: SoundProtocolKey,
    volume: number,
    onEnded?: () => void,
  ): Promise<number> {
    const ctx = await this.ensureReady();
    if (!this.mod || this.instance === null || !this.analyser) {
      throw new Error('Transmitter failed to initialize.');
    }

    this.stopCurrent();

    const safeVolume = Math.max(5, Math.min(95, Math.round(volume)));
    const protocolId = resolveProtocolId(this.mod, protocol);
    const waveformBytes = this.mod.encode(this.instance, payload, protocolId, safeVolume);

    if (!waveformBytes || waveformBytes.byteLength === 0) {
      throw new Error('ggwave failed to encode the attendance payload.');
    }

    // Immediately copy from WASM heap before any other call mutates the static buffer
    const samples = convertTypedArray(waveformBytes, Float32Array);
    const audioBuffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    audioBuffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.analyser);

    this.activeSource = source;
    this.playing = true;

    source.onended = () => {
      if (this.activeSource === source) {
        this.activeSource = null;
        this.playing = false;
      }
      onEnded?.();
    };

    source.start(0);
    return audioBuffer.duration;
  }

  dispose(): void {
    this.stopCurrent();
    if (this.mod && this.instance !== null) {
      try {
        this.mod.free(this.instance);
      } catch {
        // Ignore disposal error
      }
      this.instance = null;
    }
    if (this.context && this.context.state !== 'closed') {
      void this.context.close();
    }
    this.context = null;
    this.analyser = null;
  }
}

export interface ListenerCallbacks {
  onDecoded: (rawText: string) => void;
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

/**
 * Student-side acoustic receiver using getUserMedia + Web Audio API + ggwave.
 * Disables echoCancellation / noiseSuppression / autoGainControl so high-frequency
 * FSK tones are preserved intact for ggwave decoding.
 */
export class EchoListener {
  private mod: GgwaveModule | null = null;
  private instance: number | null = null;
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private silentGain: GainNode | null = null;
  private listening = false;
  private lastDecodedText = '';
  private lastDecodedAt = 0;

  isListening(): boolean {
    return this.listening;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  getSampleRate(): number | null {
    return this.context?.sampleRate ?? null;
  }

  async start(callbacks: ListenerCallbacks): Promise<void> {
    if (this.listening) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const isSecure = window.isSecureContext;
      throw new Error(
        isSecure
          ? 'Your browser does not support microphone capture (getUserMedia).'
          : 'Microphone access requires HTTPS (or localhost). Open this page over HTTPS on your phone.',
      );
    }

    // Load WASM module first (or in parallel with audio context init)
    const modPromise = loadGgwaveModule();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
        },
        video: false,
      });
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        throw new Error(
          'Microphone permission was denied. Allow microphone access in your browser settings and tap Start Listening again.',
        );
      }
      if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        throw new Error('No microphone was found on this device.');
      }
      if (domErr?.name === 'NotReadableError' || domErr?.name === 'TrackStartError') {
        throw new Error('Your microphone is currently in use by another app or tab.');
      }
      throw new Error(domErr?.message || 'Could not access the microphone.');
    }

    try {
      const mod = await modPromise;
      const AudioCtx = getAudioContextConstructor();
      const context = new AudioCtx();
      if (context.state === 'suspended') {
        await context.resume();
      }

      const instance = createGgwaveInstance(mod, context.sampleRate, 'rx');
      const sourceNode = context.createMediaStreamSource(stream);

      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;

      const processorNode = context.createScriptProcessor(BUFFER_SIZE, 1, 1);

      // Mute output path so students don't hear speaker feedback while ScriptProcessor ticks
      const silentGain = context.createGain();
      silentGain.gain.value = 0;

      this.mod = mod;
      this.instance = instance;
      this.context = context;
      this.stream = stream;
      this.sourceNode = sourceNode;
      this.analyser = analyser;
      this.processorNode = processorNode;
      this.silentGain = silentGain;
      this.listening = true;
      this.lastDecodedText = '';
      this.lastDecodedAt = 0;

      let frameCounter = 0;

      processorNode.onaudioprocess = (event: AudioProcessingEvent) => {
        if (!this.listening || !this.mod || this.instance === null) return;

        const channelData = event.inputBuffer.getChannelData(0);

        // Throttle RMS level updates to ~15 Hz for smooth UI meters
        frameCounter += 1;
        if (callbacks.onLevel && frameCounter % 3 === 0) {
          let sumSq = 0;
          for (let i = 0; i < channelData.length; i++) {
            sumSq += channelData[i] * channelData[i];
          }
          const rms = Math.sqrt(sumSq / channelData.length);
          callbacks.onLevel(Math.min(1, rms * 5.2));
        }

        try {
          const byteChunk = convertTypedArray(channelData, Int8Array);
          const decodedBytes = this.mod.decode(this.instance, byteChunk);
          if (decodedBytes && decodedBytes.length > 0) {
            // Copy immediately from WASM static output array before decoding to UTF-8
            const copied = new Uint8Array(decodedBytes.length);
            copied.set(decodedBytes);
            const rawText = textDecoder.decode(copied).trim();
            const now = Date.now();
            if (rawText && (rawText !== this.lastDecodedText || now - this.lastDecodedAt > 3000)) {
              this.lastDecodedText = rawText;
              this.lastDecodedAt = now;
              callbacks.onDecoded(rawText);
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Audio decoding error.';
          callbacks.onError?.(msg);
        }
      };

      sourceNode.connect(analyser);
      analyser.connect(processorNode);
      processorNode.connect(silentGain);
      silentGain.connect(context.destination);
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      this.stop();
      throw err;
    }
  }

  stop(): void {
    this.listening = false;

    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore
      }
      this.processorNode = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
      this.analyser = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // Ignore
      }
      this.silentGain = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.mod && this.instance !== null) {
      try {
        this.mod.free(this.instance);
      } catch {
        // Ignore
      }
      this.instance = null;
    }
    if (this.context && this.context.state !== 'closed') {
      void this.context.close();
    }
    this.context = null;
  }
}
