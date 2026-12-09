import { copy } from "./i18n";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Lobby } from "./components/Lobby";
import { TableRoom } from "./components/TableRoom";
import type { RoomSnapshot } from "./lib/poker/view";
import "./globals.css";
import { unlockSound, stopSound } from "./lib/client/sound";

export type PokerFriendInvite = { code: string; name: string; buyIn: number };
type PokerResponse = { snapshot?: RoomSnapshot | null; joinable?: boolean; url?: string; invited?: boolean; buyIn?: number; balance?: number; code?: string | null; left?: boolean; returned?: number; invites?: PokerFriendInvite[] };
export type PokerApi = (path: string, body?: object, signal?: AbortSignal) => Promise<PokerResponse>;
export interface PokerOptions {
  api: PokerApi;
  code?: string;
  tournament?: boolean;
  playerId: string;
  exit: () => void;
  share: (url: string) => void;
}

function Poker({ api, code = "", tournament = false, playerId, exit, share }: PokerOptions) {
  const storageKey = "nora-poker-table-" + playerId;
  const [room, setRoom] = useState(code);
  const [saved, setSaved] = useState(() => {
    try { return sessionStorage.getItem(storageKey) ?? ""; } catch { return ""; }
  });

  function remember(value: string) {
    setSaved(value);
    try {
      if (value) sessionStorage.setItem(storageKey, value);
      else sessionStorage.removeItem(storageKey);
    } catch { /* session storage is optional */ }
  }

  if (tournament) return <TableRoom code="DEC26" tournament api={api} share={share} remember={() => {}} lobby={exit} />;
  return room
    ? <TableRoom key={room} code={room} api={api} share={share} remember={remember} lobby={() => setRoom("")} />
    : <Lobby api={api} enter={setRoom} saved={saved} exit={exit} />;
}

export function mount(host: HTMLElement, options: PokerOptions) {
  unlockSound();
  const shadow = host.attachShadow({ mode: "open" });
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "/poker-assets/table.css?v=poker-public-1";
  const container = document.createElement("div");
  container.hidden = true;
  container.className = "poker-viewport";
  const root = createRoot(container);
  stylesheet.onload = () => {
    container.hidden = false;
    root.render(<Poker {...options} />);
  };
  stylesheet.onerror = () => {
    container.hidden = false;
    container.textContent = copy("Покер не загрузился. Открой «Игры» и попробуй ещё раз.");
  };
  container.addEventListener("pointerdown", unlockSound, { capture: true });
  container.addEventListener("keydown", unlockSound, { capture: true });
  container.addEventListener("click", unlockSound, { capture: true });
  shadow.append(stylesheet, container);
  return () => {
    stylesheet.onload = stylesheet.onerror = null;
    container.removeEventListener("pointerdown", unlockSound, true);
    container.removeEventListener("keydown", unlockSound, true);
    container.removeEventListener("click", unlockSound, true);
    stopSound();
    root.unmount();
    shadow.replaceChildren();
  };
}
