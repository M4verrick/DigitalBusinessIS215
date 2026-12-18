import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { useCallback, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { money, serverNow, useApi } from '../api';
import { useAuth } from '../auth';
import { dayLabel, opensLabel, walkInLabel } from '../format';
import { SHADES } from '../lib/tint';
import type { HomeStack, Tabs } from '../navigation';
import { colors, fonts, radius, space } from '../theme';
import type { Booking, NextFree, Outlet, OutletQueue, Service } from '../types';
import ColourDemo from '../ColourDemo';
import { Arch, Button, Empty, Loaded, Screen, Section, Swatch, text, type PressState } from '../ui';

type Nav = NavigationProp<HomeStack & Tabs>;
const HERO_SERVICE = 'Cut and style';
const MIRROR_WIDTH = 200;

export default function HomeScreen() {
  const { user } = useAuth();
  const nav = useNavigation<Nav>();
  const wide = useWindowDimensions().width >= 760;
  const outlets = useApi<Outlet[]>('/api/outlets');
  const bookings = useApi<Booking[]>('/api/bookings');
  const services = useApi<Service[]>('/api/services');
  const cut = services.data?.find((s) => s.name === HERO_SERVICE) ?? services.data?.[0];
  const nextFree = useApi<NextFree[]>(cut ? `/api/next-free?serviceId=${cut.id}` : null);
  useFocusEffect(useCallback(() => { bookings.reload(); nextFree.reload(); }, [bookings.reload, nextFree.reload]));

  const next = bookings.data
    ?.filter((b) => b.status === 'booked' && new Date(b.startsAt) > serverNow())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const soonest = nextFree.data?.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];

  return (
    <Screen kicker="Mirrorline Hair Studio" title={`Hello, ${user?.name.split(' ')[0]}`} wide={wide}
      onRefresh={() => { outlets.reload(); bookings.reload(); nextFree.reload(); }}>
      <View style={[styles.top, wide && styles.topWide]}>
        <Arch style={[styles.hero, wide && styles.heroWide]}>
          {Platform.OS === 'web' ? <View style={styles.mirror}><ColourDemo width={MIRROR_WIDTH} /></View> : null}
          {next ? (
            <>
              <Text style={styles.heroLabel}>Your next visit</Text>
              <Text style={styles.heroBig}>{dayLabel(next.date)} · {next.time}</Text>
              <Text style={styles.heroSub}>{next.service.name} with {next.stylist.name}</Text>
              <Text style={styles.heroSub}>{next.outlet.name}</Text>
              {next.shade ? (
                <View style={styles.heroShade}><Swatch hex={next.shade.hex} size={18} /><Text style={styles.heroSub}>{next.shade.name} at {next.shade.strength}%</Text></View>
              ) : null}
              <View style={styles.heroActions}><Button small kind="light" label="Manage booking" onPress={() => nav.navigate('Me')} /></View>
            </>
          ) : soonest && cut ? (
            <>
              <Text style={styles.heroLabel}>Next free chair</Text>
              <Text style={styles.heroBig}>{dayLabel(soonest.date)} · {soonest.time}</Text>
              <Text style={styles.heroSub}>{soonest.stylist.name}, {soonest.outlet.name.replace('Mirrorline ', '')}</Text>
              <Text style={styles.heroSub}>{cut.name} · {money(soonest.priceCents)}</Text>
              <View style={styles.heroActions}>
                <Button small kind="light" label={`Book ${soonest.time}`} onPress={() => nav.navigate('Book', {
                  outletId: soonest.outlet.id, serviceId: cut.id, date: soonest.date, time: soonest.time, stylistId: soonest.stylist.id,
                })} />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.heroLabel}>Book a chair</Text>
              <Text style={styles.heroBig}>{nextFree.loading ? 'Checking free times…' : 'No free chairs this week'}</Text>
              <View style={styles.heroActions}><Button small kind="light" label="Book a visit" onPress={() => nav.navigate('Book')} /></View>
            </>
          )}
        </Arch>
        <View style={{ flex: 1, gap: space.xl }}>
          <Section title="Outlets">
            <Loaded state={outlets} label="Loading outlets">
              {(list) => list.length === 0 ? <Empty text="No outlets yet." /> : (
                <View style={styles.outlets}>
                  {list.map((o) => (
                    <OutletRow key={o.id} outlet={o} free={nextFree.data?.find((f) => f.outlet.id === o.id)}
                      onPress={() => nav.navigate('Outlet', { outletId: o.id })} />
                  ))}
                </View>
              )}
            </Loaded>
          </Section>
          <View style={styles.links}>
            <LinkRow title="Try a colour" note="On your own photo, before you book" onPress={() => nav.navigate('StyleTab', { screen: 'TryOn' })}
              lead={<View style={styles.fan}>{SHADES.slice(1, 6).map((s, i) => <View key={s.hex} style={[styles.fanDot, { backgroundColor: s.hex, marginLeft: i ? -8 : 0 }]} />)}</View>}
              hidden={Platform.OS !== 'web' && !process.env.EXPO_PUBLIC_WEB_URL} />
            <LinkRow title="Find a style" note="Styles that fit your hair and budget" onPress={() => nav.navigate('StyleTab', { screen: 'Stylist' })} />
            <LinkRow title="Price list" note="Every service, both stylist levels" onPress={() => nav.navigate('Prices')} />
          </View>
        </View>
      </View>
    </Screen>
  );
}

