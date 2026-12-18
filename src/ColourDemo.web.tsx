// A before/after of the colour preview on the drawn model: the left side is the drawing, the
// right side the same pixels through tintHair(). Drag across the picture to compare; tap a shade.
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PORTRAIT, renderPortrait } from './lib/portrait';
import { hexToRgb, SHADES, tintHair } from './lib/tint';
import { colors, space } from './theme';

let model: ReturnType<typeof renderPortrait> | null = null;
const tinted = new Map<string, ImageData>();
function shadeImage(hex: string): ImageData {
  model ??= renderPortrait();
  let img = tinted.get(hex);
  if (!img) {
    const pixels = new Uint8ClampedArray(model.base.data);
    tintHair(pixels, model.hair, hexToRgb(hex), 0.85);
    img = new ImageData(pixels, PORTRAIT.width, PORTRAIT.height);
    tinted.set(hex, img);
  }
  return img;
}

export default function ColourDemo({ width }: { width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shade, setShade] = useState(SHADES[5]); // plum
  const [split, setSplit] = useState(0.45);
  const height = Math.round((width * PORTRAIT.height) / PORTRAIT.width);
  const small = width < 260; // no room for the shade row: the shade name steps through them instead

  useEffect(() => {
    const g = canvas.current?.getContext('2d');
    if (!g) return;
    const after = shadeImage(shade.hex);
    const x = Math.round(split * PORTRAIT.width);
    g.putImageData(model!.base, 0, 0);
    g.putImageData(after, 0, 0, x, 0, PORTRAIT.width - x, PORTRAIT.height);
    g.fillStyle = '#F7F8FA';
    g.fillRect(x - 1.5, 0, 3, PORTRAIT.height);
    g.beginPath();
    g.arc(x, PORTRAIT.height * 0.62, 16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#14162A';
    g.font = '600 18px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('‹ ›', x, PORTRAIT.height * 0.62 + 6);
  }, [shade, split]);

  return (
    <View style={{ width, gap: space.sm }}>
      <View style={{ width, height }}>
        <canvas ref={canvas} width={PORTRAIT.width} height={PORTRAIT.height} role="img"
          aria-label={`Drawn model, natural hair on the left, ${shade.name.toLowerCase()} on the right`}
          style={{ width, height, display: 'block' }} />
        <input type="range" min={0.05} max={0.95} step={0.01} value={split} aria-label="Compare before and after"
          onChange={(e) => setSplit(Number(e.target.value))}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'ew-resize' }} />
        <Text style={[styles.tag, { left: 8 }]}>Before</Text>
        {small ? (
          <Pressable role="button" aria-label={`${shade.name}, show the next shade`} style={styles.next}
            onPress={() => setShade(SHADES[(SHADES.indexOf(shade) + 1) % SHADES.length])}>
            <Text style={styles.nextText}>{shade.name} ›</Text>
          </Pressable>
        ) : <Text style={[styles.tag, { right: 8 }]}>{shade.name}</Text>}
      </View>
      {small ? null : <View role="radiogroup" aria-label="Shade on the model" style={styles.dots}>
        {SHADES.map((s) => (
          <Pressable key={s.hex} role="radio" aria-checked={s.hex === shade.hex} aria-label={s.name} onPress={() => setShade(s)} style={styles.dotHit}>
            <View style={[styles.dot, { backgroundColor: s.hex }, s.hex === shade.hex && styles.dotOn]} />
          </Pressable>
        ))}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { position: 'absolute', bottom: 8, fontSize: 12, fontWeight: '600', color: colors.ink, backgroundColor: 'rgba(247, 248, 250, 0.85)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, pointerEvents: 'none' },
  next: { position: 'absolute', right: 4, bottom: 4, minHeight: 32, paddingHorizontal: 8, justifyContent: 'center', borderRadius: 4, backgroundColor: 'rgba(247, 248, 250, 0.9)' },
  nextText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  dotHit: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 26, height: 26, borderRadius: 14, borderWidth: 2, borderColor: 'rgba(247, 248, 250, 0.35)' },
  dotOn: { borderColor: colors.surface, transform: [{ scale: 1.15 }] },
});
