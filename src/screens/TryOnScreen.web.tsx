// Web: hair colour preview that runs entirely in this browser tab.
// MediaPipe's hair segmentation model finds hair pixels; tintHair() recolours them.
// The photo is read from a local file into a canvas and is never sent anywhere. Booking
// "this colour" sends only the shade's name, hex value and strength.
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { money, useApi } from '../api';
import { hexToRgb, SHADES, tintHair } from '../lib/tint';
import type { Tabs } from '../navigation';
import { colors, fonts, radius, space } from '../theme';
import type { Service } from '../types';
import { Arch, Button, Card, Loading, Notice, OptionList, Screen, Section, text, type PressState } from '../ui';

// MediaPipe's browser bundle and WebAssembly files are copied from node_modules into
// public/mediapipe on install and served by this app, not a CDN. The bundle is loaded
// as a native browser module because Metro cannot bundle its internal dynamic import.
const WASM_PATH = '/mediapipe';
// Google's published hair segmentation model. Only the model is downloaded; nothing is uploaded.
export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite';
const MAX_SIDE = 720;

let segmenterPromise: Promise<ImageSegmenter> | null = null;
function getSegmenter() {
  segmenterPromise ??= (async () => {
    const vision: typeof import('@mediapipe/tasks-vision') = await import(/* @metro-ignore */ `${WASM_PATH}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
    return vision.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })();
  segmenterPromise.catch(() => { segmenterPromise = null; }); // allow a retry after a failure
  return segmenterPromise;
}

type Photo = { width: number; height: number; base: ImageData; hair: Float32Array; coverage: number };

export default function TryOnScreen() {
  const nav = useNavigation<NavigationProp<Tabs>>();
  const { width } = useWindowDimensions();
  const wide = width >= 1000;
  const narrow = width < 600;
  const services = useApi<Service[]>('/api/services');
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [status, setStatus] = useState<'idle' | 'working' | 'error'>('idle');
  const [error, setError] = useState('');
  const [shade, setShade] = useState(SHADES[2]);
  const [strength, setStrength] = useState(0.6);
  const [showOriginal, setShowOriginal] = useState(false);
  const [serviceId, setServiceId] = useState<number | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setStatus('error');
      setError('That file is not an image.');
      return;
    }
    setStatus('working');
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const width = Math.round(bitmap.width * scale);
      const height = Math.round(bitmap.height * scale);
      const work = document.createElement('canvas');
      work.width = width;
      work.height = height;
      const ctx = work.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();

      const segmenter = await getSegmenter();
      const result = segmenter.segment(work);
      const mask = result.confidenceMasks?.[1]; // category 1 is hair, 0 is background
      if (!mask) throw new Error('The model returned no hair mask.');
      const hair = resizeMask(mask.getAsFloat32Array(), mask.width, mask.height, width, height);
      result.close();

      const coverage = hair.reduce((n, v) => n + (v > 0.5 ? 1 : 0), 0) / hair.length;
      setPhoto({ width, height, base: ctx.getImageData(0, 0, width, height), hair, coverage });
      setStatus('idle');
    } catch (err) {
      console.error(err);
      setStatus('error');
      setError('The preview could not start in this browser. Check your connection and try again; the first run downloads a small hair model.');
    }
  }

  // Redraw whenever the photo, shade or strength changes.
  useEffect(() => {
    if (!photo || !canvas.current) return;
    const pixels = new Uint8ClampedArray(photo.base.data);
    if (!showOriginal) tintHair(pixels, photo.hair, hexToRgb(shade.hex), strength);
    canvas.current.width = photo.width;
    canvas.current.height = photo.height;
    canvas.current.getContext('2d')!.putImageData(new ImageData(pixels, photo.width, photo.height), 0, 0);
  }, [photo, shade, strength, showOriginal]);

  const colourServices = services.data?.filter((s) => s.category === 'Colouring') ?? [];
  const chosen = colourServices.find((s) => s.id === serviceId) ?? colourServices.find((s) => s.name === 'Full colour') ?? colourServices[0];

  const mirror = (
    <Arch tone="plain" style={[styles.frame, wide && styles.frameWide]}>
      {status === 'working' ? <Loading label="Finding your hair" /> : null}
      {!photo && status !== 'working' ? (
        <View style={styles.placeholder}>
          <Text style={[text.body, { textAlign: 'center' }]}>A clear, front-facing photo with your hair visible works best.</Text>
          <Button label="Choose a photo" onPress={() => fileInput.current?.click()} />
          <Text style={[text.meta, { textAlign: 'center' }]}>It stays on this device. Nothing is uploaded.</Text>
        </View>
      ) : null}
      <canvas
        ref={canvas}
        role="img"
        aria-label={photo ? `Your photo with ${showOriginal ? 'your own' : shade.name} hair` : 'No photo yet'}
        style={{ display: photo && status !== 'working' ? 'block' : 'none', width: '100%', height: 'auto' }}
      />
    </Arch>
  );

  const controls = (
    <View style={{ flex: 1 }}>
      <Section title="Shade">
        <View role="radiogroup" aria-label="Shade" style={styles.shades}>
          {SHADES.map((s) => {
            const on = s.hex === shade.hex;
            return (
              <Pressable key={s.hex} role="radio" aria-checked={on} aria-label={s.name} onPress={() => { setShade(s); setShowOriginal(false); }}
                style={({ hovered }: PressState) => [styles.shade, hovered && !on && { backgroundColor: colors.surface }, on && styles.shadeOn]}>
                <View style={[styles.shadeDot, { backgroundColor: s.hex }]} />
                <Text style={[text.meta, on && { color: colors.ink, fontWeight: '600' }]} numberOfLines={1}>{s.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>
      {photo ? (
        <Section title="Strength" action={<Text style={styles.percent}>{Math.round(strength * 100)}%</Text>}>
          <input type="range" min={0.1} max={1} step={0.05} value={strength} aria-label="Colour strength"
            onChange={(e) => setStrength(Number(e.target.value))} style={{ width: '100%', height: 32, accentColor: colors.plum }} />
          <View style={[styles.row, { marginTop: space.sm }]}>
            <Button small kind="secondary" label={showOriginal ? 'Show colour' : 'Show original'} onPress={() => setShowOriginal(!showOriginal)} />
            <Button small kind="quiet" label="Use another photo" onPress={() => fileInput.current?.click()} />
          </View>
          <Text style={[text.meta, { marginTop: space.md }]} testID="coverage">
            Hair found in {(photo.coverage * 100).toFixed(1)}% of the photo. Real colour also depends on your starting shade.
          </Text>
        </Section>
      ) : null}

      {chosen ? (
        <Card style={styles.book}>
          <Text style={styles.bookTitle}>Book {shade.name.toLowerCase()} at {Math.round(strength * 100)}%</Text>
          <OptionList label="Colour service" value={chosen.id} onChange={setServiceId}
            options={colourServices.map((s) => ({
              value: s.id, title: s.name, sub: narrow ? `${s.durationMin} min` : undefined,
              columns: [...(narrow ? [] : [`${s.durationMin} min`]), `from ${money(s.priceCents)}`],
            }))} />
          <Text style={text.meta}>Your colourist sees the shade and strength with the booking. The photo stays here.</Text>
          <Button label={`Book this colour · from ${money(chosen.priceCents)}`} onPress={() => nav.navigate('Book', {
            serviceId: chosen.id,
            shade: { name: shade.name, hex: shade.hex, strength: Math.round(strength * 100) },
          })} />
        </Card>
      ) : null}
    </View>
  );

  return (
    <Screen wide={wide} title="Try a colour">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        aria-label="Choose a photo"
        data-testid="photo-input"
        style={{ display: 'none' }}
        onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
      />
      {status === 'error' ? <Notice text={error} /> : null}
      {photo && photo.coverage < 0.005 ? (
        <Notice tone="info" text="No hair was found in this photo. Try one where your hair is clearly visible against the background." />
      ) : null}
      {wide ? <View style={styles.columns}>{mirror}{controls}</View> : <>{mirror}{controls}</>}
    </Screen>
  );
}

// Nearest-neighbour resize, in case the model returns a mask at a different size.
function resizeMask(mask: Float32Array, w: number, h: number, width: number, height: number): Float32Array {
  if (w === width && h === height) return mask;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.floor((y * h) / height));
    for (let x = 0; x < width; x++) out[y * width + x] = mask[sy * w + Math.min(w - 1, Math.floor((x * w) / width))];
  }
  return out;
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' },
  frame: { minHeight: 360, marginBottom: space.xl, justifyContent: 'center' },
  frameWide: { width: 440 },
  placeholder: { alignItems: 'center', gap: space.lg, padding: space.xl, paddingTop: space.xxl * 2 },
  shades: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  shade: { width: 84, alignItems: 'center', gap: space.xs, paddingVertical: space.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: 'transparent' },
  shadeOn: { borderColor: colors.ink, backgroundColor: colors.surface },
  shadeDot: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.surface, boxShadow: `0 0 0 1px ${colors.line}` },
  percent: { fontFamily: fonts.display, fontWeight: '500', fontSize: 18, color: colors.ink, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  book: { gap: space.md, borderColor: colors.plum, borderWidth: 1.5 },
  bookTitle: { fontFamily: fonts.display, fontWeight: '500', fontSize: 22, color: colors.ink },
});
