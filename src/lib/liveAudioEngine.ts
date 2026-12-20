export type LiveVoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error'
  | 'ended';

export interface LiveAudioEngineCallbacks {
  onStatus?: (status: LiveVoiceStatus) => void;
  onUserTranscript?: (text: string) => void;
  onAssistantTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onUiAction?: (action: { name: string; args: Record<string, unknown> }) => void;
  onMatches?: (listings: unknown[]) => void;
  onLevels?: (levels: { mic: number; speaker: number }) => void;
  onError?: (message: string) => void;
}

const INPUT_TARGET_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

function floatToInt16Downsampled(input: Float32Array, sourceRate: number, targetRate: number): Int16Array {
  if (sourceRate <= targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : input[start] ?? 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): { float32: Float32Array<ArrayBuffer>; rms: number } {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(new ArrayBuffer(int16.length * 4));
  let sumSq = 0;
  for (let i = 0; i < int16.length; i++) {
    const val = int16[i] / 32768;
    float32[i] = val;
    sumSq += val * val;
  }
  const rms = int16.length > 0 ? Math.min(1, Math.sqrt(sumSq / int16.length) * 3.2) : 0;
  return { float32, rms };
}

export class LiveAudioEngine {
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private muted = false;
  private stopped = false;
  private callbacks: LiveAudioEngineCallbacks;

  constructor(callbacks: LiveAudioEngineCallbacks) {
    this.callbacks = callbacks;
  }

  async start(options: {
    wsUrl: string;
    micStream?: MediaStream | null;
  }): Promise<void> {
    this.stopped = false;
    this.callbacks.onStatus?.('connecting');

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      throw new Error('Browser Web Audio API is not supported in this browser.');
    }

    this.outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }

    if (options.micStream) {
      this.micStream = options.micStream;
      this.inputCtx = new AudioCtx();
      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume();
      }
    }

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(options.wsUrl);
      this.ws = ws;
      let settled = false;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            audio?: string;
            data?: string;
            text?: string;
            error?: string;
            message?: string;
            action?: string;
            payload?: Record<string, unknown>;
            matches?: unknown[];
          };

          if (msg.type === 'ready') {
            if (this.micStream && this.inputCtx) {
              this.startMicStreaming();
            }
            this.callbacks.onStatus?.('listening');
            if (!settled) {
              settled = true;
              resolve();
            }
          } else if (msg.type === 'audio' && (msg.audio || msg.data)) {
            this.callbacks.onStatus?.('speaking');
            this.playPcmChunk(msg.audio || msg.data || '');
          } else if ((msg.type === 'input_transcript' || msg.type === 'user_transcript') && msg.text) {
            this.callbacks.onUserTranscript?.(msg.text);
          } else if ((msg.type === 'output_transcript' || msg.type === 'assistant_transcript') && msg.text) {
            this.callbacks.onAssistantTranscript?.(msg.text);
          } else if (msg.type === 'interrupted') {
            this.flushPlayback();
            this.callbacks.onStatus?.('listening');
          } else if (msg.type === 'turn_complete') {
            this.callbacks.onTurnComplete?.();
            this.callbacks.onLevels?.({ mic: 0, speaker: 0 });
            if (!this.stopped) {
              this.callbacks.onStatus?.('listening');
            }
          } else if (msg.type === 'ui_action' && msg.action) {
            this.callbacks.onUiAction?.({
              name: msg.action,
              args: msg.payload || {},
            });
          } else if (msg.type === 'matches' && Array.isArray(msg.matches)) {
            this.callbacks.onMatches?.(msg.matches);
          } else if (msg.type === 'closed') {
            if (!this.stopped) {
              this.callbacks.onStatus?.('ended');
            }
          } else if (msg.type === 'error') {
            const errMsg = msg.error || msg.message || 'Live voice connection encountered an error.';
            this.callbacks.onError?.(errMsg);
            this.callbacks.onStatus?.('error');
            if (!settled) {
              settled = true;
              reject(new Error(errMsg));
            }
          }
        } catch {
          // Ignore malformed control frames
        }
      };

      ws.onerror = () => {
        const err = 'Unable to connect to the live voice server.';
        this.callbacks.onError?.(err);
        this.callbacks.onStatus?.('error');
        if (!settled) {
          settled = true;
          reject(new Error(err));
        }
      };

      ws.onclose = () => {
        if (!this.stopped) {
          this.callbacks.onStatus?.('ended');
          if (!settled) {
            settled = true;
            reject(new Error('Live voice session closed before becoming ready.'));
          }
        }
      };
    });
  }

  private startMicStreaming(): void {
    if (!this.micStream || !this.inputCtx || !this.ws) return;
    const sourceRate = this.inputCtx.sampleRate || 48000;
    const source = this.inputCtx.createMediaStreamSource(this.micStream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);

    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (this.stopped || this.muted || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.callbacks.onLevels?.({ mic: 0, speaker: 0 });
        return;
      }
      const inputData = event.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < inputData.length; i++) {
        sumSq += inputData[i] * inputData[i];
      }
      const rms = Math.min(1, Math.sqrt(sumSq / inputData.length) * 4.2);
      this.callbacks.onLevels?.({ mic: rms, speaker: this.activeSources.size > 0 ? 0.65 : 0 });

      const pcm16 = floatToInt16Downsampled(inputData, sourceRate, INPUT_TARGET_SAMPLE_RATE);
      this.ws.send(
        JSON.stringify({
          audio: int16ToBase64(pcm16),
        })
      );
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);
    this.sourceNode = source;
    this.processor = processor;
  }

  private playPcmChunk(base64Pcm: string): void {
    if (!this.outputCtx || this.stopped || !base64Pcm) return;
    const { float32, rms } = base64ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    this.callbacks.onLevels?.({ mic: 0, speaker: rms });

    const buffer = this.outputCtx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(float32, 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && !this.stopped) {
        this.callbacks.onLevels?.({ mic: 0, speaker: 0 });
        this.callbacks.onStatus?.('listening');
      }
    };
    src.start(startAt);
  }

  flushPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  sendText(text: string): void {
    const clean = text.trim();
    if (!clean || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ text: clean }));
  }

  sendContext(payload: { language?: string; coords?: { lat: number; lng: number } | null }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        language: payload.language,
        userLat: payload.coords?.lat,
        userLng: payload.coords?.lng,
      })
    );
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.micStream) {
      for (const track of this.micStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  stop(): void {
    this.stopped = true;
    this.flushPlayback();

    try {
      this.processor?.disconnect();
      this.sourceNode?.disconnect();
    } catch {
      // Ignore cleanup disconnects
    }
    this.processor = null;
    this.sourceNode = null;

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }

    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }

    this.callbacks.onLevels?.({ mic: 0, speaker: 0 });
    this.callbacks.onStatus?.('ended');
  }
}
