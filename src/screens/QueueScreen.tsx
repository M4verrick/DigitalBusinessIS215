import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { api, useApi } from '../api';
import { opensLabel, waitLabel, walkInLabel } from '../format';
import type { Tabs } from '../navigation';
import { colors, fonts, radius, space } from '../theme';
import type { MyQueue, Outlet, OutletQueue, Service } from '../types';
import { Arch, Button, Loaded, Notice, OptionList, Screen, Section, confirm, text, type PressState } from '../ui';

const REFRESH_MS = 30_000;

export default function QueueScreen() {
  const { params } = useRoute<RouteProp<Tabs, 'Queue'>>();
  const mine = useApi<MyQueue>('/api/queue/me');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [explain, setExplain] = useState(false);
  const wide = useWindowDimensions().width >= 1100;

  // Keep the estimate fresh while this tab is on screen.
  useFocusEffect(useCallback(() => {
    mine.reload();
    const timer = setInterval(mine.reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [mine.reload]));

  async function leave() {
    if (!(await confirm('Leave the queue?', 'You will lose your place in line.', 'Leave'))) return;
    setBusy(true);
    try {
      await api('/api/queue/me/leave', { method: 'POST' });
      await mine.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen wide={wide} kicker="Walk-in" title="Join the line from here" onRefresh={mine.reload}>
      {error ? <Notice text={error} /> : null}
      <Loaded state={mine} label="Checking your place">
        {({ entry }) => entry ? (
          <Arch style={[styles.ticket, wide && { width: 420 }]}>
            <Text style={styles.dim}>{entry.outlet.name}</Text>
            {entry.status === 'serving' ? (
              <>
                <Text style={styles.number}>Now</Text>
                <Text style={styles.line}>You are in the chair{entry.stylistName ? ` with ${entry.stylistName}` : ''}.</Text>
              </>
            ) : (
              <>
                <Text style={[styles.dim, { marginTop: space.lg }]}>Your place</Text>
                <Text style={styles.number} aria-label={`Number ${entry.position} in line`}>{entry.position}</Text>
                <Text style={styles.line}>
                  {entry.estimatedWaitMin === null ? 'The stylists may finish for the day before your turn. Please ask at the desk.' : `Estimated wait ${waitLabel(entry.estimatedWaitMin)}`}
                </Text>
                <Text style={[styles.line, styles.dim]}>{entry.serviceName}</Text>
                <View style={{ marginTop: space.xl }}>
                  <Button kind="light" label="Leave the queue" busy={busy} onPress={leave} />
                </View>
              </>
            )}
          </Arch>
        ) : (
          <JoinForm wide={wide} initialOutlet={params?.outletId} onJoined={mine.reload} />
        )}
      </Loaded>
      <Pressable role="button" aria-expanded={explain} onPress={() => setExplain(!explain)}
        style={styles.explainToggle}>
        <Text style={styles.explainText}>{explain ? 'Hide' : 'How is the wait worked out?'}</Text>
      </Pressable>
      {explain ? (
        <Text style={text.meta}>
          Each stylist who is free for walk-ins takes the next person in line, and people already in the chair keep their stylist until their service ends. A stylist with a booked appointment is not counted until it finishes. Updates every 30 seconds.
        </Text>
      ) : null}
    </Screen>
  );
}

function JoinForm({ wide, initialOutlet, onJoined }: { wide: boolean; initialOutlet?: number; onJoined: () => void }) {
  const outlets = useApi<Outlet[]>('/api/outlets');
  const services = useApi<Service[]>('/api/services');
  const [outletId, setOutletId] = useState<number | null>(initialOutlet ?? null);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queue = useApi<OutletQueue>(outletId ? `/api/outlets/${outletId}/queue` : null);
  useEffect(() => { if (initialOutlet) setOutletId(initialOutlet); }, [initialOutlet]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/queue', { method: 'POST', body: { outletId, serviceId } });
      onJoined();
    } catch (err) {
      setError((err as Error).message);
      queue.reload();
    } finally {
      setBusy(false);
    }
  }

  const closed = queue.data?.estimatedWaitMin === null;
  return (
    <View style={wide && styles.columns}>
      <Section title="Where are you going?" style={wide && { flex: 1 }}>
        <Loaded state={outlets} label="Loading outlets">
          {(list) => (
            <View role="radiogroup" aria-label="Outlet" style={styles.board}>
              {list.map((o, i) => <OutletLine key={o.id} outlet={o} first={i === 0} selected={o.id === outletId} onPress={() => setOutletId(o.id)} />)}
            </View>
          )}
        </Loaded>
      </Section>
      <View style={wide && { flex: 1 }}>
        <Section title="What for?">
          <Loaded state={services} label="Loading services">
            {(list) => (
              <OptionList label="Service" value={serviceId} onChange={setServiceId}
                options={list.filter((s) => s.durationMin <= 60).map((s) => ({ value: s.id, title: s.name, columns: [`${s.durationMin} min`] }))} />
            )}
          </Loaded>
          <Text style={[text.meta, { marginTop: space.sm }]}>Colour and perm take longer, so they need a booking.</Text>
        </Section>
        {error ? <Notice text={error} /> : null}
        {queue.data && closed ? (
          <Notice tone="info" text={queue.data.opensAt ? `This outlet is closed and ${opensLabel(queue.data.opensAt)}. Pick another or book ahead.` : 'Every stylist here is with a booking right now. Try another outlet or book ahead.'} />
        ) : null}
        <Button label="Join the queue" disabled={!outletId || !serviceId || closed} busy={busy} onPress={join} />
      </View>
    </View>
  );
}

function OutletLine({ outlet, selected, first, onPress }: { outlet: Outlet; selected: boolean; first: boolean; onPress: () => void }) {
  const queue = useApi<OutletQueue>(`/api/outlets/${outlet.id}/queue`);
  const q = queue.data;
  return (
    <Pressable role="radio" aria-checked={selected} aria-label={outlet.name} onPress={onPress}
      style={({ hovered }: PressState) => [styles.outlet, !first && styles.divider, hovered && !selected && { backgroundColor: colors.porcelain }, selected && styles.outletOn]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.outletName}>{outlet.name.replace('Mirrorline ', '')}</Text>
        <Text style={text.meta}>
          {!q ? outlet.area : q.opensAt ? opensLabel(q.opensAt).replace(/^o/, 'O') : `${q.waiting} waiting · ${q.stylistsAvailable} free now`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.wait, q?.estimatedWaitMin === null && { color: colors.muted }]}>{q ? walkInLabel(q) : '…'}</Text>
        {q?.estimatedWaitMin ? <Text style={text.meta}>estimated wait</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' },
  ticket: { padding: space.xl, paddingTop: space.xxl * 2, alignItems: 'center' },
  dim: { fontSize: 14, fontWeight: '600', color: colors.silver, textAlign: 'center' },
  number: { fontFamily: fonts.display, fontWeight: '500', fontSize: 104, lineHeight: 112, color: colors.surface, fontVariant: ['tabular-nums'] },
  line: { fontSize: 16, color: colors.surface, textAlign: 'center', marginTop: space.xs },
  board: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  outlet: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, paddingVertical: space.md, borderLeftWidth: 4, borderLeftColor: 'transparent' },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  outletOn: { backgroundColor: colors.plumTint, borderLeftColor: colors.plum },
  outletName: { fontFamily: fonts.display, fontWeight: '500', fontSize: 19, color: colors.ink },
  wait: { fontFamily: fonts.display, fontWeight: '500', fontSize: 22, color: colors.ink, fontVariant: ['tabular-nums'] },
  explainToggle: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: space.xl },
  explainText: { fontSize: 14, fontWeight: '600', color: colors.plum, textDecorationLine: 'underline' },
});
