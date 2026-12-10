import { useEffect, useRef, useState } from "react";
import { AI_PROVIDERS } from "@ambientlight/core";
import type { AiKeyStatus } from "../../../shared/api";
import { api } from "../api";
import { Button } from "./ui";

const FIELD = "h-11 rounded-[9px] border border-field-line bg-field px-3 text-sm text-ink";

export function AiSetup() {
  const [provider, setProvider] = useState(AI_PROVIDERS[0]!.name);
  const [status, setStatus] = useState<AiKeyStatus | null>(null);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const input = useRef<HTMLInputElement>(null);
  const saved = status?.saved.includes(provider);
  const active = status?.active;

  useEffect(() => {
    let current = true;
    void api.getAiKeyStatus().then(
      (result) => { if (current) setStatus(result); },
      () => { if (current) setFeedback({ text: "Couldn't check the saved keys. Reopen the app to try again.", error: true }); },
    );
    return () => { current = false; };
  }, []);

  async function update(key: string | null) {
    setWorking(true);
    setFeedback(undefined);
    if (input.current) input.current.value = "";
    try {
      setStatus(await api.setAiKey(provider, key));
      setFeedback({ text: key === null ? `${provider} key removed.` : `${provider} key saved.` });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Couldn't update the saved key.", error: true });
    } finally {
      setWorking(false);
    }
  }

  return (
    <details className="rounded-xl border border-line px-4 py-3"
      onToggle={(event) => {
        if (!event.currentTarget.open && input.current) input.current.value = "";
      }}>
      <summary className="cursor-pointer py-1 text-sm font-semibold">
        AI setup
        {active && (
          <span className="font-normal text-muted">
            {" · "}{active.provider}{active.source === "environment" ? " from .env or environment" : " key saved"}
          </span>
        )}
      </summary>
      <p className="my-2 text-[13px] text-muted">
        When you choose Tune with AI, the app sends the title, genres, public summary and preset values to the active provider.
      </p>
      <form className="flex flex-wrap items-end gap-2.5" onSubmit={(event) => {
        event.preventDefault();
        if (!working && status && input.current) void update(input.current.value);
      }}>
        <label className="flex flex-col gap-1.5 text-xs text-muted">
          Provider
          <select className={FIELD} value={provider} disabled={working} onChange={(event) => {
            setProvider(event.target.value);
            setFeedback(undefined);
          }}>
            {AI_PROVIDERS.map(({ name }) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="flex min-w-44 flex-1 flex-col gap-1.5 text-xs text-muted">
          {provider} API key
          <input key={provider} ref={input} type="password" required maxLength={4096} autoComplete="off"
            spellCheck={false} disabled={!status || working} className={FIELD}
            placeholder={saved ? "Enter a replacement key" : "Enter your key"} />
        </label>
        <Button type="submit" disabled={!status || working}>{saved ? "Replace key" : "Save key"}</Button>
        {saved && (
          <Button variant="ghost" disabled={working} onClick={() => void update(null)}>Remove saved key</Button>
        )}
      </form>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"} className={`mb-0 mt-2 text-[13px] ${feedback.error ? "text-warn" : "text-soft"}`}>
          {feedback.text}
        </p>
      )}
    </details>
  );
}
