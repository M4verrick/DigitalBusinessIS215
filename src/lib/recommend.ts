// Style finder: a short list of hand-written rules, not a trained model.
// Every suggestion carries the main reason it was picked.

export type FaceShape = 'oval' | 'round' | 'square' | 'heart' | 'long';
export type HairType = 'straight' | 'wavy' | 'curly' | 'coily';
export type Upkeep = 'low' | 'medium' | 'high';
export type Budget = 'under40' | 'under80' | 'any';

export type Answers = { face: FaceShape; hair: HairType; upkeep: Upkeep; budget: Budget };
export type PricedService = { id: number; name: string; priceCents: number };

type Style = {
  name: string;
  look: string;
  serviceName: string; // the bookable service this style needs
  faces: FaceShape[];
  faceWhy: string;
  hair: HairType[];
  upkeep: Upkeep;
};

export const STYLES: Style[] = [
  { name: 'Long layers', look: 'Layers that start below the chin and move when you do.', serviceName: 'Cut and style',
    faces: ['round', 'square', 'oval', 'heart'], faceWhy: 'long layers draw the eye down and soften width at the jaw', hair: ['straight', 'wavy'], upkeep: 'low' },
  { name: 'Chin-length bob', look: 'A clean line at the jaw with a little bend at the ends.', serviceName: 'Cut and style',
    faces: ['oval', 'heart', 'long'], faceWhy: 'a jaw-level line adds width where the face is narrowest', hair: ['straight', 'wavy'], upkeep: 'medium' },
  { name: 'Pixie cut', look: 'Short and tapered, with texture on top.', serviceName: 'Cut and style',
    faces: ['oval', 'heart'], faceWhy: 'a short shape shows off balanced features and a narrower chin', hair: ['straight', 'wavy'], upkeep: 'high' },
  { name: 'Curtain fringe', look: 'A soft fringe parted in the middle that frames the eyes.', serviceName: 'Express trim',
    faces: ['long', 'square', 'heart', 'oval'], faceWhy: 'a fringe shortens a long face and softens a strong forehead', hair: ['straight', 'wavy'], upkeep: 'medium' },
  { name: 'Textured quiff', look: 'Short sides with height and texture on top.', serviceName: 'Cut and style',
    faces: ['round', 'oval', 'square'], faceWhy: 'height on top makes a round or square face look longer', hair: ['straight', 'wavy', 'curly'], upkeep: 'medium' },
  { name: 'Tapered fade', look: 'Sides that fade close to the skin, length kept on top.', serviceName: 'Cut and style',
    faces: ['oval', 'square', 'round', 'long'], faceWhy: 'tight sides sharpen the outline of most face shapes', hair: ['straight', 'wavy', 'curly', 'coily'], upkeep: 'high' },
  { name: 'Shaped curls', look: 'Curls cut dry, one by one, so they sit in a rounded shape.', serviceName: 'Restyle consultation and cut',
    faces: ['oval', 'round', 'square', 'heart', 'long'], faceWhy: 'the shape is built around your face, so it works for any face shape', hair: ['curly', 'coily'], upkeep: 'low' },
  { name: 'Soft perm waves', look: 'Loose, lasting waves that need little styling each day.', serviceName: 'Soft perm',
    faces: ['long', 'oval', 'heart'], faceWhy: 'waves add width at the sides, which balances a longer face', hair: ['straight'], upkeep: 'low' },
  { name: 'Face-framing highlights', look: 'Lighter pieces around the face, the rest left natural.', serviceName: 'Highlights',
    faces: ['round', 'square', 'oval', 'heart', 'long'], faceWhy: 'light near the face lifts the features whatever the shape', hair: ['straight', 'wavy', 'curly'], upkeep: 'medium' },
];

const UPKEEP_ORDER: Upkeep[] = ['low', 'medium', 'high'];
export const BUDGET_LIMIT_CENTS: Record<Budget, number> = { under40: 4000, under80: 8000, any: Infinity };

export type Recommendation = {
  style: string;
  look: string;
  service: PricedService;
  score: number;
  reason: string;
};

type RuledOut = { style: string; why: string; kind: 'hair' | 'upkeep' | 'budget'; priceCents: number };
// `closest`: when nothing fits, the cheapest style that only misses on upkeep or budget,
// the two answers the customer can change.
export type Result = { picks: Recommendation[]; ruledOut: RuledOut[]; closest: RuledOut | null };

// Rules, in order:
// 1. Hair type must be one the style works with, or the style is ruled out.
// 2. Upkeep must not be above what the customer wants, or it is ruled out.
// 3. Price (from the live price list) must be within budget, or it is ruled out.
// 4. Score: +3 if the style suits the face shape, +2 for the hair type, +1 for upkeep.
// The three highest scores win; ties go to the cheaper style. The reason shown is the face-shape
// rule when it matched, otherwise the hair type.
export function recommend(answers: Answers, services: PricedService[]): Result {
  const picks: Recommendation[] = [];
  const ruledOut: Result['ruledOut'] = [];

  for (const style of STYLES) {
    const service = services.find((s) => s.name === style.serviceName);
    if (!service) continue; // the salon does not offer what this style needs
    if (!style.hair.includes(answers.hair)) {
      ruledOut.push({ style: style.name, why: `is not suited to ${answers.hair} hair`, kind: 'hair', priceCents: service.priceCents });
      continue;
    }
    if (UPKEEP_ORDER.indexOf(style.upkeep) > UPKEEP_ORDER.indexOf(answers.upkeep)) {
      ruledOut.push({ style: style.name, why: `needs ${style.upkeep} upkeep, more than you want`, kind: 'upkeep', priceCents: service.priceCents });
      continue;
    }
    if (service.priceCents > BUDGET_LIMIT_CENTS[answers.budget]) {
      ruledOut.push({ style: style.name, why: `starts at $${service.priceCents / 100}, over your budget`, kind: 'budget', priceCents: service.priceCents });
      continue;
    }

    const suitsFace = style.faces.includes(answers.face);
    const score = 3 + (suitsFace ? 3 : 0); // hair (+2) and upkeep (+1) always matched by this point
    const reason = suitsFace
      ? `Suits a ${answers.face} face: ${style.faceWhy}.`
      : `Works with ${answers.hair} hair at the upkeep you want.`;
    picks.push({ style: style.name, look: style.look, service, score, reason });
  }

  picks.sort((a, b) => b.score - a.score || a.service.priceCents - b.service.priceCents);
  const closest = picks.length ? null : ruledOut.filter((r) => r.kind !== 'hair').sort((a, b) => a.priceCents - b.priceCents)[0] ?? null;
  return { picks: picks.slice(0, 3), ruledOut, closest };
}
