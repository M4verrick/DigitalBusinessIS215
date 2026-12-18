import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, money, serverNow, useApi } from '../api';
import { useAuth } from '../auth';
import { formatDay } from '../format';
import type { Tabs } from '../navigation';
import { colors, fonts, space } from '../theme';
import type { Booking, Loyalty } from '../types';
import { Button, Card, Empty, Loaded, Notice, Screen, Section, Swatch, confirm, text } from '../ui';

export default function MeScreen() {
  const { user, signOut } = useAuth();
  const isCustomer = user?.role === 'customer';
  return (
    <Screen kicker={isCustomer ? 'Your account' : 'Staff account'} title={user?.name ?? ''}>
      <Text style={[text.soft, { marginBottom: space.xl }]}>{user?.email}</Text>
      {isCustomer ? <CustomerSections /> : null}
      <View style={{ alignSelf: 'flex-start' }}>
        <Button kind="secondary" label="Sign out" onPress={signOut} />
      </View>
    </Screen>
  );
}

function CustomerSections() {
  const nav = useNavigation<NavigationProp<Tabs>>();
  const bookings = useApi<Booking[]>('/api/bookings');
  const loyalty = useApi<Loyalty>('/api/me/loyalty');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  useFocusEffect(useCallback(() => { bookings.reload(); loyalty.reload(); }, [bookings.reload, loyalty.reload]));

  async function cancel(b: Booking) {
    if (!(await confirm('Cancel this booking?', `${b.service.name}, ${formatDay(b.date)} at ${b.time} with ${b.stylist.name}.`, 'Cancel booking'))) return;
    setBusyId(b.id);
    setError(null);
    try {
      await api(`/api/bookings/${b.id}/cancel`, { method: 'POST' });
      await bookings.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const now = serverNow();
  return (
    <>
      <Section title="Loyalty card">
        <Loaded state={loyalty} label="Loading stamps">
          {(l) => (
            <Card style={{ gap: space.md }}>
              <View style={styles.stamps} aria-label={`${l.onCard} of ${l.cardSize} stamps`}>
                {Array.from({ length: l.cardSize }, (_, i) => (
                  <View key={i} style={[styles.stamp, i < l.onCard && styles.stampOn]}>
                    {i < l.onCard ? <Text style={styles.stampMark}>M</Text> : null}
                  </View>
                ))}
              </View>
              <Text style={text.body}>
                {l.onCard} of {l.cardSize} stamps. One stamp per finished visit; a full card earns a free express trim.
              </Text>
              {l.rewardsAvailable > 0 ? <Notice tone="ok" text={`${l.rewardsAvailable} free trim${l.rewardsAvailable > 1 ? 's' : ''} ready. The front desk can use it on your next visit.`} /> : null}
              {l.rewardsUsed > 0 ? <Text style={text.meta}>{l.rewardsUsed} free trim{l.rewardsUsed > 1 ? 's' : ''} used so far.</Text> : null}
            </Card>
          )}
        </Loaded>
      </Section>

      {error ? <Notice text={error} /> : null}
      <Loaded state={bookings} label="Loading bookings">
        {(list) => {
          const upcoming = list.filter((b) => b.status === 'booked' && new Date(b.startsAt) > now).reverse();
          const past = list.filter((b) => !upcoming.includes(b));
          return (
            <>
              <Section title="Upcoming">
                {upcoming.length === 0 ? (
                  <Empty text="No upcoming bookings.">
                    <Button small label="Book a visit" onPress={() => nav.navigate('Book')} />
                  </Empty>
                ) : (
                  <View style={{ gap: space.md }}>
                    {upcoming.map((b) => (
                      <Card key={b.id} style={{ gap: space.xs }}>
                        <Text style={styles.when}>{formatDay(b.date)} · {b.time}</Text>
                        <Text style={text.body}>{b.service.name} with {b.stylist.name}</Text>
                        {b.shade ? <View style={styles.shade}><Swatch hex={b.shade.hex} size={16} /><Text style={text.soft}>{b.shade.name} at {b.shade.strength}%</Text></View> : null}
                        {b.style ? <Text style={text.soft}>Style: {b.style}</Text> : null}
                        <Text style={text.meta}>{b.outlet.name} · {money(b.priceCents)} · #{b.id}</Text>
                        <View style={styles.actions}>
                          <Button small kind="secondary" label="Reschedule" onPress={() => nav.navigate('Book', { rescheduleId: b.id })} />
                          <Button small kind="danger" label="Cancel" busy={busyId === b.id} onPress={() => cancel(b)} />
                        </View>
                      </Card>
                    ))}
                  </View>
                )}
              </Section>
              <Section title="History">
                {past.length === 0 ? <Empty text="Your past and cancelled visits will show here." /> : past.map((b) => (
                  <View key={b.id} style={styles.pastRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={text.body}>{b.service.name}</Text>
                      <Text style={text.meta}>{formatDay(b.date)} · {b.outlet.name}</Text>
                    </View>
                    <Text style={[styles.status, b.status === 'cancelled' && { color: colors.muted }]}>{b.status === 'booked' ? 'past' : b.status}</Text>
                  </View>
                ))}
              </Section>
            </>
          );
        }}
      </Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  stamps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stamp: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: colors.plum, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  stampOn: { backgroundColor: colors.plum, borderStyle: 'solid' },
  stampMark: { fontFamily: fonts.display, fontWeight: '500', color: colors.surface, fontSize: 16 },
  when: { fontFamily: fonts.display, fontWeight: '500', fontSize: 21, color: colors.ink },
  shade: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  pastRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  status: { fontSize: 13, fontWeight: '600', color: colors.ok, textTransform: 'capitalize' },
});
