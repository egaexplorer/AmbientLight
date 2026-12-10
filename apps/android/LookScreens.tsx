import type {ReactNode} from 'react';
import {Image, ImageBackground, Platform, StyleSheet, useWindowDimensions, View, type ImageSourcePropType} from 'react-native';
import {DESIGN_BRIGHTNESS, hsvToRgb, type Rgb} from '@ambientlight/core';
import {colors, Icon, room, Tap, Text, ui, type SymbolName} from './controlsUI';
import {roomOverlays, sampleColor} from './lookPreview';
import {defaults, optionsFor, type Group, type LookId, type Settings} from './settings';

type Tile = {name: string; icon: SymbolName; accent: string; caption: string; photo: ImageSourcePropType};
const tile = (name: string, icon: SymbolName, accent: string, caption: string, photo: ImageSourcePropType): Tile =>
  ({name, icon, accent, caption, photo});
const catalog = {
  'film:scifi': tile('Sci-fi', 'planet', '#72dfe5', 'Vivid cyan', require('./art/look-rooms/film-scifi.jpg')),
  'film:horror': tile('Horror', 'moon', '#c3a7e6', 'Pale and dim', require('./art/look-rooms/film-horror.jpg')),
  'film:action': tile('Action', 'bolt', '#ffae7c', 'Red-orange accents', require('./art/look-rooms/film-action.jpg')),
  'film:romance': tile('Romance', 'heart', '#f1a4bc', 'Soft pink accents', require('./art/look-rooms/film-romance.jpg')),
  'film:thriller': tile('Thriller', 'eye', '#aab6f7', 'Deep and dim', require('./art/look-rooms/film-thriller.jpg')),
  'film:animation': tile('Animation', 'star', '#e4cb7c', 'Vivid colors', require('./art/look-rooms/film-animation.jpg')),
  'film:comedy': tile('Comedy', 'smile', '#a9d992', 'Warm and bright', require('./art/look-rooms/film-comedy.jpg')),
  'film:drama': tile('Drama', 'film', '#cac0ae', 'Soft and natural', require('./art/look-rooms/film-drama.jpg')),
  'game:racing': tile('Racing & sports', 'flag', '#76d9df', 'Fast · Cyan accents', require('./art/look-rooms/game-racing.jpg')),
  'game:cozy': tile('Cozy', 'leaf', '#b1de98', 'Calm · Warm whites', require('./art/look-rooms/game-cozy.jpg')),
  'game:shooter': tile('Shooter & fighting', 'target', '#ffa67f', 'Fast · Red-orange', require('./art/look-rooms/game-shooter.jpg')),
  'game:horror': tile('Horror', 'moon', '#c3a7e6', 'Pale and dim', require('./art/look-rooms/game-horror.jpg')),
  'game:platformer': tile('Platformer', 'layers', '#e2c67c', 'Vivid colors', require('./art/look-rooms/game-platformer.jpg')),
  'game:strategy': tile('Strategy & sim', 'compass', '#a7b7f2', 'Calm · Natural colors', require('./art/look-rooms/game-strategy.jpg')),
  'game:adventure': tile('Adventure & RPG', 'spark', '#efab96', 'Strong colors', require('./art/look-rooms/game-adventure.jpg')),
  none: tile('No look', 'clear', '#d3d0c4', 'Screen colors', room),
} satisfies Record<LookId, Tile>;
export const lookName = (id: LookId) => catalog[id].name;
export const groupName = (id: LookId) => id === 'none' ? 'Screen colors' : id.startsWith('game:') ? 'Game' : 'Film & series';
const rgb = ({r,g,b}: Rgb) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
const samples = [{r: 40,g: 61,b: 73}, {r: 78,g: 125,b: 133}, {r: 211,g: 151,b: 218}, {r: 215,g: 192,b: 151}];

