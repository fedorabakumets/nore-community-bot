"""Private, in-memory card tables for the UNO alpha."""
from __future__ import annotations

import random
import secrets
from collections import Counter
from dataclasses import dataclass, field
from time import monotonic

from aiohttp import web

from community_bot.helpers import effective_role

UNO_ROLES = frozenset({"tester", "admin", "owner"})
COLORS = ("rose", "amber", "mint", "iris")
STICKERS = ("fox", "spark", "oof", "heart")
CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
ROOM_TTL = 1800


def player_name(user):
    return str(user.get("profile_name") or user.get("telegram_name") or "Игрок")[:32]


class TableError(Exception):
    pass


@dataclass(frozen=True)
class Card:
    id: int
    color: str
    value: str


@dataclass
class Seat:
    uid: int
    name: str
    hand: list[Card] = field(default_factory=list)
    reacted_at: float = float("-inf")


@dataclass
class Table:
    code: str
    seats: list[Seat]
    touched: float
    practice: bool = False
    phase: str = "lobby"
    deck: list[Card] = field(default_factory=list)
    pile: list[Card] = field(default_factory=list)
    color: str = ""
    turn: int = 0
    direction: int = 1
    revision: int = 0
    next_at: float = 0
    turn_id: int = 0
    winner: int | None = None
    move: dict | None = None
    reaction: dict | None = None
    reaction_id: int = 0

    def begin(self, now):
        faces = [(color, str(value)) for color in COLORS for value in range(10)]
        faces += [(color, str(value)) for color in COLORS for value in range(1, 10)]
        faces += [(color, value) for color in COLORS for value in ("skip", "reverse", "+2") for _ in range(2)]
        faces += [("", value) for value in ("wild", "+4") for _ in range(4)]
        self.deck = [Card(i, *face) for i, face in enumerate(faces)]
        random.shuffle(self.deck)
        for seat in self.seats:
            seat.hand = [self.deck.pop() for _ in range(7)]
        self.pile = [self.deck.pop(next(i for i, card in enumerate(self.deck) if card.value.isdecimal()))]
        self.color = self.pile[-1].color
        self.phase = "playing"
        self.turn = 0
        self.direction = 1
        self.winner = self.move = None
        self.revision += 1
        self.set_deadline(now)

    def set_deadline(self, now):
        self.turn_id += 1
        self.next_at = now + (0.9 if self.seats[self.turn].uid < 0 else 60)

    def deal(self, seat, count):
        for _ in range(count):
            if not self.deck:
                self.deck = self.pile[:-1]
                self.pile = self.pile[-1:]
                random.shuffle(self.deck)
            if not self.deck:
                break
            seat.hand.append(self.deck.pop())

    def legal(self, card, seat):
        if card.value == "+4":
            return not any(other.color == self.color for other in seat.hand)
        return not card.color or card.color == self.color or card.value == self.pile[-1].value

    def play(self, seat, card_id, color, called, now):
        if type(card_id) is not int:
            raise TableError("Выбери карту")
        card = next((card for card in seat.hand if card.id == card_id), None)
        if card is None or not self.legal(card, seat):
            raise TableError("Эту карту сейчас сыграть нельзя")
        if not card.color and color not in COLORS:
            raise TableError("Выбери цвет")
        seat.hand.remove(card)
        self.pile.append(card)
        self.color = card.color or color
        penalty = len(seat.hand) == 1 and not called
        self.move = {"kind": "play", "seat": self.turn, "penalty": penalty, "revision": self.revision + 1}
        if penalty:
            self.deal(seat, 2)
        if not seat.hand:
            self.phase = "finished"
            self.winner = self.turn
            self.revision += 1
            return
        steps = 1
        if card.value == "reverse":
            self.direction *= -1
            steps = 2 if len(self.seats) == 2 else 1
        elif card.value in ("skip", "+2", "+4"):
            steps = 2
            if card.value != "skip":
                self.deal(self.seats[(self.turn + self.direction) % len(self.seats)], int(card.value[1:]))
        self.advance(steps, now)

    def draw(self, seat, now):
        self.deal(seat, 1)
        self.move = {"kind": "draw", "seat": self.turn, "revision": self.revision + 1}
        self.advance(1, now)

    def advance(self, steps, now):
        self.turn = (self.turn + self.direction * steps) % len(self.seats)
        self.revision += 1
        self.set_deadline(now)

    def tick(self, now):
        if self.phase != "playing" or now < self.next_at:
            return
        seat = self.seats[self.turn]
        if seat.uid < 0:
            card = next((card for card in seat.hand if self.legal(card, seat)), None)
            if card:
                counts = Counter(other.color for other in seat.hand if other.color)
                self.play(seat, card.id, max(COLORS, key=counts.__getitem__), True, now)
                return
        self.draw(seat, now)

    def snapshot(self, uid, now, profiles):
        def face(card):
            return {"id": card.id, "color": card.color, "value": card.value}

        own = next(i for i, seat in enumerate(self.seats) if seat.uid == uid)
        hand = self.seats[own].hand
        return {
            "code": self.code, "phase": self.phase, "revision": self.revision, "practice": self.practice,
            "own": own, "host": next(i for i, seat in enumerate(self.seats) if seat.uid > 0),
            "seats": [
                {"name": player_name(profiles[seat.uid]) if seat.uid in profiles else seat.name,
                 "count": len(seat.hand), "bot": seat.uid < 0}
                for seat in self.seats
            ],
            "hand": [face(card) for card in hand], "color": self.color, "turn": self.turn,
            "turn_id": self.turn_id,
            "turn_ms": max(0, round((self.next_at - now) * 1000))
            if self.phase == "playing" and self.seats[self.turn].uid > 0 else None,
            "top": face(self.pile[-1]) if self.pile else None,
            "discard": [face(card) for card in self.pile[-10:]],
            "discard_count": len(self.pile), "deck_count": len(self.deck), "direction": self.direction,
            "playable": [card.id for card in hand if self.legal(card, self.seats[own])]
            if self.phase == "playing" and own == self.turn else [],
            "winner": self.winner, "move": self.move,
            "reaction": self.reaction if self.reaction and now - self.reaction["at"] < 4 else None,
        }


