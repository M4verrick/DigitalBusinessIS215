// Draws a simple test portrait (head, hair, shoulders) on a canvas in the browser.
// Generated here so the tests never use a real person's photo.
// Returns PNG bytes. Licence: part of this repository's own code.
export async function drawPortrait(page) {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 600;
    const g = c.getContext('2d');
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

    g.fillStyle = '#c9d3d8'; // plain wall
    g.fillRect(0, 0, 480, 600);
    g.fillStyle = '#3c5a78'; // shirt
    g.beginPath();
    g.ellipse(240, 640, 220, 170, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d9a982'; // neck and face
    g.fillRect(205, 380, 70, 90);
    // Hair mass behind the head, falling to the shoulders.
    g.fillStyle = '#2b1d14';
    g.beginPath();
    g.ellipse(240, 250, 150, 170, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d9a982';
    g.beginPath();
    g.ellipse(240, 300, 95, 125, 0, 0, Math.PI * 2);
    g.fill();
    // Fringe and strands for texture.
    g.fillStyle = '#2b1d14';
    g.beginPath();
    g.ellipse(240, 200, 110, 70, 0, Math.PI, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 900; i++) {
      const a = rand() * Math.PI * 2;
      const r = 120 + rand() * 60;
      const x = 240 + Math.cos(a) * r * 0.85;
      const y = 260 + Math.sin(a) * r;
      if (y > 340) continue;
      g.strokeStyle = rand() > 0.5 ? '#4a3222' : '#1a110b';
      g.lineWidth = 1 + rand() * 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (rand() - 0.5) * 30, y + 20, x + (rand() - 0.5) * 20, y + 40);
      g.stroke();
    }
    // Eyes, brows and mouth.
    g.fillStyle = '#2a2420';
    for (const x of [205, 275]) {
      g.beginPath();
      g.ellipse(x, 300, 9, 6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillRect(x - 18, 278, 36, 5);
    }
    g.strokeStyle = '#9b4a43';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(240, 350, 25, 0.2 * Math.PI, 0.8 * Math.PI);
    g.stroke();
    return c.toDataURL('image/png');
  });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}
