import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, space } from './theme';

// React Native Web adds hover to the pressed state.
export type PressState = PressableStateCallbackType & { hovered?: boolean };

// A scrolling page with a readable max width; `wide` pages use more of a desktop screen.
export function Screen(props: {
  title?: string;
  kicker?: string;
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  wide?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.pageContent, { paddingTop: insets.top + space.xl }]}
      refreshControl={props.onRefresh ? <RefreshControl refreshing={!!props.refreshing} onRefresh={props.onRefresh} /> : undefined}
    >
      <View style={[styles.column, props.wide && { maxWidth: 1180 }]}>
        {props.kicker ? <Text style={styles.kicker}>{props.kicker}</Text> : null}
        {props.title ? (
          <Text style={styles.title} role="heading" aria-level={1}>
            {props.title}
          </Text>
        ) : null}
        {props.children}
      </View>
    </ScrollView>
  );
}

export function Section({ title, action, children, style }: { title: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.section, style]}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} role="heading" aria-level={2}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'light';
  busy?: boolean;
  disabled?: boolean;
  small?: boolean;
};

export function Button({ label, onPress, kind = 'primary', busy, disabled, small }: ButtonProps) {
  const off = disabled || busy;
  const fg = kind === 'primary' ? colors.surface : kind === 'danger' ? colors.danger : kind === 'light' ? colors.ink : colors.ink;
  return (
    <Pressable
      role="button"
      aria-disabled={off}
      disabled={off}
      onPress={onPress}
      style={({ pressed, hovered }: PressState) => [
        styles.button,
        small && styles.buttonSmall,
        styles[kind],
        (pressed || hovered) && !off && styles.buttonPressed,
        off && styles.buttonOff,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : null}
      <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

// Equal-width joined options for a short "pick one" question.
export function Segmented<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string; sub?: string }[];
  value: T | null | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <View role="radiogroup" aria-label={label} style={styles.segmented}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            role="radio"
            aria-checked={on}
            onPress={() => onChange(o.value)}
            style={({ hovered }: PressState) => [
              styles.segment,
              i > 0 && styles.segmentDivider,
              hovered && !on && styles.segmentHover,
              on && styles.segmentOn,
            ]}
          >
            <Text style={[styles.segmentText, on && styles.onInk]} numberOfLines={1}>{o.label}</Text>
            {o.sub ? <Text style={[styles.segmentSub, on && styles.onInkSoft]} numberOfLines={1}>{o.sub}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// A list of choices with aligned columns on the right (duration, price), like a salon price board.
export function OptionList<T extends number | string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; title: string; sub?: string; columns: string[]; swatch?: string }[];
  value: T | null | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <View role="radiogroup" aria-label={label} style={styles.optionList}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            role="radio"
            aria-checked={on}
            onPress={() => onChange(o.value)}
            style={({ hovered }: PressState) => [styles.option, i > 0 && styles.optionDivider, hovered && !on && styles.optionHover, on && styles.optionOn]}
          >
            <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.optionTitle}>{o.title}</Text>
              {o.sub ? <Text style={text.meta}>{o.sub}</Text> : null}
            </View>
            {o.columns.map((c, n) => (
              <Text key={n} style={[styles.optionColumn, n === o.columns.length - 1 && styles.optionLast]}>{c}</Text>
            ))}
          </Pressable>
        );
      })}
    </View>
  );
}

