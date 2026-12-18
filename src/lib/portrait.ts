// An illustrated model, drawn in code, for showing the colour preview without anyone's photo.
// paintPortrait draws it; in 'mask' mode hair is white and everything else black, which gives
// tintHair() an exact hair mask for the before/after.

export const PORTRAIT = { width: 480, height: 560 };

type Mode = 'colour' | 'mask';

export function paintPortrait(g: CanvasRenderingContext2D, mode: Mode): void {
  const mask = mode === 'mask';
  const hairFill = (light: string, dark: string) => {
    if (mask) return '#fff';
    const grad = g.createLinearGradient(120, 60, 380, 520);
    grad.addColorStop(0, light);
    grad.addColorStop(1, dark);
    return grad;
  };
  const solid = (c: string) => (mask ? '#000' : c);

  // Wall.
  if (mask) {
    g.fillStyle = '#000';
  } else {
    const wall = g.createLinearGradient(0, 0, 0, PORTRAIT.height);
    wall.addColorStop(0, '#E9ECF1');
    wall.addColorStop(1, '#CDD3DC');
    g.fillStyle = wall;
  }
  g.fillRect(0, 0, PORTRAIT.width, PORTRAIT.height);

  // Hair behind the head: a long, loose wave falling past the shoulders.
  const back = new Path2D();
  back.moveTo(240, 58);
  back.bezierCurveTo(130, 56, 92, 150, 100, 250);
  back.bezierCurveTo(106, 330, 70, 380, 92, 450);
  back.bezierCurveTo(108, 500, 150, 520, 176, 500);
  back.lineTo(304, 500);
  back.bezierCurveTo(330, 520, 372, 500, 388, 450);
  back.bezierCurveTo(410, 380, 374, 330, 380, 250);
  back.bezierCurveTo(388, 150, 350, 56, 240, 58);
  g.fillStyle = hairFill('#6b4a36', '#2a1c15');
  g.fill(back);
  if (!mask) strands(g, back, 70, 11);

  // Shoulders in an ink top, neck, face.
  g.fillStyle = solid('#14162A');
  g.beginPath();
  g.moveTo(60, 560);
  g.bezierCurveTo(70, 470, 150, 440, 200, 432);
  g.lineTo(280, 432);
  g.bezierCurveTo(330, 440, 410, 470, 420, 560);
  g.fill();
  g.fillStyle = solid('#C98F6D');
  g.beginPath();
  g.moveTo(208, 330);
  g.lineTo(208, 420);
  g.quadraticCurveTo(240, 452, 272, 420);
  g.lineTo(272, 330);
  g.fill();
  if (!mask) {
    g.fillStyle = 'rgba(80, 40, 30, 0.18)'; // shadow under the jaw
    g.beginPath();
    g.ellipse(240, 352, 34, 16, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = solid('#D9A47F');
  g.beginPath();
  g.ellipse(240, 238, 82, 106, 0, 0, Math.PI * 2);
  g.fill();

  if (!mask) {
    g.fillStyle = 'rgba(200, 96, 104, 0.22)'; // cheeks
    for (const x of [196, 284]) {
      g.beginPath();
      g.ellipse(x, 268, 18, 10, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = '#3a2620'; // closed eyes and brows
    g.lineCap = 'round';
    g.lineWidth = 3;
    for (const x of [206, 274]) {
      g.beginPath();
      g.arc(x, 236, 13, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
    }
    g.lineWidth = 4;
    for (const [x, d] of [[204, -1], [276, 1]]) {
      g.beginPath();
      g.moveTo(x - 16, 208 + (d < 0 ? 2 : -2));
      g.quadraticCurveTo(x, 198, x + 16, 208 + (d < 0 ? -2 : 2));
      g.stroke();
    }
    g.lineWidth = 2.5;
    g.strokeStyle = 'rgba(90, 50, 40, 0.55)'; // nose
    g.beginPath();
    g.moveTo(244, 248);
    g.quadraticCurveTo(250, 276, 236, 282);
    g.stroke();
    g.fillStyle = '#9C4A5C'; // lips
    g.beginPath();
    g.moveTo(222, 308);
    g.quadraticCurveTo(240, 298, 258, 308);
    g.quadraticCurveTo(240, 324, 222, 308);
    g.fill();
  }

  // A side-swept fringe and the front pieces framing the face.
  const front = new Path2D();
  front.moveTo(152, 236);
  front.bezierCurveTo(146, 130, 210, 96, 270, 104);
  front.bezierCurveTo(330, 112, 352, 170, 330, 236);
  front.bezierCurveTo(322, 186, 290, 150, 236, 158);
  front.bezierCurveTo(206, 162, 176, 186, 168, 236);
  front.bezierCurveTo(162, 300, 172, 360, 150, 410);
  front.bezierCurveTo(136, 340, 150, 290, 152, 236);
  front.moveTo(330, 236);
  front.bezierCurveTo(336, 300, 322, 350, 344, 404);
  front.bezierCurveTo(352, 340, 346, 280, 330, 236);
  g.fillStyle = hairFill('#7a563f', '#3a281e');
  g.fill(front);
  if (!mask) strands(g, front, 36, 29);
}

// Lighter and darker lines that follow the wave, kept inside `area`, so the recolour keeps texture.
function strands(g: CanvasRenderingContext2D, area: Path2D, count: number, start: number) {
  let seed = start;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.save();
  g.clip(area);
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x0 = 100 + rand() * 280;
    const y0 = 50 + rand() * 120;
    const wave = 18 + rand() * 22;
    g.strokeStyle = rand() < 0.6 ? 'rgba(186, 140, 100, 0.28)' : 'rgba(18, 10, 6, 0.3)';
    g.lineWidth = 1.5 + rand() * 3;
    g.beginPath();
    g.moveTo(x0, y0);
    // Strands fan out from the parting and wave as they fall.
    const lean = (x0 - 240) * 0.35;
    g.bezierCurveTo(x0 + lean + wave, y0 + 130, x0 + lean - wave, y0 + 260, x0 + lean * 1.4 + wave / 2, y0 + 420);
    g.stroke();
  }
  g.restore();

}

// Draws the portrait off screen and returns its pixels and a 0..1 hair mask.
export function renderPortrait(): { base: ImageData; hair: Float32Array } {
  const draw = (mode: Mode) => {
    const c = document.createElement('canvas');
    c.width = PORTRAIT.width;
    c.height = PORTRAIT.height;
    const g = c.getContext('2d')!;
    paintPortrait(g, mode);
    return g.getImageData(0, 0, c.width, c.height);
  };
  const base = draw('colour');
  const m = draw('mask').data;
  const hair = new Float32Array(PORTRAIT.width * PORTRAIT.height);
  for (let i = 0; i < hair.length; i++) hair[i] = m[i * 4] / 255;
  return { base, hair };
}