class Tables:
    def __init__(self):
        self.rooms: dict[str, Table] = {}
        self.members: dict[int, str] = {}

    def table_for(self, uid, now):
        for code, table in list(self.rooms.items()):
            if now - table.touched > ROOM_TTL:
                del self.rooms[code]
                for seat in table.seats:
                    self.members.pop(seat.uid, None)
        return self.rooms.get(self.members.get(uid, ""))

    def leave(self, table, uid, now):
        self.members.pop(uid, None)
        seat = next(seat for seat in table.seats if seat.uid == uid)
        if not any(other.uid > 0 and other.uid != uid for other in table.seats):
            del self.rooms[table.code]
            return
        if table.phase == "lobby":
            table.seats.remove(seat)
            table.reaction = None
        else:
            seat.uid = min(0, *(other.uid for other in table.seats)) - 1
            if table.phase == "playing" and table.seats[table.turn] is seat:
                table.set_deadline(now)
        table.revision += 1

    def apply(self, uid, name, body, table, now):
        action = body.get("action")
        if action in ("create", "join", "practice"):
            if action == "join":
                value = body.get("code")
                code = value.strip().upper() if isinstance(value, str) else ""
                if table:
                    if table.code != code:
                        raise TableError("Сначала выйди из текущего стола")
                    return table
                table = self.rooms.get(code)
                if table is None:
                    raise TableError("Стол с таким кодом не найден")
                if table.phase != "lobby" or len(table.seats) == 4:
                    raise TableError("За этим столом уже нет свободных мест")
                table.seats.append(Seat(uid, name))
            else:
                if table:
                    return table
                code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
                while code in self.rooms:
                    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
                table = self.rooms[code] = Table(code, [Seat(uid, name)], now)
                if action == "practice":
                    table.practice = True
                    table.seats += [Seat(-1, "Лис"), Seat(-2, "Сова"), Seat(-3, "Соня")]
                    table.begin(now)
            self.members[uid] = table.code
            return table
        # A delayed operation from another WebView must not affect a replacement table.
        if table and body.get("room_code", table.code) != table.code:
            raise TableError("Стол обновился. Попробуй ещё раз")
        if action == "leave":
            if table:
                self.leave(table, uid, now)
            return None
        if not table:
            raise TableError("Сначала открой стол")
        if action == "reaction":
            sticker = body.get("sticker")
            if sticker not in STICKERS:
                raise TableError("Такого стикера нет")
            seat_index, seat = next((i, seat) for i, seat in enumerate(table.seats) if seat.uid == uid)
            if now - seat.reacted_at >= 1.2:
                seat.reacted_at = now
                table.reaction_id += 1
                table.reaction = {"id": table.reaction_id, "sticker": sticker, "seat": seat_index, "at": now}
            return table
        if action == "start":
            if table.phase not in ("lobby", "finished") or next(s.uid for s in table.seats if s.uid > 0) != uid:
                raise TableError("Начать партию может хозяин свободного стола")
            if len(table.seats) < 2:
                raise TableError("Нужен хотя бы ещё один игрок")
            table.begin(now)
            return table
        if action not in ("play", "draw"):
            raise TableError("Неизвестный ход")
        if table.phase != "playing" or table.seats[table.turn].uid != uid:
            raise TableError("Сейчас ход другого игрока")
        if type(body.get("revision")) is not int or body["revision"] != table.revision:
            raise TableError("Стол обновился. Попробуй ещё раз")
        seat = table.seats[table.turn]
        if action == "draw":
            table.draw(seat, now)
        else:
            table.play(seat, body.get("card"), body.get("color"), body.get("called") is True, now)
        return table


