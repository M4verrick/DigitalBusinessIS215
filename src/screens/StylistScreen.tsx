import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { money, useApi } from '../api';
import { BUDGET_LIMIT_CENTS, recommend, type Answers, type Budget, type FaceShape, type HairType, type Upkeep } from '../lib/recommend';
import { SHADES } from '../lib/tint';
import type { StyleStack, Tabs } from '../navigation';
import { colors, fonts, radius, space } from '../theme';
import type { Service } from '../types';
import ColourDemo from '../ColourDemo';
import { Arch, Button, Empty, Loaded, Screen, Section, Segmented, text } from '../ui';

const FACES: { value: FaceShape; label: string }[] = [
  { value: 'oval', label: 'Oval' }, { value: 'round', label: 'Round' }, { value: 'square', label: 'Square' },
  { value: 'heart', label: 'Heart' }, { value: 'long', label: 'Long' },
];
const HAIR: { value: HairType; label: string }[] = [
  { value: 'straight', label: 'Straight' }, { value: 'wavy', label: 'Wavy' }, { value: 'curly', label: 'Curly' }, { value: 'coily', label: 'Coily' },
];
const UPKEEP: { value: Upkeep; label: string; sub: string }[] = [
  { value: 'low', label: 'Low', sub: 'wash and go' }, { value: 'medium', label: 'Medium', sub: 'some styling' }, { value: 'high', label: 'High', sub: 'regular trims' },
];
const BUDGET: { value: Budget; label: string }[] = [{ value: 'under40', label: 'Up to $40' }, { value: 'under80', label: 'Up to $80' }, { value: 'any', label: 'Any' }];

// The preview runs in a browser; native builds offer it only when a web address is configured.
const canPreview = Platform.OS === 'web' || !!process.env.EXPO_PUBLIC_WEB_URL;

export default function StylistScreen() {
  const nav = useNavigation<NavigationProp<StyleStack & Tabs>>();
  const wide = useWindowDimensions().width >= 1100;
  const services = useApi<Service[]>('/api/services');
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const [archWidth, setArchWidth] = useState(0);
  const set = <K extends keyof Answers>(key: K) => (value: Answers[K]) => setAnswers((a) => ({ ...a, [key]: value }));
  const complete = answers.face && answers.hair && answers.upkeep && answers.budget;

  const colour = canPreview ? (
    <Arch style={[styles.colour, wide && styles.colourWide]}>
      <View onLayout={(e) => setArchWidth(e.nativeEvent.layout.width)}>
        {archWidth ? <ColourDemo width={archWidth} /> : null}
      </View>
      <View style={styles.colourBody}>
        {Platform.OS === 'web' ? null : (
          <View style={styles.fan} aria-hidden>
            {SHADES.slice(0, 6).map((s, i) => <View key={s.hex} style={[styles.fanDot, { backgroundColor: s.hex, marginLeft: i ? -10 : 0 }]} />)}
          </View>
        )}
        <Text style={styles.colourTitle}>See a colour on you first</Text>
        <Text style={styles.colourText}>Drag across the model to compare. Then try shades on your own photo, which stays on your device, and book the one you like.</Text>
        <View style={{ alignSelf: 'flex-start', marginTop: space.md }}>
          <Button kind="light" label="Try a colour" onPress={() => nav.navigate('TryOn')} />
        </View>
      </View>
    </Arch>
  ) : null;

  const finder = (
    <View style={{ flex: 1 }}>
      <Section title="Face shape"><Segmented label="Face shape" options={FACES} value={answers.face} onChange={set('face')} /></Section>
      <Section title="Hair type"><Segmented label="Hair type" options={HAIR} value={answers.hair} onChange={set('hair')} /></Section>
      <Section title="Upkeep you want"><Segmented label="Upkeep" options={UPKEEP} value={answers.upkeep} onChange={set('upkeep')} /></Section>
      <Section title="Budget for the visit"><Segmented label="Budget" options={BUDGET} value={answers.budget} onChange={set('budget')} /></Section>

      <Section title="Our picks">
        {!complete ? (
          <Empty text="Answer the four questions to see styles that suit you." />
        ) : (
          <Loaded state={services} label="Loading prices">
            {(list) => {
              const { picks, closest } = recommend(answers as Answers, list);
              if (picks.length === 0) {
                return <Empty text={closest
                  ? `Nothing fits all four answers. The closest is ${closest.style}, which ${closest.why}.`
                  : 'Nothing on our list suits these answers. A stylist at the outlet can suggest something in person.'} />;
              }
              return (
                <View style={styles.picks}>
                  {picks.map((p, i) => (
                    <View key={p.style} style={styles.pick}>
                      <Text style={styles.rank}>{i + 1}</Text>
                      <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
                        <Text style={styles.pickName}>{p.style}</Text>
                        <Text style={text.soft}>{p.look}</Text>
                        <Text style={styles.reason}>{p.reason}</Text>
                      </View>
                      <Button small kind={i === 0 ? 'primary' : 'secondary'} label={`Book · ${money(p.service.priceCents)}`}
                        onPress={() => nav.navigate('Book', {
                          serviceId: p.service.id, style: p.style,
                          maxPriceCents: Number.isFinite(BUDGET_LIMIT_CENTS[answers.budget!]) ? BUDGET_LIMIT_CENTS[answers.budget!] : undefined,
                        })} />
                    </View>
                  ))}
                </View>
              );
            }}
          </Loaded>
        )}
      </Section>
    </View>
  );

  return (
    <Screen wide={wide} kicker="Style" title="Find your look">
      {wide ? <View style={styles.columns}>{colour}{finder}</View> : <>{colour}{finder}</>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' },
  colour: { marginBottom: space.xxl },
  colourWide: { width: 380 },
  colourBody: { paddingHorizontal: space.xl + 4, paddingTop: Platform.OS === 'web' ? space.md : 120, paddingBottom: space.xl + 4, gap: space.sm },
  fan: { flexDirection: 'row', marginBottom: space.sm },
  fanDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: colors.ink },
  colourTitle: { fontFamily: fonts.display, fontWeight: '500', fontSize: 26, lineHeight: 32, color: colors.surface },
  colourText: { fontSize: 15, lineHeight: 22, color: '#D9DCE4' },
  picks: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  pick: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.line },
  rank: { fontFamily: fonts.display, fontWeight: '500', fontSize: 30, lineHeight: 34, color: colors.plum, width: 26, alignSelf: 'flex-start' },
  pickName: { fontFamily: fonts.display, fontWeight: '500', fontSize: 20, color: colors.ink },
  reason: { fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: space.xs },
});
