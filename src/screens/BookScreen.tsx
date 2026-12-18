import { useFocusEffect, useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { api, money, useApi } from '../api';
import { dayLabel, dayParts, formatDay, salonDate } from '../format';
import type { Tabs } from '../navigation';
import { colors, fonts, radius, space } from '../theme';
import type { Availability, Booking, Outlet, Service, Shade } from '../types';
import { Button, Card, Empty, Loaded, Notice, OptionList, Screen, Section, Segmented, Swatch, TimeGrid, text, type PressState } from '../ui';

const WEEKS_AHEAD = 8;

type Pick = { stylistId: number; time: string };
type Request = { style?: string; shade?: Shade; maxPriceCents?: number };

export default function BookScreen() {
  const nav = useNavigation<NavigationProp<Tabs>>();
  const { params } = useRoute<RouteProp<Tabs, 'Book'>>();
  const { width } = useWindowDimensions();
  const twoColumns = width >= 1180;
  const narrow = width < 600;
  const outlets = useApi<Outlet[]>('/api/outlets');
  const services = useApi<Service[]>('/api/services');

  const [outletId, setOutletId] = useState<number | null>(null);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [date, setDate] = useState(salonDate());
  const [pick, setPick] = useState<Pick | null>(null);
  const [request, setRequest] = useState<Request>({});
  const [moving, setMoving] = useState<Booking | null>(null); // the booking being rescheduled
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Booking | null>(null);
  const preset = useRef<Pick | null>(null); // a time chosen on another screen, applied once its day loads

  // The confirmation is for the moment just after booking; leaving the tab clears it.
  useFocusEffect(useCallback(() => () => setDone(null), []));

  // Arriving from another screen with choices already made.
  useEffect(() => {
    if (!params || Object.values(params).every((v) => v === undefined)) return; // also skips our own reset below
    setDone(null);
    setError(null);
    if (params.rescheduleId) {
      api<Booking[]>('/api/bookings').then((list) => {
        const b = list.find((x) => x.id === params.rescheduleId);
        if (!b) return;
        setMoving(b);
        setOutletId(b.outlet.id);
        setServiceId(b.service.id);
        setDate(b.date);
      }).catch((err) => setError(err.message));
      return;
    }
    setMoving(null);
    if (params.outletId) setOutletId(params.outletId);
    if (params.serviceId) setServiceId(params.serviceId);
    if (params.date) setDate(params.date);
    preset.current = params.stylistId && params.time ? { stylistId: params.stylistId, time: params.time } : null;
    setPick(preset.current);
    setRequest({ style: params.style, shade: params.shade, maxPriceCents: params.maxPriceCents });
  }, [params]);

  const query = outletId && serviceId
    ? `/api/availability?outletId=${outletId}&serviceId=${serviceId}&date=${date}${moving ? `&ignoreBooking=${moving.id}` : ''}`
    : null;
  const availability = useApi<Availability>(query);
  useEffect(() => {
    setPick(preset.current);
    preset.current = null;
  }, [query]);

  const service = services.data?.find((s) => s.id === serviceId);
  const stylist = availability.data?.stylists.find((s) => s.id === pick?.stylistId);
  const picked = pick && stylist?.slots.includes(pick.time) ? pick : null;

  // A shade only makes sense on a colour service; switching to a cut drops it.
  function chooseService(id: number) {
    setServiceId(id);
    if (services.data?.find((s) => s.id === id)?.category !== 'Colouring') setRequest((r) => ({ ...r, shade: undefined }));
  }

  function clearParams() {
    nav.setParams({
      rescheduleId: undefined, outletId: undefined, serviceId: undefined, date: undefined, time: undefined,
      stylistId: undefined, style: undefined, shade: undefined, maxPriceCents: undefined,
    });
  }

  async function confirm() {
    if (!picked || !serviceId) return;
    setBusy(true);
    setError(null);
    try {
      const body = { stylistId: picked.stylistId, date, time: picked.time };
      const booking = moving
        ? await api<Booking>(`/api/bookings/${moving.id}`, { method: 'PATCH', body })
        : await api<Booking>('/api/bookings', { method: 'POST', body: { ...body, serviceId, style: request.style, shade: request.shade } });
      setDone(booking);
      availability.reload(); // the slot just taken must not be offered by "Book another"
      setMoving(null);
      setPick(null);
      setRequest({});
      clearParams();
    } catch (err) {
      setError((err as Error).message);
      availability.reload(); // someone may have taken the slot; show what is free now
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen kicker="Booked" title="See you soon">
        <Card style={styles.ticket}>
          <Text style={styles.big}>{formatDay(done.date)} · {done.time}</Text>
          <Text style={text.body}>{done.service.name} with {done.stylist.name}</Text>
          {done.shade ? <ShadeLine shade={done.shade} /> : null}
          {done.style ? <Text style={text.soft}>Style: {done.style}</Text> : null}
          <Text style={text.meta}>{done.outlet.name} · {money(done.priceCents)}, paid at the salon</Text>
        </Card>
        <View style={styles.row}>
          <Button label="My bookings" onPress={() => nav.navigate('Me')} />
          <Button kind="secondary" label="Book another" onPress={() => setDone(null)} />
        </View>
      </Screen>
    );
  }

  const choices = !moving ? (
    <>
      <Section title="Outlet">
        <Loaded state={outlets} label="Loading outlets">
          {(list) => (
            <Segmented label="Outlet" value={outletId} onChange={setOutletId}
              options={list.map((o) => ({ value: o.id, label: o.name.replace('Mirrorline ', ''), sub: o.area }))} />
          )}
        </Loaded>
      </Section>
      <Section title="Service">
        <Loaded state={services} label="Loading services">
          {(list) => (
            <OptionList label="Service" value={serviceId} onChange={chooseService}
              options={list.map((s) => ({
                value: s.id, title: s.name, sub: narrow ? `${s.durationMin} min` : undefined,
                columns: [...(narrow ? [] : [`${s.durationMin} min`]), `${money(s.priceCents)}–${money(s.seniorPriceCents).slice(1)}`],
              }))} />
          )}
        </Loaded>
      </Section>
    </>
  ) : (
    <Notice tone="info" text={`Now: ${formatDay(moving.date)} at ${moving.time}, ${moving.service.name} with ${moving.stylist.name}. Outlet and service stay the same.`} />
  );

  const times = (
    <>
      <Section title={moving ? 'New day' : 'Day'}>
        <DayStrip value={date} onChange={setDate} />
      </Section>
      <Section title={availability.data ? `Free times · ${dayLabel(availability.data.date)}` : 'Free times'}>
        {!query ? (
          <Empty text="Choose an outlet and a service to see free times." />
        ) : (
          <Loaded state={availability} label="Finding free times">
            {(a) => {
              const max = request.maxPriceCents ?? Infinity;
              const working = a.stylists.filter((s) => s.working)
                .sort((x, y) => Number(x.priceCents > max) - Number(y.priceCents > max) || x.priceCents - y.priceCents);
              if (working.length === 0) return <Empty text={`Nobody is working on ${formatDay(a.date)}. Try another day.`} />;
              return (
                <View style={styles.stylists}>
                  {working.map((s) => (
                    <View key={s.id} style={styles.stylist}>
                      <View style={styles.stylistHead}>
                        <Text style={styles.stylistName}>{s.name}</Text>
                        <Text style={text.meta}>{s.level === 'senior' ? 'Senior stylist' : 'Stylist'}</Text>
                        <Text style={[styles.price, s.priceCents > max && { color: colors.muted }]}>{money(s.priceCents)}</Text>
                      </View>
                      {s.priceCents > max ? <Text style={[text.meta, styles.over]}>Over your {money(max)} budget</Text> : null}
                      {s.slots.length === 0 ? (
                        <Text style={text.meta}>No free times this day.</Text>
                      ) : (
                        <TimeGrid label={`Times with ${s.name}`} times={s.slots} disabled={availability.loading} value={pick?.stylistId === s.id ? pick.time : null}
                          onChange={(t) => setPick({ stylistId: s.id, time: t })} />
                      )}
                    </View>
                  ))}
                </View>
              );
            }}
          </Loaded>
        )}
      </Section>

      {error ? <Notice text={error} /> : null}
      {picked && stylist && service ? (
        <View style={[styles.summary, Platform.OS === 'web' && styles.sticky]}>
          <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
            <Text style={styles.summaryWhen}>{formatDay(date)} · {picked.time}</Text>
            <Text style={styles.summaryText}>{service.name} with {stylist.name} · {money(stylist.priceCents)}</Text>
          </View>
          <Button kind="light" label={moving ? 'Move booking' : 'Confirm booking'} busy={busy} onPress={confirm} />
        </View>
      ) : null}
      {moving ? <Button kind="quiet" label="Keep the current time" onPress={() => { setMoving(null); clearParams(); nav.navigate('Me'); }} /> : null}
    </>
  );

  return (
    <Screen wide={twoColumns} kicker={moving ? `Moving booking #${moving.id}` : 'New booking'} title={moving ? 'Pick a new time' : 'Book a visit'}>
      {request.shade || request.style || request.maxPriceCents ? <RequestStrip request={request} onClear={() => setRequest({})} /> : null}
      {twoColumns ? (
        <View style={styles.columns}>
          <View style={styles.left}>{choices}</View>
          <View style={styles.right}>{times}</View>
        </View>
      ) : (
        <>{choices}{times}</>
      )}
    </Screen>
  );
}

function ShadeLine({ shade }: { shade: Shade }) {
  return (
    <View style={styles.shadeLine}>
      <Swatch hex={shade.hex} size={18} />
      <Text style={text.body}>{shade.name} at {shade.strength}%</Text>
    </View>
  );
}

// What the customer is coming in for, carried from the style finder or the colour preview.
function RequestStrip({ request, onClear }: { request: Request; onClear: () => void }) {
  const parts = [request.style && `Style: ${request.style}`, request.maxPriceCents && `budget up to ${money(request.maxPriceCents)}`].filter(Boolean).join(' · ');
  return (
    <View style={styles.request} role="status">
      {request.shade ? <Swatch hex={request.shade.hex} size={28} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {request.shade ? <Text style={text.strong}>{request.shade.name} at {request.shade.strength}%, from your colour preview</Text> : null}
        {parts ? <Text style={request.shade ? text.meta : text.strong}>{parts.charAt(0).toUpperCase() + parts.slice(1)}</Text> : null}
        <Text style={text.meta}>Your stylist sees this with the booking. Your photo stays on your device.</Text>
      </View>
      <Button small kind="quiet" label="Remove" onPress={onClear} />
    </View>
  );
}

// One week at a time, with arrows; every day is shown whole.
function DayStrip({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const offset = Math.max(0, Math.round((Date.parse(value) - Date.parse(salonDate())) / 86400_000));
  const [week, setWeek] = useState(Math.floor(offset / 7));
  useEffect(() => setWeek(Math.floor(offset / 7)), [offset]);
  const days = Array.from({ length: 7 }, (_, i) => salonDate(week * 7 + i));
  return (
    <View>
      <View style={styles.weekHead}>
        <Text style={text.strong}>{dayParts(days[0]).month}</Text>
        <View style={styles.row}>
          <Arrow label="Previous week" glyph="‹" disabled={week === 0} onPress={() => setWeek(week - 1)} />
          <Arrow label="Next week" glyph="›" disabled={week >= WEEKS_AHEAD - 1} onPress={() => setWeek(week + 1)} />
        </View>
      </View>
      <View role="radiogroup" aria-label="Day" style={styles.days}>
        {days.map((d) => {
          const on = d === value;
          const p = dayParts(d);
          return (
            <Pressable key={d} role="radio" aria-checked={on} aria-label={dayLabel(d)} onPress={() => onChange(d)}
              style={({ hovered }: PressState) => [styles.day, hovered && !on && styles.dayHover, on && styles.dayOn]}>
              <Text style={[styles.dayName, on && { color: colors.silver }]}>{d === salonDate() ? 'Today' : p.weekday}</Text>
              <Text style={[styles.dayNum, on && { color: colors.surface }]}>{p.day}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Arrow({ label, glyph, disabled, onPress }: { label: string; glyph: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable role="button" aria-label={label} aria-disabled={disabled} disabled={disabled} onPress={onPress}
      style={({ hovered }: PressState) => [styles.arrow, hovered && !disabled && styles.dayHover, disabled && { opacity: 0.35 }]}>
      <Text style={styles.arrowGlyph}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ticket: { gap: space.xs, marginBottom: space.xl },
  big: { fontFamily: fonts.display, fontWeight: '500', fontSize: 28, color: colors.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  columns: { flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' },
  left: { flex: 5 },
  right: { flex: 6 },
  stylists: { gap: space.lg },
  stylist: { gap: space.sm, paddingBottom: space.lg, borderBottomWidth: 1, borderBottomColor: colors.line },
  stylistHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  stylistName: { fontFamily: fonts.display, fontWeight: '500', fontSize: 18, color: colors.ink },
  price: { marginLeft: 'auto', fontFamily: fonts.display, fontWeight: '500', fontSize: 18, color: colors.ink },
  over: { marginTop: -4 },
  summary: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, padding: space.lg,
    backgroundColor: colors.ink, borderRadius: radius.md, marginBottom: space.md,
  },
  // Web only: the summary stays in view at the bottom while scrolling through times.
  sticky: { position: 'sticky', bottom: space.sm, zIndex: 1 } as unknown as ViewStyle,
  summaryWhen: { fontFamily: fonts.display, fontWeight: '500', fontSize: 20, color: colors.surface },
  summaryText: { fontSize: 14, color: colors.silver },
  shadeLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  request: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingLeft: space.lg,
    backgroundColor: colors.plumTint, borderRadius: radius.md, marginBottom: space.xl,
  },
  weekHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  arrow: { width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  arrowGlyph: { fontSize: 24, lineHeight: 26, color: colors.ink },
  days: { flexDirection: 'row', gap: space.xs },
  day: { flex: 1, minWidth: 0, minHeight: 60, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  dayHover: { borderColor: colors.plum },
  dayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayName: { fontSize: 12, fontWeight: '600', color: colors.muted },
  dayNum: { fontFamily: fonts.display, fontWeight: '500', fontSize: 20, color: colors.ink, fontVariant: ['tabular-nums'] },
});
