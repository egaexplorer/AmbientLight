import {useEffect, useRef, useState, type ComponentRef, type ReactNode} from 'react';
import {AccessibilityInfo, findNodeHandle, Image, NativeModules, Platform, Pressable, StyleSheet, Text as NativeText, TextInput, useWindowDimensions, View,
  type AccessibilityState, type StyleProp, type TextInputProps, type TextProps, type ViewStyle} from 'react-native';

const art = {
  back: require('./art/back.png'),
  bolt: require('./art/bolt.png'),
  bulb: require('./art/bulb.png'),
  check: require('./art/check.png'),
  clear: require('./art/clear.png'),
  compass: require('./art/compass.png'),
  eye: require('./art/eye.png'),
  film: require('./art/film.png'),
  flag: require('./art/flag.png'),
  game: require('./art/game.png'),
  heart: require('./art/heart.png'),
  layers: require('./art/layers.png'),
  leaf: require('./art/leaf.png'),
  moon: require('./art/moon.png'),
  planet: require('./art/planet.png'),
  play: require('./art/play.png'),
  right: require('./art/right.png'),
  smile: require('./art/smile.png'),
  spark: require('./art/spark.png'),
  speed: require('./art/speed.png'),
  star: require('./art/star.png'),
  stop: require('./art/stop.png'),
  sun: require('./art/sun.png'),
  target: require('./art/target.png'),
};
export type SymbolName = keyof typeof art;
export const room = require('./art/room.jpg');
export const colors = {
  bg: '#151719', surface: '#27292c', selected: '#263238', text: '#f4f3ee',
  muted: '#bec0c0', cream: '#e8e5dc', ink: '#202020', sand: '#ddd5c7', warn: '#f2c48d',
};
export function useControlScale() {
  const {width, height, fontScale} = useWindowDimensions();
  return width > height && width / Math.max(fontScale, 1) >= 720 ? Math.min(1.65, Math.max(1, width / 920)) : 1;
}

export function ControlInput({style, ...props}: TextInputProps) {
  const [focused, setFocused] = useState(false);
  const scale = useControlScale();
  return <TextInput {...props} placeholderTextColor={colors.muted}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={[ui.input, style, Platform.isTV && {fontSize: 16 * scale}, focused && ui.focus]}/>;
}
export function Text(props: TextProps) {
  const scale = useControlScale();
  const size = StyleSheet.flatten(props.style)?.fontSize ?? 14;
  return <NativeText {...props} style={[props.style, {fontSize: size * scale}]}/>;
}
export function Icon({name, tint = colors.text, size = 22}: {name: SymbolName; tint?: string; size?: number}) {
  const scaled = size * useControlScale();
  return <Image accessible={false} source={art[name]} style={{width: scaled, height: scaled, tintColor: tint}} />;
}