function LinkRow({ title, note, onPress, lead, hidden }: { title: string; note: string; onPress: () => void; lead?: ReactNode; hidden?: boolean }) {
  if (hidden) return null;
  return (
    <Pressable role="link" onPress={onPress}
      style={({ hovered }: PressState) => [styles.link, hovered && { backgroundColor: colors.surface }]}>
      {lead}
      <View style={{ flex: 1 }}>
        <Text style={text.strong}>{title}</Text>
        <Text style={text.meta}>{note}</Text>
      </View>
      <Text aria-hidden style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function OutletRow({ outlet, free, onPress }: { outlet: Outlet; free?: NextFree; onPress: () => void }) {
  const queue = useApi<OutletQueue>(`/api/outlets/${outlet.id}/queue`);
  const narrow = useWindowDimensions().width < 600;
  const nextLine = free ? `${dayLabel(free.date)} ${free.time}` : '–';
  return (
    <Pressable role="link" aria-label={`${outlet.name}, ${outlet.address}`} onPress={onPress}
      style={({ hovered }: PressState) => [styles.outlet, hovered && { backgroundColor: colors.surface }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.outletName}>{outlet.name.replace('Mirrorline ', '')}</Text>
        <Text style={text.meta}>{outlet.area} · {outlet.address}</Text>
        {narrow ? <Text style={text.meta}>Next booking: {nextLine}</Text> : null}
      </View>
      <View style={styles.stat}>
        <Text style={text.meta}>Walk-in wait</Text>
        <Text style={styles.statValue}>{queue.data ? walkInLabel(queue.data) : queue.error ? '–' : '…'}</Text>
        {queue.data?.opensAt ? <Text style={text.meta}>{opensLabel(queue.data.opensAt)}</Text> : null}
      </View>
      {narrow ? null : (
        <View style={styles.stat}>
          <Text style={text.meta}>Next booking</Text>
          <Text style={styles.statValue}>{free ? free.time : '–'}</Text>
          {free ? <Text style={text.meta}>{dayLabel(free.date)}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { gap: space.xl },
  topWide: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xxl },
  hero: { paddingHorizontal: space.xxl, paddingTop: Platform.OS === 'web' ? space.xl : 120, paddingBottom: space.xxl, gap: space.xs },
  heroWide: { width: 400 },
  // A small mirror inside the big one: the colour before/after on the drawn model.
  mirror: { alignSelf: 'center', width: MIRROR_WIDTH, borderTopLeftRadius: MIRROR_WIDTH / 2, borderTopRightRadius: MIRROR_WIDTH / 2, overflow: 'hidden', marginBottom: space.md },
  heroLabel: { fontSize: 14, fontWeight: '600', color: colors.silver },
  heroBig: { fontFamily: fonts.display, fontWeight: '500', fontSize: 34, lineHeight: 40, color: colors.surface, marginVertical: space.xs, letterSpacing: -0.4 },
  heroSub: { fontSize: 15, lineHeight: 22, color: '#D9DCE4' },
  heroShade: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  heroActions: { flexDirection: 'row', marginTop: space.lg, alignSelf: 'flex-start' },
  links: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line, marginTop: -1 },
  chevron: { fontSize: 24, color: colors.muted },
  fan: { flexDirection: 'row' },
  fanDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.porcelain },
  outlets: { borderTopWidth: 1, borderTopColor: colors.line },
  outlet: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.lg, paddingHorizontal: space.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  outletName: { fontFamily: fonts.display, fontWeight: '500', fontSize: 21, color: colors.ink },
  stat: { width: 104, gap: 1 },
  statValue: { fontFamily: fonts.display, fontWeight: '500', fontSize: 20, color: colors.ink, fontVariant: ['tabular-nums'] },
});
