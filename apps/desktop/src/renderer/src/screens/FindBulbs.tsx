import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  activeBulbAreas, type BulbLayoutSettings, layoutAreas, type ScreenArea, SCREEN_AREA_LABELS, SCREEN_LAYOUT_LABELS,
  SCREEN_LAYOUTS, selectedBulbAreas,
} from "@ambientlight/core";
import type { BardiSetup, BulbInfo } from "../../../shared/api";
import { api } from "../api";
import { Button, CloseIcon } from "../components/ui";
import { macText } from "../model/format";

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const INPUT = "h-11 min-w-0 rounded-[9px] border border-field-line bg-field px-3.5 text-sm text-ink placeholder:text-[#7d8089]";

interface Row extends BulbInfo {
  /** Configured, but didn't answer this search. */
  silent?: boolean;
}

/** Discovery results plus the configured bulbs that didn't answer, so they can be kept or dropped. */
function mergeRows(found: BulbInfo[], configured: string[]): Row[] {
  const rows: Row[] = [...found];
  for (const ip of configured) if (!found.some((b) => b.ip === ip)) rows.push({ ip, silent: true });
  return rows;
}

export function FindBulbsDialog({ configured, layoutSettings, bardiIp, bardiDeviceId, syncing, onClose }: {
  configured: string[];
  layoutSettings: BulbLayoutSettings;
  bardiIp: string | undefined;
  bardiDeviceId: string | undefined;
  syncing: boolean;
  onClose(): void;
}) {
  const [rows, setRows] = useState<Row[]>(() => configured.map((ip) => ({ ip, silent: true })));
  const [selected, setSelected] = useState<Set<string>>(() => new Set(configured));
  const [draft, setDraft] = useState<BulbLayoutSettings>(() => ({
    screenLayout: layoutSettings.screenLayout,
    bulbAreas: layoutSettings.bulbAreas,
    bulbHalfAreas: layoutSettings.bulbHalfAreas,
  }));
  const [areaBulb, setAreaBulb] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [status, setStatus] = useState("");
  const [identifying, setIdentifying] = useState<string | null>(null);
  const [identifyMessage, setIdentifyMessage] = useState("");
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [bardiStatus, setBardiStatus] = useState("");
  const [savingBardi, setSavingBardi] = useState(false);
  const [findingBardi, setFindingBardi] = useState(false);

  const search = useCallback(async () => {
    setSearching(true);
    setStatus("Searching…");
    try {
      const result = await api.discover();
      setRows(mergeRows(result.bulbs, configured));
      // With no bulb configured yet, everything found starts selected.
      if (configured.length === 0) setSelected(new Set(result.bulbs.map((b) => b.ip)));
      setStatus(
        result.bulbs.length === 0
          ? `Searched ${result.via.join(", ")} · nothing answered`
          : `Found ${result.bulbs.length} bulb${result.bulbs.length === 1 ? "" : "s"} via ${result.via.join(", ")}`,
      );
    } catch (error) {
      setStatus(`Search failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setSearching(false);
    }
  }, [configured]);

  useEffect(() => {
    void search();
  }, [search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function identify(ip: string) {
    setIdentifying(ip);
    setIdentifyMessage(`Identifying ${ip}…`);
    const outcome = await api.identify(ip).catch((error: unknown) => ({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    }));
    setIdentifyMessage(outcome.message ?? (outcome.ok ? `${ip} blinked.` : `No answer from ${ip}.`));
    setIdentifying(null);
  }

  function toggle(ip: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(ip)) next.delete(ip);
      else next.add(ip);
      return next;
    });
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const ip = manual.trim();
    if (!IPV4.test(ip)) {
      setManualError("Type an IPv4 address like 192.168.1.50");
      return;
    }
    setManualError(null);
    setRows((r) => (r.some((row) => row.ip === ip) ? r : [...r, { ip, silent: true }]));
    setSelected((s) => new Set(s).add(ip));
    setManual("");
  }

  async function save() {
    setSaving(true);
    try {
      const ips = rows.filter(({ ip }) => selected.has(ip)).map(({ ip }) => ip);
      await api.setBulbs(ips, selectedBulbAreas(draft.bulbAreas, ips), {
        screenLayout: draft.screenLayout ?? "corners",
        bulbHalfAreas: selectedBulbAreas(draft.bulbHalfAreas, ips, "halves"),
      });
      onClose();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      setSaving(false);
    }
  }

  async function saveBardi(setup: BardiSetup | null) {
    setSavingBardi(true);
    setBardiStatus(setup ? "Checking connection…" : "Removing bulb…");
    try {
      await api.setBardi(setup);
      setBardiStatus(setup ? "BARDI bulb connected and saved." : "BARDI bulb removed.");
    } catch (error) {
      setBardiStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingBardi(false);
    }
  }

  function submitBardi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const setup = { ip: String(values.get("ip")), deviceId: String(values.get("deviceId")), localKey: String(values.get("localKey")) };
    const keyField = form.elements.namedItem("localKey");
    if (keyField instanceof HTMLInputElement) keyField.value = "";
    void saveBardi(setup);
  }

  async function searchBardi(form: HTMLFormElement | null) {
    if (!form) return;
    const id = form.elements.namedItem("deviceId");
    const address = form.elements.namedItem("ip");
    if (!(id instanceof HTMLInputElement) || !(address instanceof HTMLInputElement)) return;
    if (!id.value.trim()) {
      setBardiStatus("Enter the bulb’s Tuya Device ID first.");
      id.focus();
      return;
    }
    setFindingBardi(true);
    setBardiStatus("Looking for the BARDI bulb…");
    try {
      const ip = await api.findBardiIp(id.value);
      if (ip) address.value = ip;
      setBardiStatus(ip ? `Found the bulb at ${ip}.` : "The bulb didn’t reply. Check that it is powered and on the same local network.");
    } catch (error) {
      setBardiStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setFindingBardi(false);
    }
  }

  const count = rows.filter((r) => selected.has(r.ip)).length;
  const noneFound = !searching && rows.every((r) => r.silent);
  const editingArea = areaBulb && selected.has(areaBulb) ? areaBulb : null;
  const assignments = activeBulbAreas(draft);
  const layout = draft.screenLayout ?? "corners";
  const activeArea = editingArea ? assignments?.[editingArea] ?? "full" : "full";

  function chooseArea(area: ScreenArea) {
    if (!editingArea) return;
    const field = layout === "halves" ? "bulbHalfAreas" : "bulbAreas";
    setDraft((current) => ({ ...current, [field]: { ...current[field], [editingArea]: area } }));
  }

  return (
    <div className="fixed inset-0 flex items-start justify-center overflow-y-auto bg-[rgba(5,5,6,0.72)] px-4 py-14">
      <section role="dialog" aria-modal="true" aria-labelledby="find-h" className="flex w-full max-w-[660px] flex-col gap-[18px] rounded-2xl border border-[#2e3036] bg-card p-6">
        <header className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="find-h" className="m-0 text-lg font-bold">
              Find bulbs
            </h2>
            <p className="m-0 text-[13px] text-muted">Searches every network adapter for WiZ bulbs (UDP 38899) for 2 seconds.</p>
          </div>
          <Button variant="ghost" aria-label="Close" onClick={onClose} className="w-11 px-0">
            <CloseIcon />
          </Button>
        </header>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void search()} disabled={searching} autoFocus>
            {searching ? "Searching…" : "Search again"}
          </Button>
          <span role="status" className="text-[13px] text-muted">
            {status}
          </span>
        </div>

        <fieldset className="m-0 min-w-0 rounded-xl border border-line px-3 pb-3">
          <legend className="px-1 text-sm font-semibold">Screen layout</legend>
          <div className="flex flex-wrap gap-2">
            {SCREEN_LAYOUTS.map((choice) => (
              <Button key={choice} variant={choice === layout ? "primary" : "secondary"}
                aria-pressed={choice === layout} disabled={saving}
                onClick={() => setDraft((current) => ({ ...current, screenLayout: choice }))}>
                {SCREEN_LAYOUT_LABELS[choice]}
              </Button>
            ))}
          </div>
        </fieldset>

        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col" className="px-3 py-2.5 font-medium">Use</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">IP address</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">MAC</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Power</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Signal</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <span className="sr-only">Identify</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.ip} className="border-t border-line">
                    <td className="px-3 py-1.5">
                      <label className="inline-flex size-11 items-center justify-center">
                        <input
                          type="checkbox"
                          checked={selected.has(row.ip)}
                          onChange={() => toggle(row.ip)}
                          aria-label={`Use ${row.ip}`}
                          className="size-[18px] accent-soft"
                        />
                      </label>
                    </td>
                    <td className="px-3 py-1.5 font-semibold tabular-nums">
                      {row.ip}
                      {selected.has(row.ip) && <button type="button" aria-expanded={editingArea === row.ip}
                        aria-controls={editingArea === row.ip ? "screen-area-picker" : undefined}
                        aria-label={`Screen area for ${row.ip}, ${SCREEN_AREA_LABELS[assignments?.[row.ip] ?? "full"]}`}
                        onClick={() => setAreaBulb(editingArea === row.ip ? null : row.ip)}
                        className="block min-h-8 cursor-pointer whitespace-nowrap rounded text-xs text-soft underline underline-offset-4">
                        {SCREEN_AREA_LABELS[assignments?.[row.ip] ?? "full"]}
                      </button>}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-soft">{macText(row.mac)}</td>
                    <td className="px-3 py-1.5 text-soft">{row.silent ? "Not answering" : row.on ? "On" : "Off"}</td>
                    <td className="px-3 py-1.5 text-soft">{row.rssi !== undefined ? `${row.rssi} dBm` : "—"}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Button onClick={() => void identify(row.ip)} disabled={!!identifying || saving || (syncing && configured.includes(row.ip))}
                        aria-label={`Identify ${row.ip}`} className="min-h-10 px-3.5 text-[13px]">
                        {identifying === row.ip ? "Blinking…" : "Identify"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {identifyMessage && <p role="status" className="m-0 text-[13px] text-soft">{identifyMessage}</p>}
        {editingArea && (
          <fieldset id="screen-area-picker" className="m-0 flex min-w-0 flex-col gap-2.5 rounded-xl border border-line px-4 pb-4">
            <legend className="px-1 text-sm font-semibold">Screen area for {editingArea}</legend>
            <div className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-control-line bg-field p-1.5">
              {layoutAreas(layout).map((area) => (
                <Button key={area} variant={activeArea === area ? "primary" : "secondary"}
                  aria-pressed={activeArea === area} disabled={saving} onClick={() => chooseArea(area)}>
                  {SCREEN_AREA_LABELS[area]}
                </Button>
              ))}
            </div>
            <Button className="self-start" variant={activeArea === "full" ? "primary" : "secondary"}
              aria-pressed={activeArea === "full"} disabled={saving} onClick={() => chooseArea("full")}>Full screen</Button>
          </fieldset>
        )}

        {noneFound && (
          <div className="flex flex-col gap-2 rounded-xl border border-warn-line bg-field p-4 text-[13px] leading-normal">
            <strong className="text-sm">No bulbs answered within 2 seconds</strong>
            <span className="text-soft">Press Search again. A bulb can miss searches for about a minute, more so right after it's switched on.</span>
            <span className="text-soft">Check that the PC and the bulb are on the same Wi-Fi (guest and IoT networks often isolate devices).</span>
            <span className="text-soft">In the WiZ app, turn on Settings › Security › Allow local communication.</span>
            <span className="text-soft">Still nothing? Check that your firewall allows I'm bien light on Private networks.</span>
          </div>
        )}

        <form onSubmit={add} className="flex flex-wrap items-end gap-2.5">
          <div className="flex flex-[1_1_220px] flex-col gap-1.5">
            <label htmlFor="ip-in" className="text-xs text-muted">
              Or add a WiZ bulb by IP address
            </label>
            <input
              id="ip-in"
              type="text"
              inputMode="decimal"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="192.168.1.50"
              className={INPUT}
            />
          </div>
          <Button type="submit">Add</Button>
          {manualError && (
            <p role="alert" className="m-0 basis-full text-[13px] text-warn">
              {manualError}
            </p>
          )}
        </form>

        <details className="rounded-xl border border-line px-4 py-3">
          <summary className="cursor-pointer py-1 text-sm font-semibold">BARDI Wi-Fi {bardiIp ? `· ${bardiIp}` : ""}</summary>
          <form onSubmit={submitBardi} autoComplete="off" className="mt-3 flex flex-col gap-3">
            <p className="m-0 text-[13px] text-muted">Set up a BARDI 12W RGBWW bulb using its local address and Tuya device details.</p>
            <fieldset disabled={syncing || saving || savingBardi || findingBardi} className="m-0 grid min-w-0 grid-cols-2 gap-2.5 border-0 p-0">
              <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs text-muted">
                Tuya Device ID
                <input name="deviceId" required className={INPUT} defaultValue={bardiDeviceId} />
              </label>
              <div className="col-span-2 flex items-end gap-2.5">
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
                  Local IP address
                  <input name="ip" inputMode="decimal" required className={INPUT} defaultValue={bardiIp} placeholder="192.168.1.50" />
                </label>
                <Button onClick={(event) => void searchBardi(event.currentTarget.form)}>
                  {findingBardi ? "Finding IP…" : "Find IP"}
                </Button>
              </div>
              <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs text-muted">
                Local key
                <input name="localKey" type="password" autoComplete="new-password" required className={INPUT} />
              </label>
              <div className="col-span-2 flex flex-wrap justify-end gap-2">
                {bardiIp && <Button variant="ghost" onClick={() => void saveBardi(null)}>Remove BARDI</Button>}
                <Button type="submit">Test and save BARDI</Button>
              </div>
            </fieldset>
            {(syncing || bardiStatus) && <p role="status" className="m-0 text-[13px] text-soft">{syncing ? "Stop sync to change BARDI setup." : bardiStatus}</p>}
          </form>
        </details>

        <footer className="flex flex-wrap justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={saving || savingBardi || findingBardi || !!identifying}>
            {count === 1 ? "Use 1 WiZ bulb" : `Use ${count} WiZ bulbs`}
          </Button>
        </footer>
      </section>
    </div>
  );
}
