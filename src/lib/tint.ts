export type Rgb = [number, number, number];

// The shades offered in the colour preview, named as a colourist would.
export const SHADES = [
  { name: 'Espresso', hex: '#3b2a20' }, { name: 'Chestnut', hex: '#7a3f22' }, { name: 'Copper', hex: '#b5562b' },
  { name: 'Honey', hex: '#c9984a' }, { name: 'Rose gold', hex: '#b76e79' }, { name: 'Plum', hex: '#5e2a4a' },
  { name: 'Ash blonde', hex: '#cdbfa6' }, { name: 'Midnight', hex: '#1f2e4f' },
];

// Recolours hair pixels in place.
// `pixels` is RGBA image data; `hairMask` holds one 0..1 confidence per pixel.
// The new colour is shaded by the original brightness so strands and shadows stay
// visible, then blended in by mask confidence times `strength` (0..1).
export function tintHair(pixels: Uint8ClampedArray, hairMask: Float32Array, color: Rgb, strength: number): void {
  for (let i = 0; i < hairMask.length; i++) {
    const amount = Math.min(1, Math.max(0, hairMask[i] * strength));
    if (amount === 0) continue;
    const p = i * 4;
    const brightness = (0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]) / 255;
    const shade = 0.35 + 0.9 * brightness;
    for (let c = 0; c < 3; c++) {
      pixels[p + c] = pixels[p + c] * (1 - amount) + Math.min(255, color[c] * shade) * amount;
    }
  }
}

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