export function Scene({look, activeTitle, hero, quiet, wide}: {
  look: LookId; activeTitle?: string; hero?: boolean; quiet?: boolean; wide?: boolean;
}) {
  const {height} = useWindowDimensions();
  const content = hero && <View style={s.caption}>
    <View style={ui.row}><Icon name={look.startsWith('game:') ? 'game' : look === 'none' ? 'clear' : 'film'} size={18}/>
      <Text style={ui.label}>{activeTitle ? lookName(look) : groupName(look)}</Text></View>
    <View style={[ui.row, {justifyContent: 'space-between'}]}><View style={{flexShrink: 1}}>
      <Text style={ui.title}>{activeTitle ?? lookName(look)}</Text><Text style={ui.note}>Change sync look</Text></View>
      <View style={s.arrow}><Icon name="right" tint={colors.ink}/></View></View>
  </View>;
  if (quiet) return <View style={[s.scene, {minHeight: 120}]}>{content}</View>;
  const hue = optionsFor({...defaults, look}).hueTarget;
  return <ImageBackground source={room} resizeMode="cover" accessible={false}
    style={[s.scene, {minHeight: !wide ? 164 : Platform.isTV ? Math.max(220, height * 0.46) : Math.max(260, height * 0.55)}]}>
    {hue !== undefined && <View pointerEvents="none" style={[StyleSheet.absoluteFill, {opacity: 0.11, backgroundColor: rgb(hsvToRgb({h: hue, s: 0.65, v: 0.7}))}]}/>}
    {hero && <Image accessible={false} source={require('./art/scene-shade.png')} resizeMode="stretch"
      style={s.sceneLayer}/>}
    {content}
  </ImageBackground>;
}

export function Picker({group, onGroup, selected, open, columns, focus}: {
  group: Group; onGroup(g: Group): void; selected: LookId; open(id: LookId): void; columns: number; focus?: LookId;
}) {
  const ids = (Object.keys(catalog) as LookId[]).filter(id => id.startsWith(group + ':'));
  const {height} = useWindowDimensions();
  const rows: LookId[][] = [];
  for (let i = 0; i < ids.length; i += columns) rows.push(ids.slice(i, i + columns));
  function option(id: LookId) {
    const item = catalog[id], chosen = selected === id;
    return <Tap key={id} label={'Preview ' + item.name} selected={chosen} restoreFocus={focus === id} onPress={() => open(id)}
      style={[s.tile, columns === 4 && {minHeight: Math.max(100, height * 0.19), padding: 18},
        id === 'none' && s.noLook, chosen && {backgroundColor: colors.selected, borderColor: '#8eafb8'}]}>
      <View style={[ui.row, {justifyContent: 'space-between'}]}><Icon name={item.icon} tint={item.accent}/>
        {chosen && <Icon name="check" size={18} tint={item.accent}/>}</View>
      <Text style={ui.label}>{item.name}</Text>{id !== 'none' && <Text style={ui.note}>{item.caption}</Text>}
    </Tap>;
  }
  return <View style={ui.stack}><View style={[s.segments, columns === 4 && {width: '44%'}]}>{(['film','game'] as const).map(g => <Tap key={g}
    label={g === 'film' ? 'Film & series' : 'Game'} selected={group === g} light={group === g} onPress={() => onGroup(g)}
    style={[s.segment, group === g && {backgroundColor: colors.cream}]}>
    <Icon name={g} tint={group === g ? colors.ink : colors.text}/><Text style={[ui.label, group === g && {color: colors.ink}]}>
      {g === 'film' ? 'Film & series' : 'Game'}</Text></Tap>)}</View>
    {option('none')}{rows.map(row => <View key={row[0]} style={s.gridRow}>{row.map(option)}
      {Array.from({length: columns - row.length}, (_, i) => <View key={i} style={{flex: 1}}/>)}</View>)}</View>;
}

