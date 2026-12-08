import { Mp3Encoder } from '@breezystack/lamejs';

function floatChannelToInt16(channel: Float32Array): Int16Array {
  const len = channel.length;
  const out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const clamped = Math.max(-1, Math.min(1, channel[i]));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export async function encodeMp3FromAudioBuffer(
  buffer: AudioBuffer,
  onProgress?: (percent: number) => void,
  kbps = 192,
): Promise<Blob> {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate || 44100;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);

  const leftInt16 = floatChannelToInt16(buffer.getChannelData(0));
  const rightInt16 =
    numChannels > 1 ? floatChannelToInt16(buffer.getChannelData(1)) : undefined;

  const mp3Parts: BlobPart[] = [];
  const blockSize = 1152;
  const totalSamples = leftInt16.length;
  let frameCounter = 0;

  for (let i = 0; i < totalSamples; i += blockSize) {
    const leftChunk = leftInt16.subarray(i, i + blockSize);
    const rightChunk = rightInt16 ? rightInt16.subarray(i, i + blockSize) : undefined;
    const encoded = encoder.encodeBuffer(leftChunk, rightChunk);
    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }

    frameCounter++;
    if (frameCounter % 240 === 0) {
      if (onProgress && totalSamples > 0) {
        onProgress(Math.min(98, Math.round((i / totalSamples) * 100)));
      }
      // Yield to browser event loop so the export modal progress updates smoothly
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(new Uint8Array(flushed));
  }

  onProgress?.(100);
  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}
