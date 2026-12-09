"use client";

import { copy } from "../i18n";

import { evaluateHand } from "../lib/poker/evaluator";
import type { Card as PokerCard } from "../lib/poker/types";
import { Avatar } from "./Avatar";
import { Card } from "./Card";
import type { RoomSnapshot } from "../lib/poker/view";
import styles from "./PokerTable.module.css";

const POSITIONS = [styles.bottom, styles.left, styles.topLeft, styles.topRight, styles.right];
const STREETS: Record<string, string> = { preflop: copy("Первый круг"), flop: copy("Три карты"), turn: copy("Четвёртая карта"), river: copy("Последняя карта"), complete: copy("Итог раздачи") };
const HAND_NAMES = [copy("Старшая карта"), copy("Пара"), copy("Две пары"), copy("Тройка"), copy("Стрит"), copy("Флеш"), copy("Фулл-хаус"), copy("Каре"), copy("Стрит-флеш")];
function combination(cards: PokerCard[]) {
  if (cards.length < 2) return { name: "", cards: new Set<string>() };
  if (cards.length < 5) return cards[0][0] === cards[1][0] ? { name: copy("Пара"), cards: new Set<string>(cards) } : { name: copy("Старшая карта"), cards: new Set<string>() };
  const score = evaluateHand(cards);
  const ranks = "23456789TJQKA";
  const count = score.category === 2 ? 2 : [1, 3, 7].includes(score.category) ? 1 : 0;
  const selected = score.category === 0 ? [] : count ? score.cards.filter(card => score.kickers.slice(0, count).includes(ranks.indexOf(card[0]) + 2)) : score.cards;
  return { name: score.category === 8 && score.kickers[0] === 14 ? copy("Роял-флеш") : HAND_NAMES[score.category], cards: new Set<string>(selected) };
}

function BetAmount({ amount, unit }: { amount: number; unit: string }) {
  if (!amount) return null;
  return <span className={styles.bet}><b>{unit} {amount.toLocaleString()}</b></span>;
}

export function PokerTable({ state }: { state: RoomSnapshot }) {
  const unit = state.tournament ? "♦" : "🍪";
  const viewer = state.players.find((player) => player.id === state.viewerId);
  const relative = (seat: number) => viewer ? (seat - viewer.seat + 5) % 5 : seat;
  const openSeats = Array.from({ length: 5 }, (_, seat) => seat).filter((seat) => !state.players.some((player) => player.seat === seat));
  const streetLabel = state.hand ? STREETS[state.hand.street] ?? state.hand.street : "";
  const message = state.hand?.message ?? copy("Ждём игроков");
  const showMessage = !state.hand || copy(message) !== streetLabel && !["Префлоп", "Флоп", "Тёрн", "Ривер"].includes(message);
  const visible = [...(viewer?.hole ?? []), ...(state.hand?.board ?? [])].filter((card): card is PokerCard => Boolean(card));
  const hand = viewer && !viewer.folded && viewer.hole.every(Boolean) && viewer.hole.length === 2 ? combination(visible) : { name: "", cards: new Set<string>() };
  return (
    <section className={styles.shell} aria-label={copy("Покерный стол")}>
      <div className={styles.light} />
      <div className={styles.table}>
        <div className={styles.rail} />
        <div className={styles.feltTexture} />
        <div className={styles.center}>
          <div className={styles.pot} data-poker-pot><span>{copy("Банк", true)}</span><strong key={state.pot}>{unit} {state.pot.toLocaleString()}</strong></div>
          <div className={styles.board} data-poker-board>
            {Array.from({ length: 5 }, (_, index) => <Card key={`${state.hand?.id ?? "empty"}-${index}`} card={state.hand?.board[index] ?? null} delay={index * 70} placeholder={!state.hand?.board[index]} highlighted={hand.cards.has(state.hand?.board[index] ?? "")} />)}
          </div>
          <div className={styles.stateLine}>{state.hand ? <span key={`${state.hand.id}-${state.hand.street}`} className={styles.street}>{streetLabel}</span> : null}{hand.name ? <span className={styles.handLabel}>{hand.name}</span> : null}{showMessage ? <p key={`${state.hand?.id}-${state.hand?.message}`} className={styles.message} aria-live="polite">{copy(message)}</p> : null}</div>
        </div>
        {state.players.map((player) => {
          const position = POSITIONS[relative(player.seat)];
          const isActor = state.hand?.actorId === player.id;
          const isWinner = state.hand?.winners.some((winner) => winner.playerId === player.id);
          return (
            <div key={player.id} className={`${styles.seat} ${position} ${isActor ? styles.active : ""} ${player.folded ? styles.folded : ""} ${isWinner ? styles.winner : ""}`}>
              <div className={styles.identity} data-poker-seat={relative(player.seat)}>
                <Avatar index={player.avatar} size={relative(player.seat) === 0 ? "lg" : "md"} />
                {isActor && state.hand?.deadlineAt ? <span className={styles.timer} style={{ animationDuration: `${Math.max(1, (state.hand.deadlineAt - state.serverTime) / 1000)}s` }} /> : null}
                <div><span>{player.name}{player.isBot || !player.connected ? <em>{player.isBot ? copy("БОТ") : copy("ОТОШЁЛ")}</em> : null}</span><strong key={player.stack} className={styles.stack}>{unit} {player.stack.toLocaleString()}</strong></div>
              </div>
              <div className={styles.hole}>{player.hole.map((card, index) => <Card key={`${state.hand?.id ?? "waiting"}-${index}`} card={card} small={player.id !== state.viewerId} deal delay={index * 85} highlighted={player.id === state.viewerId && hand.cards.has(card ?? "")} />)}</div>
              {state.hand?.street === "complete" && isWinner ? <span key={`${state.hand.id}-${player.id}`} className={styles.winAmount}>+{unit} {state.hand.winners.filter(winner => winner.playerId === player.id).reduce((sum, winner) => sum + winner.amount, 0).toLocaleString()}</span> : null}
              {player.lastAction ? <span key={`${state.hand?.id}-${player.lastAction}-${player.bet}-${player.committed}`} className={styles.action}>{copy(player.lastAction)}</span> : null}
              {player.sittingOut ? <span className={styles.sitting}>{copy("Пропускает")}</span> : null}
              <BetAmount unit={unit} key={`${state.hand?.id}-${state.hand?.street}-${player.bet}`} amount={state.hand?.street === "complete" ? 0 : player.bet} />
              {state.hand?.dealerSeat === player.seat ? <span key={state.hand.id} className={styles.button}>D</span> : null}
            </div>
          );
        })}
        {openSeats.map((seat) => <div key={`open-${seat}`} className={`${styles.openSeat} ${POSITIONS[relative(seat)]}`}>{copy("Свободно")}</div>)}
      </div>
    </section>
  );
}