type TapProps = {
  label: string; onPress(): void; children: ReactNode; style?: StyleProp<ViewStyle>;
  disabled?: boolean; selected?: boolean; restoreFocus?: boolean; light?: boolean;
};
export function Tap({label, onPress, children, style, disabled, selected, restoreFocus, light}: TapProps) {
  const [focused, setFocused] = useState(false);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const restored = useRef(false);
  useEffect(() => {
    if (!restoreFocus) {
      restored.current = false;
      return;
    }
    if (disabled || restored.current) return;
    const frame = requestAnimationFrame(() => {
      restored.current = true;
      const tag = findNodeHandle(ref.current);
      if (tag && Platform.isTV) {
        NativeModules.TvControls.focus(tag);
      } else {
        ref.current?.focus();
        if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [restoreFocus, disabled]);
  const state: AccessibilityState = {disabled: !!disabled};
  if (selected !== undefined) state.selected = selected;
  const tv = Platform.isTV;
  return <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={label} accessibilityState={state}
    disabled={disabled} focusable={!disabled || (tv && focused)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onPress={onPress} style={({pressed}) => [ui.tap, style, tv && ui.tvTap,
      (pressed || disabled) && {opacity: disabled && !(tv && focused) ? 0.5 : pressed ? 0.8 : 1},
      focused && (tv && light ? ui.focusLight : ui.focus)]}>
    {children}
  </Pressable>;
}

export function Action({title, label = title, icon, onPress, disabled, primary = false, restoreFocus}: {
  title: string; label?: string; icon?: SymbolName; onPress(): void; disabled?: boolean; primary?: boolean; restoreFocus?: boolean;
}) {
  const tint = primary ? colors.ink : colors.text;
  const scale = useControlScale();
  return <Tap label={label} onPress={onPress} disabled={disabled} restoreFocus={restoreFocus} light={primary}
    style={[ui.action, {minHeight: 50 * scale}, primary && {backgroundColor: colors.cream}]}>
    {icon && <Icon name={icon} tint={tint}/>}<Text style={[ui.label, {color: tint}]}>{title}</Text>
  </Tap>;
}

export function Stepper({title, icon, value, valueText, min, max = 100, step, onChange, onDrag, detail, announceDetail, quiet = false, disabled = false}: {
  title: string; icon: SymbolName; value: number; min: number; max?: number; step: number; onChange(n: number): void;
  valueText?: string; onDrag?(n: number): void;
  detail: string | ((value: number) => string); announceDetail?: boolean;
  quiet?: boolean; disabled?: boolean;
}) {
  const ink = quiet ? colors.text : colors.ink;
  const scale = useControlScale();
  const [draft, setDraft] = useState<number | null>(null);
  const lastDrag = useRef<number | null>(null);
  const trackWidth = useRef(1);
  const position = (x: number) => Math.round(min + (max - min) * Math.max(0, Math.min(1, x / trackWidth.current)));
  const shown = draft ?? value;
  const progress = (shown - min) / (max - min) * 100;
  const change = (delta: number) => onChange(Math.max(min, Math.min(max, value + delta)));
  function drag(x: number) {
    if (disabled) return;
    const next = position(x);
    if (lastDrag.current === next) return;
    lastDrag.current = next;
    setDraft(next);
    onDrag?.(next);
  }
  return <View style={[ui.card, {backgroundColor: quiet ? colors.surface : colors.sand, gap: 9 * scale, padding: 16 * scale}]}>
    <View style={ui.row}><Icon name={icon} tint={ink}/>
      <Text style={[ui.label, {color: ink}]}>{title}</Text></View>
    <View style={[ui.row, {justifyContent: 'space-between'}]}>
      <Tap label={`Lower ${title.toLowerCase()}`} onPress={() => change(-step)} disabled={disabled || value <= min} style={ui.round} light={!quiet}>
        <Text style={[ui.symbol, {color: ink}]}>−</Text></Tap>
      <Text accessible accessibilityRole="adjustable" accessibilityLabel={title}
        accessibilityValue={{min, max, now: value, text: valueText === '—' ? 'Unavailable' : valueText ?? value + '%'}} accessibilityState={{disabled}}
        accessibilityActions={[{name: 'increment'}, {name: 'decrement'}]}
        onAccessibilityAction={e => {if (!disabled) change(e.nativeEvent.actionName === 'increment' ? step : -step);}}
        style={[ui.value, {color: ink}]}>{draft === null && valueText ? valueText : shown + '%'}</Text>
      <Tap label={`Raise ${title.toLowerCase()}`} onPress={() => change(step)} disabled={disabled || value >= max} style={ui.round} light={!quiet}>
        <Text style={[ui.symbol, {color: ink}]}>+</Text></Tap>
    </View>
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      onLayout={e => {trackWidth.current = Math.max(1, e.nativeEvent.layout.width);}}
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={e => drag(e.nativeEvent.locationX)}
      onResponderMove={e => drag(e.nativeEvent.locationX)}
      onResponderRelease={e => {
        const next = position(e.nativeEvent.locationX);
        const previous = lastDrag.current;
        lastDrag.current = null;
        setDraft(null);
        if (!disabled && next !== (onDrag ? previous : value)) onChange(next);
      }}
      onResponderTerminate={() => {lastDrag.current = null; setDraft(null);}}
      style={{height: Platform.isTV ? 18 : 48, justifyContent: 'center', marginHorizontal: 8}}>
      <View pointerEvents="none" style={{height: 4, borderRadius: 2, backgroundColor: '#888780'}}>
        <View style={{height: 4, width: `${progress}%`, backgroundColor: ink}}/>
        <View style={{width: 18, height: 18, borderRadius: 9, backgroundColor: ink, position: 'absolute',
          top: -7, left: `${progress}%`, marginLeft: -9}}/>
      </View></View>
    {(detail !== '' || announceDetail) && <Text accessibilityLiveRegion={announceDetail ? 'polite' : undefined}
      style={[ui.note, {color: ink, textAlign: 'center'}]}>{typeof detail === 'function' ? detail(shown) : detail}</Text>}
  </View>;
}

export const ui = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.bg}, body: {flexGrow: 1, paddingHorizontal: 16, paddingVertical: 12, gap: 12},
  header: {flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16},
  row: {flexDirection: 'row', alignItems: 'center', gap: 9}, stack: {gap: 10},
  card: {backgroundColor: colors.surface, padding: 16, borderRadius: 20, gap: 9},
  tap: {minHeight: 48, borderWidth: 2, borderColor: 'transparent', borderRadius: 16},
  tvTap: {borderWidth: 3}, focus: {borderColor: '#88cce5'}, focusLight: {borderColor: '#1a5070'},
  input: {color: colors.text, backgroundColor: colors.surface, minHeight: 50, borderRadius: 16,
    paddingHorizontal: 16, fontSize: 16, borderWidth: 2, borderColor: 'transparent'},
  action: {backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 10,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 32},
  title: {fontSize: 32, fontWeight: '700', letterSpacing: -1, color: colors.text},
  label: {fontSize: 16, fontWeight: '600', color: colors.text, flexShrink: 1},
  note: {fontSize: 14, color: colors.muted, flexShrink: 1}, text: {fontSize: 16, color: colors.text},
  round: {width: 50, minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 28, backgroundColor: '#85837a40'},
  symbol: {fontSize: 25}, value: {fontSize: 38, fontWeight: '500', flexShrink: 1, fontVariant: ['tabular-nums']},
  footer: {paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12, gap: 6},
});