function HueRing({hue}: {hue: number}) {
  function dot(angle: number, marker = false) {
    const radians = angle * Math.PI / 180;
    const size = marker ? 10 : 7;
    return <View key={marker ? 'hue' : angle} style={{position: 'absolute', width: size, height: size, borderRadius: size,
      left: 27 + 22 * Math.sin(radians) - size / 2, top: 27 - 22 * Math.cos(radians) - size / 2,
      backgroundColor: marker ? '#fff' : rgb(hsvToRgb({h: angle, s: 0.27, v: 0.82}))}}/>;
  }
  return <View accessible accessibilityLabel={`Hue direction, ${hue} degrees`} style={{width: 54,height: 54}}>
    {Array.from({length: 36}, (_, i) => dot(i * 10))}{dot(hue, true)}</View>;
}

export function Preview({settings, id, wide, titleDetails}: {settings: Settings; id: LookId; wide: boolean; titleDetails?: ReactNode}) {
  const opts = optionsFor({...settings, look: id});
  const designed = optionsFor({...settings, look: id, brightness: DESIGN_BRIGHTNESS});
  const overlays = roomOverlays(opts.calibration, optionsFor({...defaults, look: id}).calibration);
  const effective = Math.round(opts.smoothing * 100);
  const lines = [
    ['Bulb peak at 100% setting', Math.round(designed.calibration.maxDimming) + '%'],
    ...(settings.brightness !== DESIGN_BRIGHTNESS
      ? [[`Bulb peak at ${settings.brightness}% setting`, Math.round(opts.calibration.maxDimming) + '%']] : []),
    ['White temperature', Math.round(opts.calibration.whiteTemp).toLocaleString() + ' K'],
    ['Response', effective === settings.response ? `Your setting · ${effective}%` : `${effective}% with this look`],
  ];
  return <View style={[ui.stack, wide && s.gridRow]}>
    {!wide && titleDetails}
    <View style={[ui.stack, wide && {flex: 1.12}]}>
      <ImageBackground source={catalog[id].photo} resizeMode="cover" accessible={false}
        style={[s.scene, s.sampleRoom, Platform.isTV && {alignSelf: 'center', maxWidth: 330, maxHeight: 220}]}>
        {overlays.map(layer => <View key={layer.backgroundColor} pointerEvents="none" style={[StyleSheet.absoluteFill, layer]}/>)}
      </ImageBackground>
      <Text style={ui.note}>Illustrative room lighting</Text></View>
    <View style={[ui.stack, wide && {flex: 1}]}>{wide && titleDetails}<View style={[ui.row, {justifyContent: 'space-between'}]}>
      <View style={ui.stack}><Text style={ui.label}>{catalog[id].caption}</Text><View style={ui.row}>
        {samples.map(c => <View key={c.r} style={{width: 20,height: 20,borderRadius: 10,backgroundColor: rgb(sampleColor(c, opts))}}/>)}
      </View></View>{opts.hueTarget !== undefined && <HueRing hue={opts.hueTarget}/>}</View>
      {lines.map(([label, val]) => <View key={label} style={s.detail}><Text style={ui.note}>{label}</Text><Text style={ui.label}>{val}</Text></View>)}
    </View></View>;
}

const s = StyleSheet.create({
  scene: {justifyContent: 'flex-end', backgroundColor: colors.surface, overflow: 'hidden', borderRadius: 18},
  // Match the bundled photos so the whole scene fits at every width.
  sampleRoom: {width: '100%', aspectRatio: 975 / 650},
  sceneLayer: {...StyleSheet.absoluteFill, width: '100%', height: '100%'},
  caption: {padding: 14, gap: 2}, arrow: {width: 40,height: 40,borderRadius: 20,
    backgroundColor: colors.cream, alignItems: 'center',justifyContent: 'center'},
  segments: {flexDirection: 'row', backgroundColor: colors.surface, padding: 3, borderRadius: 32},
  segment: {flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center',justifyContent: 'center',borderRadius: 28},
  gridRow: {flexDirection: 'row', gap: 10}, tile: {flex: 1, backgroundColor: colors.surface, padding: 12, minHeight: 88, gap: 4},
  noLook: {flex: 0, flexDirection: 'row', minHeight: 48, alignItems: 'center', gap: 10, backgroundColor: 'transparent'},
  detail: {minHeight: 44, flexDirection: 'row', gap: 8, justifyContent: 'space-between',alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#666'},
});