TABLES = web.AppKey("uno_tables", Tables)


async def handle(request):
    uid = request["actor"]["id"]
    db, settings = request.app["db"], request.app["settings"]
    if await effective_role(db, settings, uid) not in UNO_ROLES:
        return web.json_response({"error": "SOON"}, status=403)
    body = None
    if request.method == "POST":
        body = await request.json()
        if not isinstance(body, dict):
            return web.json_response({"error": "Проверь данные запроса"}, status=400)
    tables = request.app[TABLES]
    table = tables.table_for(uid, monotonic())
    # One database read for the caller's wallet and the table's display names.
    # Joining clients always get their own account, even before taking a seat.
    if table is None and body and body.get("action") == "join":
        code = body.get("code")
        table = tables.rooms.get(code.strip().upper()) if isinstance(code, str) else None
    ids = {uid}
    if table:
        ids.update(seat.uid for seat in table.seats if seat.uid > 0)
    placeholders = ", ".join("?" for _ in ids)
    profiles = {row["user_id"]: row for row in await db.fetchall(
        f"SELECT user_id, profile_name, telegram_name, cookies FROM users WHERE user_id IN ({placeholders})",
        tuple(ids),
    )}
    user = profiles.get(uid, {})
    now = monotonic()
    table = tables.table_for(uid, now)
    if table:
        table.tick(now)
    try:
        if body is not None:
            table = tables.apply(uid, player_name(user), body, table, now)
    except TableError as error:
        return web.json_response({"error": str(error)}, status=409)
    if table:
        table.touched = now
    return web.json_response({
        "room": table.snapshot(uid, now, profiles) if table else None,
        "account": {"name": player_name(user), "cookies": user.get("cookies", 0)},
    })


def register(app):
    app[TABLES] = Tables()
    app.router.add_get("/api/uno", handle)
    app.router.add_post("/api/uno", handle)
