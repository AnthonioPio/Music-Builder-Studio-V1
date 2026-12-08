import type { InstrumentId, ProjectData } from '../../types/music';
import {
  clearAllCachedSoundfonts,
  getSampleCacheSummary,
  makeSoundfontCacheKey,
  readCachedSoundfont,
  type SampleCacheSummary,
  writeCachedSoundfont,
} from './sampleCacheDb';
import {
  getAllSampledInstrumentIds,
  getSoundfontProfile,
  getStudioPackConfig,
  noteNameToMidi,
  type SamplePackSource,
  type SoundEngineMode,
  type StudioSamplePackConfig,
} from './soundfontMap';

const MODE_STORAGE_KEY = 'music_builder_sound_engine_mode_v2';

function isValidMode(v: string | null): v is SoundEngineMode {
  return v === 'StudioReal' || v === 'FluidR3_GM' || v === 'MusyngKite' || v === 'synth';
}

function readStoredMode(): SoundEngineMode {
  try {
    const val = window.localStorage.getItem(MODE_STORAGE_KEY);
    return isValidMode(val) ? val : 'StudioReal';
  } catch {
    return 'StudioReal';
  }
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const commaIdx = b64.indexOf(',');
  const clean = commaIdx >= 0 ? b64.slice(commaIdx + 1) : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function parseSoundfontJs(scriptText: string): Record<number, ArrayBuffer> {
  const marker = scriptText.indexOf('MIDI.Soundfont.');
  if (marker < 0) {
    throw new Error('Invalid SoundFont payload');
  }
  const start = scriptText.indexOf('{', marker);
  const end = scriptText.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('Malformed SoundFont JSON block');
  }
  const jsonBody = scriptText.slice(start, end + 1).replace(/,\s*\}$/, '}');
  const parsed = JSON.parse(jsonBody) as Record<string, string>;

  const notes: Record<number, ArrayBuffer> = {};
  for (const [noteName, dataUri] of Object.entries(parsed)) {
    const midi = noteNameToMidi(noteName);
    if (midi === null || typeof dataUri !== 'string') continue;
    notes[midi] = base64ToArrayBuffer(dataUri);
  }
  return notes;
}

