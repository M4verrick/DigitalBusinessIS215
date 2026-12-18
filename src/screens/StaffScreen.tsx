import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api, money, useApi } from '../api';
import { formatDay, opensLabel, waitLabel } from '../format';
import { colors, fonts, radius, space } from '../theme';
import type { Booking, QueueEntry, Service, StaffToday } from '../types';
import { Button, Empty, Field, Loaded, Notice, OptionList, Screen, Section, Swatch, confirm, text } from '../ui';

const REFRESH_MS = 20_000;
const REWARD_SERVICE = 'Express trim'; // what a full loyalty card pays for

type Act = (key: string, path: string, body?: unknown) => Promise<void>;

export default function StaffScreen() {
  const today = useApi<StaffToday>('/api/staff/today');
  const wide = useWindowDimensions().width >= 1100;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    today.reload();
    const timer = setInterval(today.reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [today.reload]));

  // Every desk action is a POST followed by a refresh of the whole sheet.
  const act: Act = async (key, path, body) => {
    setBusy(key);
    setError(null);
    try {
      await api(path, { method: 'POST', body });
      await today.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  async function redeem(bookingId: number, name: string) {
    if (await confirm('Use a free trim?', `${name} has a full loyalty card. This express trim becomes free.`, 'Use it')) {
      await act(`r${bookingId}`, `/api/staff/bookings/${bookingId}/redeem`);
    }
  }

  return (
    <Screen wide kicker={today.data ? `${today.data.outlet.name} · front desk` : 'Front desk'}
      title={today.data ? `${formatDay(today.data.date)}, ${today.data.now}` : 'Today'} onRefresh={today.reload}>
      {error ? <Notice text={error} /> : null}
      <Loaded state={today} label="Loading today">
        {(t) => {
          const working = t.stylists.filter((s) => s.shift);
          const off = t.stylists.filter((s) => !s.shift);
          return (
            <View style={[styles.sheet, wide && styles.sheetWide]}>
              <View style={[styles.stylists, wide && styles.stylistsWide]}>
                {working.map((s) => {
                  const items: Item[] = [
                    ...t.bookings.filter((b) => b.stylist.id === s.id).map((b) => ({ kind: 'booking' as const, time: b.time, booking: b })),
                    ...t.queue.serving.filter((e) => e.stylist?.id === s.id).map((e) => ({ kind: 'walkin' as const, time: e.startTime ?? '', entry: e })),
                  ].sort((a, b) => a.time.localeCompare(b.time));
                  const walkIn = t.queue.serving.find((e) => e.stylist?.id === s.id);
                  const free = t.queue.freeStylists.find((f) => f.id === s.id);
                  return (
                    <View key={s.id} style={[styles.stylist, wide && styles.stylistWide]}>
                      <View style={styles.stylistHead}>
                        <Text style={styles.stylistName}>{s.name}</Text>
                        <Text style={text.meta}>{s.level === 'senior' ? 'Senior' : 'Stylist'} · {s.shift!.start}–{s.shift!.end}</Text>
                        <Text style={[styles.state, free && { color: colors.ok }]}>
                          {walkIn ? `With ${walkIn.name} until ${walkIn.endTime}`
                            : free ? `Free${free.nextAt && free.nextAt > t.now ? ` until ${free.nextAt}` : ''}`
                            : t.now < s.shift!.start ? `Starts ${s.shift!.start}`
                            : t.now >= s.shift!.end ? 'Finished for the day' : 'With a booking'}
                        </Text>
                      </View>
                      {items.length === 0 ? <Text style={[text.meta, styles.none]}>Nothing booked.</Text> : items.map((item) =>
                        item.kind === 'booking'
                          ? <BookingRow key={`b${item.booking.id}`} b={item.booking} now={t.now} busy={busy} act={act} redeem={redeem} />
                          : <WalkInRow key={`w${item.entry.id}`} e={item.entry} busy={busy} act={act} redeem={redeem} />)}
                    </View>
                  );
                })}
                {off.length ? <Text style={[text.meta, styles.off]}>Off today: {off.map((s) => s.name).join(', ')}</Text> : null}
              </View>

              <View style={[styles.queue, wide && styles.queueWide]}>
                <Section title={`Walk-ins · ${t.queue.waiting.length} waiting`}>
                  <Text style={[text.meta, { marginBottom: space.md }]}>
                    {t.queue.opensAt ? `Closed, ${opensLabel(t.queue.opensAt)}.`
                      : t.queue.freeStylists.length === 0 ? 'Nobody is free right now.'
                      : `Free now: ${t.queue.freeStylists.map((f) => f.name.split(' ')[0]).join(', ')}.`}
                  </Text>
                  {t.queue.waiting.length === 0 ? <Empty text="Nobody waiting." /> : (
                    <View style={styles.waiting}>
                      {t.queue.waiting.map((e) => (
                        <View key={e.id} style={styles.waitRow}>
                          <Text style={styles.position}>{e.position}</Text>
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Text style={text.strong}>{e.name}</Text>
                            <Text style={text.meta}>{e.serviceName} · {e.estimatedWaitMin === null ? 'won’t fit in before closing' : e.estimatedWaitMin === 0 ? 'next up' : `about ${waitLabel(e.estimatedWaitMin)}`}</Text>
                            {e.rewardsAvailable > 0 && e.serviceName === REWARD_SERVICE ? <Text style={styles.rewardNote}>Free trim ready once seated</Text> : null}
                            <View style={styles.actions}>
                              {t.queue.freeStylists.map((f) => (
                                <Button key={f.id} small label={`Seat with ${f.name.split(' ')[0]}`} busy={busy === `s${e.id}-${f.id}`}
                                  onPress={() => act(`s${e.id}-${f.id}`, `/api/staff/queue/${e.id}/start`, { stylistId: f.id })} />
                              ))}
                              <Button small kind="quiet" label="Remove" busy={busy === `x${e.id}`} onPress={() => act(`x${e.id}`, `/api/staff/queue/${e.id}/remove`)} />
                            </View>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </Section>
                {t.queue.open ? <AddWalkIn onAdd={(name, serviceId) => act('add', '/api/staff/queue', { name, serviceId })} busy={busy === 'add'} /> : null}
              </View>
            </View>
          );
        }}
      </Loaded>
    </Screen>
  );
}

type Item = { kind: 'booking'; time: string; booking: Booking } | { kind: 'walkin'; time: string; entry: QueueEntry };

type Redeem = (bookingId: number, name: string) => void;

// What the visit costs, with the free trim shown when a loyalty card paid for it.
const price = (cents: number, service: string) => (cents === 0 && service === REWARD_SERVICE ? 'free trim' : money(cents));

function BookingRow({ b, now, busy, act, redeem }: { b: Booking; now: string; busy: string | null; act: Act; redeem: Redeem }) {
  const started = b.time <= now;
  return (
    <View style={[styles.item, b.status === 'completed' && styles.itemDone]}>
      <Text style={styles.time}>{b.time}{'\n'}<Text style={styles.endTime}>{b.endTime}</Text></Text>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={text.strong}>{b.customerName}</Text>
        <Text style={text.meta}>{b.service.name} · {price(b.priceCents, b.service.name)}</Text>
        {b.shade ? (
          <View style={styles.shade}><Swatch hex={b.shade.hex} size={18} /><Text style={styles.request}>{b.shade.name} at {b.shade.strength}%</Text></View>
        ) : null}
        {b.style ? <Text style={styles.request}>Asked for: {b.style}</Text> : null}
        {b.rewardsAvailable && b.service.name === REWARD_SERVICE && b.priceCents > 0 ? (
          <Reward onUse={() => redeem(b.id, b.customerName!)} busy={busy === `r${b.id}`} />
        ) : null}
      </View>
      {b.status === 'completed' ? (
        <Text style={styles.doneText}>Done</Text>
      ) : started ? (
        <Button small kind="secondary" label="Done" busy={busy === `b${b.id}`} onPress={() => act(`b${b.id}`, `/api/staff/bookings/${b.id}/complete`)} />
      ) : null}
    </View>
  );
}

function WalkInRow({ e, busy, act, redeem }: { e: QueueEntry; busy: string | null; act: Act; redeem: Redeem }) {
  return (
    <View style={[styles.item, styles.itemWalkIn]}>
      <Text style={styles.time}>{e.startTime}{'\n'}<Text style={styles.endTime}>{e.endTime}</Text></Text>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={text.strong}>{e.name}</Text>
        <Text style={text.meta}>Walk-in · {e.serviceName}{e.priceCents !== null ? ` · ${price(e.priceCents, e.serviceName)}` : ''}</Text>
        {e.rewardsAvailable && e.bookingId && e.serviceName === REWARD_SERVICE && e.priceCents ? (
          <Reward onUse={() => redeem(e.bookingId!, e.name)} busy={busy === `r${e.bookingId}`} />
        ) : null}
      </View>
      <Button small label="Finish" busy={busy === `d${e.id}`} onPress={() => act(`d${e.id}`, `/api/staff/queue/${e.id}/done`)} />
    </View>
  );
}

function Reward({ onUse, busy }: { onUse: () => void; busy: boolean }) {
  return (
    <View style={styles.reward}>
      <Text style={styles.rewardText} numberOfLines={1}>Free trim ready</Text>
      <Button small kind="quiet" label="Use it" busy={busy} onPress={onUse} />
    </View>
  );
}

function AddWalkIn({ onAdd, busy }: { onAdd: (name: string, serviceId: number) => Promise<void>; busy: boolean }) {
  const services = useApi<Service[]>('/api/services');
  const [name, setName] = useState('');
  const [serviceId, setServiceId] = useState<number | null>(null);
  return (
    <Section title="Add a walk-in">
      <Field label="Name" value={name} onChangeText={setName} placeholder="First name is enough" />
      <Loaded state={services} label="Loading services">
        {(list) => (
          <OptionList label="Service" value={serviceId} onChange={setServiceId}
            options={list.filter((s) => s.durationMin <= 60).map((s) => ({ value: s.id, title: s.name, columns: [`${s.durationMin} min`] }))} />
        )}
      </Loaded>
      <View style={{ marginTop: space.lg }}>
        <Button label="Add to queue" busy={busy} disabled={!name.trim() || !serviceId}
          onPress={async () => { await onAdd(name, serviceId!); setName(''); setServiceId(null); }} />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: space.xxl },
  sheetWide: { flexDirection: 'row', alignItems: 'flex-start' },
  stylists: { gap: space.lg },
  stylistsWide: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  stylist: { borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  stylistWide: { flexGrow: 1, flexBasis: 230 },
  stylistHead: { padding: space.md, paddingHorizontal: space.lg, gap: 2, backgroundColor: colors.inset },
  stylistName: { fontFamily: fonts.display, fontWeight: '500', fontSize: 19, color: colors.ink },
  state: { fontSize: 13, fontWeight: '600', color: colors.inkSoft, marginTop: 2 },
  none: { padding: space.lg },
  off: { width: '100%' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md, paddingLeft: space.lg, borderTopWidth: 1, borderTopColor: colors.line },
  itemDone: { opacity: 0.6 },
  itemWalkIn: { borderLeftWidth: 4, borderLeftColor: colors.plum, paddingLeft: space.md },
  time: { fontFamily: fonts.display, fontWeight: '500', fontSize: 17, lineHeight: 22, color: colors.ink, width: 52, fontVariant: ['tabular-nums'] },
  endTime: { fontSize: 13, color: colors.muted },
  shade: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 },
  request: { fontSize: 14, fontWeight: '600', color: colors.plum },
  doneText: { color: colors.ok, fontWeight: '600', fontSize: 14, paddingTop: space.sm },
  reward: { flexDirection: 'row', alignItems: 'center', gap: 0, alignSelf: 'flex-start', paddingLeft: space.md, borderRadius: radius.sm, backgroundColor: colors.okTint, marginTop: space.xs },
  rewardNote: { fontSize: 13, fontWeight: '600', color: colors.ok },
  rewardText: { fontSize: 13, fontWeight: '600', color: colors.ok },
  queue: {},
  queueWide: { width: 360 },
  waiting: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  waitRow: { flexDirection: 'row', gap: space.md, padding: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  position: { fontFamily: fonts.display, fontWeight: '500', fontSize: 24, color: colors.plum, width: 24 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
});
