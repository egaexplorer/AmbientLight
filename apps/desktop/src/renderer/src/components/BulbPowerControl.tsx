import { useEffect, useState } from "react";
import { type BulbPower, bulbPowerLabel, bulbPowerSummary } from "@ambientlight/core";
import { api } from "../api";
import { Button } from "./ui";

type Bulb = { ip: string; label: string };

export function BulbPowerControl({ bulbs, disabled, changing, onChanging }: {
  bulbs: readonly Bulb[];
  disabled: boolean;
  changing: boolean;
  onChanging(value: boolean): void;
}) {
  const [levels, setLevels] = useState<BulbPower[]>([]);
  const [reading, setReading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (disabled) return;
    let current = true;
    setReading(true);
    api.readBulbPower().then(
      (results) => { if (current) setLevels(results); },
      () => { if (current) setLevels([]); },
    ).finally(() => { if (current) setReading(false); });
    return () => { current = false; };
  }, [disabled, refresh]);

  const stateFor = (ip: string) => levels.find((level) => level.host === ip)?.state ?? null;
  const blocked = disabled || changing || reading;
  async function change(target: string | null, on: boolean) {
    if (blocked) return;
    onChanging(true);
    setNotice("");
    try {
      const result = await api.setBulbPower(target, on);
      setLevels((previous) => [...previous.filter((level) => !result.some((next) => next.host === level.host)), ...result]);
      const failed = bulbs.filter(({ ip }) => (target === null || target === ip) &&
        result.find((level) => level.host === ip)?.state !== on);
      if (failed.length) setNotice(`Couldn't confirm power ${on ? "on" : "off"} for ${failed.map((bulb) => bulb.label).join(", ")}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      onChanging(false);
    }
  }

  const multiple = bulbs.length > 1;
  const summary = bulbPowerSummary(bulbs.map(({ ip }) => ({ host: ip, state: stateFor(ip) })));
  return (
    <section aria-label="Bulb power" className="flex flex-col gap-2 border-t border-line pt-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="m-0 text-[13px] font-semibold">Bulb power</h3>
        <span role="status" className="text-xs text-muted">
          {disabled ? "Stop sync to control bulb power." : changing ? "Updating bulb power…" : reading ? "Reading bulb power…" : summary}
        </span>
      </div>
      {!disabled && <>
        <div className="flex flex-wrap gap-2">
          <Button disabled={blocked} onClick={() => void change(null, true)}>{multiple ? "Turn all on" : "Turn on"}</Button>
          <Button disabled={blocked} onClick={() => void change(null, false)}>{multiple ? "Turn all off" : "Turn off"}</Button>
          <Button variant="ghost" aria-label="Refresh bulb power" disabled={blocked} onClick={() => {
            setNotice("");
            setRefresh((count) => count + 1);
          }}>Refresh bulbs</Button>
        </div>
        {multiple && <details>
          <summary className="cursor-pointer py-2 text-[13px] font-semibold">Individual bulbs</summary>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bulbs.map(({ ip, label }) => <li key={ip} className="flex flex-wrap items-center gap-2">
              <span className="flex-1 break-all text-xs text-soft">{label} · {bulbPowerLabel(stateFor(ip))}</span>
              <Button disabled={blocked} aria-label={`Turn on ${label}`} onClick={() => void change(ip, true)}>Turn on</Button>
              <Button disabled={blocked} aria-label={`Turn off ${label}`} onClick={() => void change(ip, false)}>Turn off</Button>
            </li>)}
          </ul>
        </details>}
        {notice && <p role="alert" className="m-0 text-[13px] text-warn">{notice}</p>}
      </>}
    </section>
  );
}
