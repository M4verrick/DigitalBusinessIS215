import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { useLayoutEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApi } from '../api';
import { WEEKDAYS, opensLabel, walkInLabel } from '../format';
import type { HomeStack, Tabs } from '../navigation';
import { colors, fonts, space } from '../theme';
import type { OutletDetail, OutletQueue } from '../types';
import { Button, Card, Loaded, Screen, Section, text } from '../ui';

export default function OutletScreen() {
  const { params } = useRoute<RouteProp<HomeStack, 'Outlet'>>();
  const nav = useNavigation<NavigationProp<HomeStack & Tabs>>();
  const outlet = useApi<OutletDetail>(`/api/outlets/${params.outletId}`);
  const queue = useApi<OutletQueue>(`/api/outlets/${params.outletId}/queue`);

  useLayoutEffect(() => {
    if (outlet.data) nav.setOptions({ title: outlet.data.name });
  }, [nav, outlet.data]);

  return (
    <Screen onRefresh={() => { outlet.reload(); queue.reload(); }}>
      <Loaded state={outlet} label="Loading outlet">
        {(o) => (
          <>
            <Text style={text.label}>{o.area}</Text>
            <Text style={styles.name} role="heading" aria-level={1}>{o.name}</Text>
            <Text style={[text.soft, { marginBottom: space.xl }]}>{o.address}</Text>

            <View style={styles.actions}>
              <Card style={styles.action}>
                <Text style={text.label}>Book ahead</Text>
                <Text style={text.soft}>Pick a stylist and a free time.</Text>
                <Button label="Book here" onPress={() => nav.navigate('Book', { outletId: o.id })} />
              </Card>
              <Card style={styles.action}>
                <Text style={text.label}>Walk in now</Text>
                <Text style={styles.wait}>{queue.data ? walkInLabel(queue.data) : '…'}</Text>
                <Text style={text.meta}>
                  {queue.data?.opensAt ? `The walk-in queue ${opensLabel(queue.data.opensAt)}` : queue.data ? `${queue.data.waiting} waiting · ${queue.data.stylistsAvailable} ${queue.data.stylistsAvailable === 1 ? 'stylist' : 'stylists'} free for walk-ins` : queue.error ?? 'Checking the queue'}
                </Text>
                <Button kind="secondary" label="Join the queue" disabled={queue.data?.estimatedWaitMin === null} onPress={() => nav.navigate('Queue', { outletId: o.id })} />
              </Card>
            </View>

            <Section title="Stylists">
              {o.stylists.map((s) => (
                <View key={s.id} style={styles.row}>
                  <Text style={text.body}>{s.name}</Text>
                  <Text style={text.meta}>{s.level === 'senior' ? 'Senior stylist' : 'Stylist'}</Text>
                </View>
              ))}
            </Section>

            <Section title="Opening hours">
              {WEEKDAYS.map((day, i) => {
                const h = o.hours.find((x) => x.weekday === i);
                return (
                  <View key={day} style={styles.row}>
                    <Text style={text.body}>{day}</Text>
                    <Text style={h ? text.body : text.meta}>{h ? `${h.open} – ${h.close}` : 'Closed'}</Text>
                  </View>
                );
              })}
            </Section>
          </>
        )}
      </Loaded>
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: fonts.display, fontWeight: '500', fontSize: 30, color: colors.ink, letterSpacing: -0.5, marginVertical: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.xxl },
  action: { flexGrow: 1, flexBasis: 260, gap: space.sm },
  wait: { fontFamily: fonts.display, fontWeight: '500', fontSize: 28, color: colors.ink },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
});