// A grid of start times.
// `disabled` while the times are being refreshed, so a stale slot cannot be picked.
export function TimeGrid({ label, times, value, onChange, disabled }: { label: string; times: string[]; value: string | null; onChange: (t: string) => void; disabled?: boolean }) {
  return (
    <View role="radiogroup" aria-label={label} style={styles.timeGrid}>
      {times.map((t) => {
        const on = t === value;
        return (
          <Pressable
            key={t}
            role="radio"
            aria-checked={on}
            aria-label={t}
            aria-disabled={disabled}
            disabled={disabled}
            onPress={() => onChange(t)}
            style={({ hovered }: PressState) => [styles.time, hovered && !on && styles.timeHover, on && styles.timeOn]}
          >
            <Text style={[styles.timeText, on && styles.onInk]}>{t}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput aria-label={label} placeholderTextColor={colors.muted} style={styles.input} {...input} />
    </View>
  );
}

export function Notice({ text, tone = 'error' }: { text: string; tone?: 'error' | 'ok' | 'info' }) {
  const bg = tone === 'error' ? colors.dangerTint : tone === 'ok' ? colors.okTint : colors.inset;
  const fg = tone === 'error' ? colors.danger : tone === 'ok' ? colors.ok : colors.inkSoft;
  return (
    <View role={tone === 'error' ? 'alert' : 'status'} style={[styles.notice, { backgroundColor: bg }]}>
      <Text style={[styles.noticeText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={styles.centerBox} role="status" aria-label={label}>
      <ActivityIndicator color={colors.plum} />
      <Text style={text.meta}>{label}…</Text>
    </View>
  );
}

export function Empty({ text: message, children }: { text: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{message}</Text>
      {children}
    </View>
  );
}

// Shows loading, error (with retry) or the content, so every screen handles all three.
export function Loaded<T>({ state, children, label }: {
  state: { data: T | null; error: string | null; loading: boolean; reload: () => void };
  children: (data: T) => ReactNode;
  label?: string;
}) {
  if (state.error && !state.data) {
    return (
      <View style={{ gap: space.md }}>
        <Notice text={state.error} />
        <Button kind="secondary" label="Try again" onPress={state.reload} />
      </View>
    );
  }
  if (!state.data) return <Loading label={label} />;
  return <>{children(state.data)}</>;
}

// A round colour sample, used wherever a hair shade appears.
export function Swatch({ hex, size = 16 }: { hex: string; size?: number }) {
  return <View aria-hidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: hex, borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)', boxShadow: `0 0 0 1px ${colors.line}` }} />;
}

// Alert.alert has no buttons on web, so use the browser's own confirm there.
export function confirm(title: string, message: string, yes: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Keep it', style: 'cancel', onPress: () => resolve(false) },
      { text: yes, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export const text = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  soft: { fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  meta: { fontSize: 13, lineHeight: 18, color: colors.muted },
  strong: { fontSize: 15, fontWeight: '600', color: colors.ink },
  display: { fontFamily: fonts.display, fontWeight: '500', fontSize: 22, color: colors.ink, letterSpacing: -0.2 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  num: { fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.porcelain },
  pageContent: { paddingHorizontal: space.xl - 4, paddingBottom: space.xxl * 2 },
  column: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  kicker: { fontSize: 14, fontWeight: '600', color: colors.plum, marginBottom: space.xs },
  title: { fontFamily: fonts.display, fontWeight: '500', fontSize: 34, lineHeight: 40, color: colors.ink, letterSpacing: -0.6, marginBottom: space.xl },
  section: { marginBottom: space.xxl },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md, marginBottom: space.md },
  sectionTitle: { fontFamily: fonts.display, fontWeight: '500', fontSize: 19, color: colors.ink, letterSpacing: -0.2 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.lg, borderWidth: 1, borderColor: colors.line },
  button: {
    minHeight: 46, borderRadius: radius.sm, paddingHorizontal: space.xl - 4, flexDirection: 'row', gap: space.sm,
    alignItems: 'center', justifyContent: 'center',
  },
  buttonSmall: { minHeight: 40, paddingHorizontal: space.md + 2 },
  primary: { backgroundColor: colors.plum },
  secondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.ink },
  quiet: { backgroundColor: 'transparent' },
  danger: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.danger },
  light: { backgroundColor: colors.surface },
  buttonPressed: { opacity: 0.85 },
  buttonOff: { opacity: 0.45 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  buttonTextSmall: { fontSize: 14 },
  onInk: { color: colors.surface },
  onInkSoft: { color: colors.silver },
  segmented: { flexDirection: 'row', borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  segment: { flex: 1, minHeight: 48, paddingVertical: space.sm, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center' },
  segmentDivider: { borderLeftWidth: 1, borderLeftColor: colors.line },
  segmentHover: { backgroundColor: colors.inset },
  segmentOn: { backgroundColor: colors.ink },
  segmentText: { fontSize: 14, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  segmentSub: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 1 },
  optionList: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.sm + 2, paddingHorizontal: space.lg },
  optionDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  optionHover: { backgroundColor: colors.porcelain },
  optionOn: { backgroundColor: colors.plumTint },
  optionTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  optionColumn: { width: 64, textAlign: 'right', fontSize: 14, color: colors.inkSoft, fontVariant: ['tabular-nums'] },
  optionLast: { width: 88, fontFamily: fonts.display, fontWeight: '500', fontSize: 16, color: colors.ink },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.plum },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.plum },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  time: { width: 62, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  timeHover: { borderColor: colors.plum },
  timeOn: { backgroundColor: colors.plum, borderColor: colors.plum },
  timeText: { fontSize: 15, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] },
  field: { marginBottom: space.lg },
  label: { fontSize: 14, fontWeight: '600', color: colors.inkSoft, marginBottom: space.sm - 2 },
  input: {
    minHeight: 48, borderRadius: radius.sm, backgroundColor: colors.inset, paddingHorizontal: space.md,
    fontSize: 16, color: colors.ink, borderWidth: 1, borderColor: 'transparent',
  },
  notice: { borderRadius: radius.sm, padding: space.md, marginBottom: space.md },
  noticeText: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  centerBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxl, gap: space.sm },
  empty: { paddingVertical: space.xl, paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', gap: space.md },
  emptyText: { fontSize: 14, lineHeight: 20, color: colors.inkSoft },
});

// The brand's signature: an arched salon mirror with a thin silver frame inside the glass.
export function Arch({ children, style, tone = 'ink' }: { children?: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'ink' | 'plain' }) {
  const ink = tone === 'ink';
  return (
    <View
      style={[
        { backgroundColor: ink ? colors.ink : colors.surface, borderTopLeftRadius: radius.arch, borderTopRightRadius: radius.arch, borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, overflow: 'hidden' },
        !ink && { borderWidth: 1, borderColor: colors.line },
        style,
      ]}
    >
      <View
        aria-hidden
        pointerEvents="none"
        style={{ position: 'absolute', top: 10, left: 10, right: 10, bottom: 10, borderTopLeftRadius: radius.arch, borderTopRightRadius: radius.arch, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, borderWidth: 1, borderColor: ink ? 'rgba(174, 180, 194, 0.45)' : colors.line }}
      />
      {children}
    </View>
  );
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <View aria-hidden style={{ width: size * 0.78, height: size, borderTopLeftRadius: size, borderTopRightRadius: size, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: size * 0.2 }}>
      <View style={{ width: size * 0.3, height: size * 0.065, backgroundColor: colors.plum, borderRadius: 2 }} />
    </View>
  );
}