function findZeroCrossing(
  channel: Float32Array,
  targetIndex: number,
  searchRadius: number,
): number {
  const minIdx = Math.max(1, targetIndex - searchRadius);
  const maxIdx = Math.min(channel.length - 2, targetIndex + searchRadius);
  let bestIdx = targetIndex;
  let bestDist = Infinity;

  for (let i = minIdx; i <= maxIdx; i++) {
    const prev = channel[i - 1];
    const curr = channel[i];
    if (prev <= 0 && curr >= 0) {
      const dist = Math.abs(i - targetIndex);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

interface BufferMetrics {
  startOffsetSec: number;
  makeupGain: number;
  loopStart: number | null;
  loopEnd: number | null;
}

export class SampleEngine {
  private mode: SoundEngineMode = readStoredMode();
  private modeListeners = new Set<(mode: SoundEngineMode) => void>();

  // key: `${source}:${packName}` -> { midi -> raw MP3 ArrayBuffer }
  private rawPacks = new Map<string, Record<number, ArrayBuffer>>();
  private rawFetchesInFlight = new Map<string, Promise<Record<number, ArrayBuffer> | null>>();

  // per-AudioContext decoded buffers: `${source}:${packName}` -> Map<midi, AudioBuffer>
  private decodedByContext = new WeakMap<
    BaseAudioContext,
    Map<string, Map<number, AudioBuffer>>
  >();
  private decodeInFlight = new WeakMap<
    BaseAudioContext,
    Map<string, Promise<AudioBuffer | null>>
  >();
  private bufferMetricsCache = new WeakMap<AudioBuffer, BufferMetrics>();

  public getMode(): SoundEngineMode {
    return this.mode;
  }

  public setMode(next: SoundEngineMode): void {
    if (this.mode === next) return;
    this.mode = next;
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    for (const listener of this.modeListeners) {
      listener(next);
    }
  }

  public subscribeMode(listener: (mode: SoundEngineMode) => void): () => void {
    this.modeListeners.add(listener);
    return () => {
      this.modeListeners.delete(listener);
    };
  }

  private resolveInstrumentSource(instrumentId: InstrumentId): {
    source: SamplePackSource;
    packName: string;
    studioConfig: StudioSamplePackConfig | null;
  } | null {
    if (this.mode === 'synth') return null;
    const profile = getSoundfontProfile(instrumentId);
    if (!profile) return null;

    if (this.mode === 'StudioReal') {
      const studioConfig = getStudioPackConfig(instrumentId);
      if (studioConfig) {
        return {
          source: 'StudioReal',
          packName: studioConfig.packKey,
          studioConfig,
        };
      }
      // Instruments without studio multi-sample packs (e.g., oboe, synths) use normalized FluidR3_GM
      return {
        source: 'FluidR3_GM',
        packName: profile.soundfontName,
        studioConfig: null,
      };
    }

    return {
      source: this.mode,
      packName: profile.soundfontName,
      studioConfig: null,
    };
  }

  private getContextPackMap(
    ctx: BaseAudioContext,
    packKey: string,
  ): Map<number, AudioBuffer> {
    let ctxMap = this.decodedByContext.get(ctx);
    if (!ctxMap) {
      ctxMap = new Map();
      this.decodedByContext.set(ctx, ctxMap);
    }
    let noteMap = ctxMap.get(packKey);
    if (!noteMap) {
      noteMap = new Map();
      ctxMap.set(packKey, noteMap);
    }
    return noteMap;
  }

  private getContextDecodeInFlight(
    ctx: BaseAudioContext,
  ): Map<string, Promise<AudioBuffer | null>> {
    let map = this.decodeInFlight.get(ctx);
    if (!map) {
      map = new Map();
      this.decodeInFlight.set(ctx, map);
    }
    return map;
  }

  private async fetchStudioPack(config: StudioSamplePackConfig): Promise<Record<number, ArrayBuffer> | null> {
    const notes: Record<number, ArrayBuffer> = {};
    const batchSize = 5;

    for (let i = 0; i < config.notes.length; i += batchSize) {
      const batch = config.notes.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (noteName) => {
          const midi = noteNameToMidi(noteName);
          if (midi === null) return;
          try {
            const resp = await fetch(`${config.baseUrl}${noteName}.mp3`, { mode: 'cors' });
            if (!resp.ok) return;
            notes[midi] = await resp.arrayBuffer();
          } catch {
            // ignore individual note fetch error; nearest-neighbor covers gaps
          }
        }),
      );
    }

    return Object.keys(notes).length > 0 ? notes : null;
  }

  private async fetchSoundfontPack(
    kit: 'FluidR3_GM' | 'MusyngKite',
    soundfontName: string,
  ): Promise<Record<number, ArrayBuffer> | null> {
    const urls = [
      `https://cdn.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/${kit}/${soundfontName}-mp3.js`,
      `https://gleitz.github.io/midi-js-soundfonts/${kit}/${soundfontName}-mp3.js`,
    ];

    let scriptText: string | null = null;
    for (const url of urls) {
      try {
        const resp = await fetch(url, { mode: 'cors' });
        if (resp.ok) {
          scriptText = await resp.text();
          break;
        }
      } catch {
        // try fallback mirror
      }
    }

    if (!scriptText) return null;
    const notes = parseSoundfontJs(scriptText);
    return Object.keys(notes).length > 0 ? notes : null;
  }

  private async loadRawPack(
    source: SamplePackSource,
    packName: string,
    studioConfig: StudioSamplePackConfig | null,
  ): Promise<Record<number, ArrayBuffer> | null> {
    const key = makeSoundfontCacheKey(source, packName);
    const existing = this.rawPacks.get(key);
    if (existing) return existing;

    const inFlight = this.rawFetchesInFlight.get(key);
    if (inFlight) return inFlight;

    const promise = (async (): Promise<Record<number, ArrayBuffer> | null> => {
      try {
        // 1. Try persistent device IndexedDB cache first
        const cached = await readCachedSoundfont(source, packName);
        if (cached && Object.keys(cached.notes).length > 0) {
          this.rawPacks.set(key, cached.notes);
          return cached.notes;
        }

        // 2. Download full pack atomically
        const notes =
          source === 'StudioReal' && studioConfig
            ? await this.fetchStudioPack(studioConfig)
            : await this.fetchSoundfontPack(
                source === 'MusyngKite' ? 'MusyngKite' : 'FluidR3_GM',
                packName,
              );

        if (!notes || Object.keys(notes).length === 0) return null;

        let byteLength = 0;
        for (const buf of Object.values(notes)) {
          byteLength += buf.byteLength;
        }

        this.rawPacks.set(key, notes);

        // 3. Persist in device IndexedDB cache
        await writeCachedSoundfont({
          key,
          kit: source,
          soundfontName: packName,
          byteLength,
          cachedAt: Date.now(),
          notes,
        });

        return notes;
      } catch {
        return null;
      } finally {
        this.rawFetchesInFlight.delete(key);
      }
    })();

    this.rawFetchesInFlight.set(key, promise);
    return promise;
  }

  private async decodeMidiNote(
    ctx: BaseAudioContext,
    packKey: string,
    rawNotes: Record<number, ArrayBuffer>,
    midi: number,
  ): Promise<AudioBuffer | null> {
    const decodedMap = this.getContextPackMap(ctx, packKey);
    const already = decodedMap.get(midi);
    if (already) return already;

    const raw = rawNotes[midi];
    if (!raw) return null;

    const inFlightMap = this.getContextDecodeInFlight(ctx);
    const flightKey = `${packKey}:${midi}`;
    const existingFlight = inFlightMap.get(flightKey);
    if (existingFlight) return existingFlight;

    const promise = (async () => {
      try {
        // Slice copy because decodeAudioData detaches its input ArrayBuffer
        const audioBuffer = await ctx.decodeAudioData(raw.slice(0));
        decodedMap.set(midi, audioBuffer);
        return audioBuffer;
      } catch {
        return null;
      } finally {
        inFlightMap.delete(flightKey);
      }
    })();

    inFlightMap.set(flightKey, promise);
    return promise;
  }

  public async ensureInstrumentLoaded(
    instrumentId: InstrumentId,
    ctx?: BaseAudioContext | null,
    midisToDecode?: number[],
  ): Promise<boolean> {
    const resolved = this.resolveInstrumentSource(instrumentId);
    if (!resolved) return false;

    const rawNotes = await this.loadRawPack(
      resolved.source,
      resolved.packName,
      resolved.studioConfig,
    );
    if (!rawNotes) return false;

    if (!ctx) return true;

    const packKey = makeSoundfontCacheKey(resolved.source, resolved.packName);
    const availableMidis = Object.keys(rawNotes)
      .map((k) => Number(k))
      .filter((n) => !Number.isNaN(n));

    if (availableMidis.length === 0) return false;

    // For sparse studio anchor packs (7-30 samples), decode all anchors so the entire 88-key range is ready immediately.
    // For full 88-key SoundFonts, decode the exact requested project MIDIs plus core anchor notes.
    let targets: number[];
    if (availableMidis.length <= 36) {
      targets = availableMidis;
    } else if (midisToDecode && midisToDecode.length > 0) {
      const targetSet = new Set<number>();
      for (const m of midisToDecode) {
        if (rawNotes[m]) targetSet.add(m);
      }
      for (const anchor of [36, 43, 48, 55, 60, 67, 72, 79, 84]) {
        if (rawNotes[anchor]) targetSet.add(anchor);
      }
      targets = Array.from(targetSet);
    } else {
      targets = availableMidis.filter((m) => m >= 36 && m <= 96 && m % 3 === 0);
    }

    await Promise.all(
      targets.map((m) => this.decodeMidiNote(ctx, packKey, rawNotes, m)),
    );
    return true;
  }

  public async ensureProjectSamplesLoaded(
    project: ProjectData,
    ctx?: BaseAudioContext | null,
    options?: { activeOnly?: boolean },
  ): Promise<void> {
    if (this.mode === 'synth') return;

    const midisByInstrument = new Map<InstrumentId, Set<number>>();
    const layerById = new Map(project.layers.map((l) => [l.id, l]));

    for (const layer of project.layers) {
      if (options?.activeOnly && (layer.muted || layer.hidden)) continue;
      if (!getSoundfontProfile(layer.instrumentId)) continue;
      if (!midisByInstrument.has(layer.instrumentId)) {
        midisByInstrument.set(layer.instrumentId, new Set<number>());
      }
    }

    for (const note of project.notes) {
      const layer = layerById.get(note.layerId);
      if (!layer) continue;
      const set = midisByInstrument.get(layer.instrumentId);
      if (set) {
        set.add(Math.max(21, Math.min(108, Math.round(note.midi))));
      }
    }

    await Promise.all(
      Array.from(midisByInstrument.entries()).map(([instId, midiSet]) =>
        this.ensureInstrumentLoaded(instId, ctx, Array.from(midiSet)),
      ),
    );
  }

  public async cacheAllInstruments(
    modeOverride?: SamplePackSource,
    onProgress?: (completed: number, total: number) => void,
  ): Promise<{ completed: number; total: number }> {
    const prevMode = this.mode;
    const targetSource: SamplePackSource =
      modeOverride ?? (prevMode === 'synth' ? 'StudioReal' : prevMode);

    const instIds = getAllSampledInstrumentIds();
    const tasks: Array<{
      source: SamplePackSource;
      packName: string;
      studioConfig: StudioSamplePackConfig | null;
    }> = [];
    const seenKeys = new Set<string>();

    for (const id of instIds) {
      const profile = getSoundfontProfile(id);
      if (!profile) continue;

      let source: SamplePackSource = targetSource;
      let packName = profile.soundfontName;
      let studioConfig: StudioSamplePackConfig | null = null;

      if (targetSource === 'StudioReal') {
        const sc = getStudioPackConfig(id);
        if (sc) {
          studioConfig = sc;
          packName = sc.packKey;
        } else {
          source = 'FluidR3_GM';
        }
      }

      const key = makeSoundfontCacheKey(source, packName);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        tasks.push({ source, packName, studioConfig });
      }
    }

    let completed = 0;
    const total = tasks.length;
    onProgress?.(0, total);

    const batchSize = 2;
    for (let i = 0; i < tasks.length; i += batchSize) {
      const batch = tasks.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (t) => {
          await this.loadRawPack(t.source, t.packName, t.studioConfig);
          completed += 1;
          onProgress?.(completed, total);
        }),
      );
    }

    return { completed, total };
  }

  public async getCacheSummary(): Promise<SampleCacheSummary> {
    return getSampleCacheSummary();
  }

  public async clearCache(): Promise<void> {
    this.rawPacks.clear();
    await clearAllCachedSoundfonts();
  }

  private getBufferMetrics(buffer: AudioBuffer): BufferMetrics {
    const cached = this.bufferMetricsCache.get(buffer);
    if (cached) return cached;

    const channel = buffer.getChannelData(0);
    const sr = buffer.sampleRate;

    // 1. Measure peak amplitude (striding by 4 samples for fast scan)
    let peak = 0;
    for (let i = 0; i < channel.length; i += 4) {
      const a = Math.abs(channel[i]);
      if (a > peak) peak = a;
    }

    // 2. Trim leading MP3 encoder silence while keeping a 2ms clean attack lead-in
    const threshold = Math.max(0.003, peak * 0.02);
    let firstSoundIdx = 0;
    const maxScan = Math.min(channel.length, Math.floor(sr * 0.055));
    for (let i = 0; i < maxScan; i++) {
      if (Math.abs(channel[i]) >= threshold) {
        firstSoundIdx = i;
        break;
      }
    }
    const leadMargin = Math.floor(sr * 0.002);
    const startOffsetSec = Math.max(0, Math.min(0.045, (firstSoundIdx - leadMargin) / sr));

    // 3. Peak normalization makeup gain so quiet GM SoundFonts match full studio recordings
    const targetPeak = 0.62;
    const makeupGain =
      peak > 0.003 ? Math.min(8.0, Math.max(0.75, targetPeak / peak)) : 1.0;

    // 4. Seamless zero-crossing sustain loop points for long notes
    let loopStart: number | null = null;
    let loopEnd: number | null = null;
    if (buffer.duration >= 1.1 && buffer.length >= 8192) {
      const searchRadius = Math.min(2400, Math.floor(buffer.length * 0.06));
      const startIdx = findZeroCrossing(channel, Math.floor(buffer.length * 0.4), searchRadius);
      const endIdx = findZeroCrossing(channel, Math.floor(buffer.length * 0.76), searchRadius);
      if (endIdx > startIdx + sr * 0.2) {
        loopStart = startIdx / sr;
        loopEnd = endIdx / sr;
      }
    }

    const metrics: BufferMetrics = { startOffsetSec, makeupGain, loopStart, loopEnd };
    this.bufferMetricsCache.set(buffer, metrics);
    return metrics;
  }

  public scheduleSampledNote(params: {
    ctx: BaseAudioContext;
    destination: AudioNode;
    instrumentId: InstrumentId;
    midi: number;
    referencePitchHz?: number;
    startTime: number;
    durationSec: number;
    velocity: number;
  }): boolean {
    const resolved = this.resolveInstrumentSource(params.instrumentId);
    if (!resolved) return false;

    const profile = getSoundfontProfile(params.instrumentId);
    if (!profile) return false;

    const packKey = makeSoundfontCacheKey(resolved.source, resolved.packName);
    const decodedMap = this.decodedByContext.get(params.ctx)?.get(packKey);
    const rawNotes = this.rawPacks.get(packKey);

    const clampedMidi = Math.max(21, Math.min(108, Math.round(params.midi)));

    if (!rawNotes) {
      void this.loadRawPack(resolved.source, resolved.packName, resolved.studioConfig);
      return false;
    }

    if (rawNotes[clampedMidi] && (!decodedMap || !decodedMap.has(clampedMidi))) {
      void this.decodeMidiNote(params.ctx, packKey, rawNotes, clampedMidi);
    }

    if (!decodedMap || decodedMap.size === 0) return false;

    let matchedMidi = clampedMidi;
    let buffer = decodedMap.get(clampedMidi);
    if (!buffer) {
      let bestDist = Infinity;
      for (const [m, buf] of decodedMap.entries()) {
        const d = Math.abs(m - clampedMidi);
        if (d < bestDist && d <= 14) {
          bestDist = d;
          matchedMidi = m;
          buffer = buf;
        }
      }
    }

    if (!buffer) return false;

    const { ctx, destination, startTime, durationSec, velocity } = params;
    const t0 = Math.max(ctx.currentTime, startTime);
    const pitchScale =
      typeof params.referencePitchHz === 'number' &&
      Number.isFinite(params.referencePitchHz) &&
      params.referencePitchHz > 0
        ? params.referencePitchHz / 440
        : 1;
    const baseRate =
      matchedMidi === clampedMidi ? 1 : Math.pow(2, (clampedMidi - matchedMidi) / 12);
    const playbackRate = baseRate * pitchScale;

    const metrics = this.getBufferMetrics(buffer);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (playbackRate !== 1) {
      source.playbackRate.setValueAtTime(playbackRate, t0);
    }

    const releaseSec = profile.releaseSec;
    const totalPlayNeed = durationSec + releaseSec;
    const effectiveBufferDur = Math.max(
      0.1,
      (buffer.duration - metrics.startOffsetSec) / playbackRate,
    );

    if (
      profile.sustainLoop &&
      metrics.loopStart !== null &&
      metrics.loopEnd !== null &&
      totalPlayNeed > effectiveBufferDur * 0.85
    ) {
      source.loop = true;
      source.loopStart = metrics.loopStart;
      source.loopEnd = metrics.loopEnd;
    }

    let outNode: AudioNode = source;
    if (profile.velocityBrightness && velocity < 0.88) {
      const toneFilter = ctx.createBiquadFilter();
      toneFilter.type = 'lowpass';
      const cutoff = Math.min(18000, 2200 + Math.pow(velocity, 1.15) * 14500);
      toneFilter.frequency.setValueAtTime(cutoff, t0);
      toneFilter.Q.value = 0.55;
      source.connect(toneFilter);
      outNode = toneFilter;
    }

    const envGain = ctx.createGain();
    const peakGain = Math.max(
      0.02,
      Math.min(1.4, Math.pow(velocity, 1.05) * profile.gainScale * metrics.makeupGain),
    );
    const attackEnd = t0 + 0.004;
    const noteOffTime = t0 + Math.max(0.04, durationSec);
    const stopTime = noteOffTime + releaseSec + 0.03;

    envGain.gain.setValueAtTime(0.0001, t0);
    envGain.gain.linearRampToValueAtTime(peakGain, attackEnd);
    envGain.gain.setValueAtTime(peakGain, noteOffTime);
    envGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec);

    outNode.connect(envGain);
    envGain.connect(destination);

    source.start(t0, metrics.startOffsetSec);
    source.stop(stopTime);
    return true;
  }
}

export const sampleEngine = new SampleEngine();
