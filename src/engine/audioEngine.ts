import { AudioClip } from '../types/video';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private activeNodes: Map<string, { gainNode: GainNode; stop: () => void }> = new Map();
  private isMuted: boolean = false;
  private masterGain: GainNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];

  constructor() {
    // Lazily init AudioContext on user interaction
  }

  private initContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtxClass();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMasterVolume(vol: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : Math.max(0, Math.min(1, vol)), this.ctx.currentTime);
    }
  }

  public setMute(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  /**
   * Sync active audio playback based on project timeline currentTime
   */
  public updatePlayback(clips: AudioClip[], currentTime: number, isPlaying: boolean) {
    if (!isPlaying) {
      this.stopAll();
      return;
    }

    const audioCtx = this.initContext();

    clips.forEach((clip) => {
      const isWithinClip =
        currentTime >= clip.startTime && currentTime <= clip.startTime + clip.duration;

      if (isWithinClip && !clip.mute) {
        if (!this.activeNodes.has(clip.id)) {
          const relativeTime = currentTime - clip.startTime;
          this.startClipSynth(clip, relativeTime, audioCtx);
        }
      } else {
        if (this.activeNodes.has(clip.id)) {
          const node = this.activeNodes.get(clip.id);
          node?.stop();
          this.activeNodes.delete(clip.id);
        }
      }
    });
  }

  private startClipSynth(clip: AudioClip, startOffset: number, audioCtx: AudioContext) {
    const gainNode = audioCtx.createGain();
    gainNode.gain.setValueAtTime(clip.volume, audioCtx.currentTime);

    if (this.masterGain) {
      gainNode.connect(this.masterGain);
    } else {
      gainNode.connect(audioCtx.destination);
    }

    let cleanup = () => {};

    switch (clip.synthType) {
      case 'krishna_bansuri': {
        cleanup = this.playKrishnaBansuri(audioCtx, gainNode, clip);
        break;
      }
      case 'synthwave_bass': {
        cleanup = this.playSynthwaveArp(audioCtx, gainNode, clip);
        break;
      }
      case 'cinematic_strings': {
        cleanup = this.playCinematicPad(audioCtx, gainNode, clip);
        break;
      }
      case 'lofi_chords': {
        cleanup = this.playLofiKeys(audioCtx, gainNode, clip);
        break;
      }
      case 'ambient_drone': {
        cleanup = this.playAmbientDrone(audioCtx, gainNode, clip);
        break;
      }
      case 'epic_drums': {
        cleanup = this.playEpicPercussion(audioCtx, gainNode, clip);
        break;
      }
      case 'nature_rain': {
        cleanup = this.playNatureRain(audioCtx, gainNode, clip);
        break;
      }
      case 'custom_upload': {
        if (clip.audioUrl) {
          cleanup = this.playUploadedAudio(audioCtx, gainNode, clip, startOffset);
        }
        break;
      }
      default:
        break;
    }

    this.activeNodes.set(clip.id, {
      gainNode,
      stop: () => {
        cleanup();
        gainNode.disconnect();
      },
    });
  }

  // Soulful Krishna Bansuri (Indian bamboo flute pentatonic Raag Yaman/Bhupali melody)
  private playKrishnaBansuri(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    const scaleFreqs = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 880.0, 659.25]; // C5 D5 E5 G5 A5 C6 A5 E5
    const pitchMult = clip.pitch || 1;
    let noteIdx = 0;

    const osc = audioCtx.createOscillator();
    const overtone = audioCtx.createOscillator();
    const overtoneGain = audioCtx.createGain();
    const fluteFilter = audioCtx.createBiquadFilter();
    const vibrato = audioCtx.createOscillator();
    const vibratoGain = audioCtx.createGain();
    const breathGain = audioCtx.createGain();

    osc.type = 'sine';
    overtone.type = 'triangle';
    overtoneGain.gain.setValueAtTime(0.08, audioCtx.currentTime);

    fluteFilter.type = 'lowpass';
    fluteFilter.frequency.setValueAtTime(1600, audioCtx.currentTime);

    vibrato.frequency.setValueAtTime(4.8, audioCtx.currentTime);
    vibratoGain.gain.setValueAtTime(6, audioCtx.currentTime);
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);
    vibratoGain.connect(overtone.frequency);

    breathGain.gain.setValueAtTime(0.32, audioCtx.currentTime);

    osc.connect(fluteFilter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(fluteFilter);
    fluteFilter.connect(breathGain);
    breathGain.connect(dest);

    const initialFreq = scaleFreqs[0] * pitchMult;
    osc.frequency.setValueAtTime(initialFreq, audioCtx.currentTime);
    overtone.frequency.setValueAtTime(initialFreq * 2, audioCtx.currentTime);

    osc.start();
    overtone.start();
    vibrato.start();

    const timer = setInterval(() => {
      if (audioCtx.state === 'closed') return;
      noteIdx = (noteIdx + 1) % scaleFreqs.length;
      const nextFreq = scaleFreqs[noteIdx] * pitchMult;
      const now = audioCtx.currentTime;
      osc.frequency.exponentialRampToValueAtTime(nextFreq, now + 0.18);
      overtone.frequency.exponentialRampToValueAtTime(nextFreq * 2, now + 0.18);
    }, 900);

    return () => {
      clearInterval(timer);
      try {
        osc.stop();
        overtone.stop();
        vibrato.stop();
        osc.disconnect();
        overtone.disconnect();
        fluteFilter.disconnect();
        breathGain.disconnect();
      } catch (e) {}
    };
  }

  // Synthwave bassline arpeggio generator
  private playSynthwaveArp(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    const osc = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(55 * (clip.pitch || 1), audioCtx.currentTime); // A1 note

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(450, audioCtx.currentTime);
    filter.Q.setValueAtTime(4, audioCtx.currentTime);

    // LFO for retro pulsing filter sweep
    const lfo = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfo.frequency.setValueAtTime(4, audioCtx.currentTime); // 4Hz tempo
    lfoGain.gain.setValueAtTime(300, audioCtx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    osc.connect(filter);
    filter.connect(dest);

    osc.start();
    lfo.start();

    return () => {
      try {
        osc.stop();
        lfo.stop();
        osc.disconnect();
        filter.disconnect();
      } catch (e) {}
    };
  }

  // Cinematic lush ambient pad
  private playCinematicPad(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    const freqs = [130.81, 164.81, 196.0, 246.94]; // C chord pad
    const oscs: OscillatorNode[] = [];

    freqs.forEach((freq) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * (clip.pitch || 1), audioCtx.currentTime);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);

      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      oscs.push(osc);
    });

    return () => {
      oscs.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch (e) {}
      });
    };
  }

  // Lo-Fi Warm Chords
  private playLofiKeys(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    const freqs = [174.61, 220.0, 261.63, 329.63]; // Fmaj7
    const oscs: OscillatorNode[] = [];
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, audioCtx.currentTime);
    filter.connect(dest);

    freqs.forEach((f) => {
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * (clip.pitch || 1), audioCtx.currentTime);
      osc.connect(filter);
      osc.start();
      oscs.push(osc);
    });

    return () => {
      oscs.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch (e) {}
      });
      filter.disconnect();
    };
  }

  // Ambient Deep Drone
  private playAmbientDrone(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(65.41 * (clip.pitch || 1), audioCtx.currentTime); // C2 drone
    osc.connect(dest);
    osc.start();

    return () => {
      try {
        osc.stop();
        osc.disconnect();
      } catch (e) {}
    };
  }

  // Epic Percussive pulse
  private playEpicPercussion(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    let timer: any = null;

    const hit = () => {
      if (audioCtx.state === 'closed') return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.setValueAtTime(150, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.3);

      gain.gain.setValueAtTime(0.7, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);

      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.4);
    };

    hit();
    timer = setInterval(hit, 1200);

    return () => {
      if (timer) clearInterval(timer);
    };
  }

  // Nature Rain Pink Noise generator
  private playNatureRain(audioCtx: AudioContext, dest: GainNode, clip: AudioClip): () => void {
    const bufferSize = audioCtx.sampleRate * 2;
    const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }

    const whiteNoise = audioCtx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, audioCtx.currentTime);

    whiteNoise.connect(filter);
    filter.connect(dest);
    whiteNoise.start();

    return () => {
      try {
        whiteNoise.stop();
        whiteNoise.disconnect();
        filter.disconnect();
      } catch (e) {}
    };
  }

  // Play user uploaded custom audio element
  private playUploadedAudio(audioCtx: AudioContext, dest: GainNode, clip: AudioClip, offset: number): () => void {
    const audio = new Audio(clip.audioUrl);
    audio.currentTime = offset;
    audio.playbackRate = clip.pitch || 1;
    audio.play().catch(() => {});

    return () => {
      audio.pause();
      audio.src = '';
    };
  }

  public stopAll() {
    this.activeNodes.forEach((node) => node.stop());
    this.activeNodes.clear();
  }

  /**
   * Start microphone voiceover recording
   */
  public async startVoiceRecording(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.recordedChunks = [];
      this.mediaRecorder = new MediaRecorder(stream);
      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.recordedChunks.push(e.data);
      };
      this.mediaRecorder.start();
      return true;
    } catch (err) {
      console.warn('Microphone access unavailable or denied:', err);
      return false;
    }
  }

  /**
   * Stop voice recording and return audio object URL
   */
  public async stopVoiceRecording(): Promise<{ url: string; duration: number } | null> {
    return new Promise((resolve) => {
      if (!this.mediaRecorder) {
        resolve(null);
        return;
      }

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);

        const tempAudio = new Audio(url);
        tempAudio.onloadedmetadata = () => {
          resolve({ url, duration: tempAudio.duration || 5 });
        };
        tempAudio.onerror = () => {
          resolve({ url, duration: 5 });
        };
      };

      this.mediaRecorder.stop();
      this.mediaRecorder.stream.getTracks().forEach((track) => track.stop());
    });
  }
}

export const audioEngine = new AudioEngine();
