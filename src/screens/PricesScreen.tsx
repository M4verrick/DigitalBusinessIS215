import { StyleSheet, Text, View } from 'react-native';
import { money, useApi } from '../api';
import { colors, space } from '../theme';
import type { Service } from '../types';
import { Empty, Loaded, Screen, Section, text } from '../ui';

export default function PricesScreen() {
  const services = useApi<Service[]>('/api/services');
  return (
    <Screen onRefresh={services.reload}>
      <Text style={[text.soft, { marginBottom: space.xl }]}>Same prices at every outlet. A senior stylist costs a little more.</Text>
      <Loaded state={services} label="Loading prices">
        {(list) => {
          if (list.length === 0) return <Empty text="The price list is empty." />;
          const categories = [...new Set(list.map((s) => s.category))];
          return categories.map((category) => (
            <Section key={category} title={category}>
              <View style={styles.head}>
                <Text style={[text.label, { flex: 1 }]}>Service</Text>
                <Text style={[text.label, styles.num]}>Stylist</Text>
                <Text style={[text.label, styles.num]}>Senior</Text>
              </View>
              {list.filter((s) => s.category === category).map((s) => (
                <View key={s.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={text.body}>{s.name}</Text>
                    <Text style={text.meta}>{s.durationMin} min</Text>
                  </View>
                  <Text style={[text.strong, styles.num]}>{money(s.priceCents)}</Text>
                  <Text style={[text.strong, styles.num]}>{money(s.seniorPriceCents)}</Text>
                </View>
              ))}
            </Section>
          ));
        }}
      </Loaded>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  num: { width: 76, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
