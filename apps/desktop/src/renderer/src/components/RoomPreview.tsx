import { applyLook, DEFAULT_CALIBRATION, DESIGN_BRIGHTNESS, FILM_LOOKS, GAME_LOOKS, roomOverlays, scaleBrightness } from "@ambientlight/core";
import type { AppState, LookChoice } from "../../../shared/api";
import originalRoom from "../../../../../android/art/room.jpg";
import { lookOf } from "../model/looks";

const photos = import.meta.glob<string>("../../../../../android/art/look-rooms/*.jpg", {
  eager: true, import: "default",
});

export function RoomPreview({ look, state }: { look: LookChoice | null; state: AppState }) {
  const preset = look && (look.set === "film" ? FILM_LOOKS[look.name] : GAME_LOOKS[look.name]);
  const baseline = preset ? applyLook(DEFAULT_CALIBRATION, preset) : DEFAULT_CALIBRATION;
  const designed = look ? applyLook(state.calibration, lookOf(look)) : state.calibration;
  const current = scaleBrightness(designed, state.brightness / DESIGN_BRIGHTNESS);
  const photo = look ? photos[`../../../../../android/art/look-rooms/${look.set}-${look.name}.jpg`] : originalRoom;

  return <>
    {state.sync === "idle" && <figure className="room-figure">
      <div className="room-photo">
        <img src={photo} alt="" width={975} height={650} />
        {roomOverlays(current, baseline).map((style) => <span key={style.backgroundColor} style={style} />)}
      </div>
      <figcaption className="mt-1 text-xs text-muted">Illustrative room lighting</figcaption>
    </figure>}
    <dl className="preview-values">
      <dt>Bulb peak at {state.brightness}% setting</dt><dd>{Math.round(current.maxDimming)}%</dd>
      <dt>White temperature</dt><dd>{current.whiteTemp.toLocaleString()} K</dd>
    </dl>
  </>;
}
