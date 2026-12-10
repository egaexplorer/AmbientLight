import { useEffect, useRef, useState } from "react";
import type { AppState, FrameView } from "../../shared/api";
import { api } from "./api";
import { FindBulbsDialog } from "./screens/FindBulbs";
import { Home } from "./screens/Home";
import { ShortcutsDialog } from "./screens/Shortcuts";

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [frame, setFrame] = useState<FrameView | null>(null);
  const [dialog, setDialog] = useState<"bulbs" | "shortcuts" | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  function openDialog(next: "bulbs" | "shortcuts") {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog(next);
  }

  useEffect(() => {
    if (dialog === null && opener.current) {
      opener.current.focus();
      opener.current = null;
    }
  }, [dialog]);

  useEffect(() => {
    void api.getState().then(setState);
    const offState = api.onState((next) => {
      setState(next);
      if (next.sync === "idle") setFrame(null);
    });
    const offFrame = api.onFrame(setFrame);
    return () => {
      offState();
      offFrame();
    };
  }, []);

  return (
    <div className="h-full">
      <main inert={dialog !== null} className="desktop-home">
        <Home state={state} frame={frame} onFindBulbs={() => openDialog("bulbs")} onShortcuts={() => openDialog("shortcuts")} />
      </main>
      {dialog === "bulbs" && state && <FindBulbsDialog configured={state.bulbs} layoutSettings={state} bardiIp={state.bardiIp} bardiDeviceId={state.bardiDeviceId} syncing={state.sync !== "idle"} onClose={() => setDialog(null)} />}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
