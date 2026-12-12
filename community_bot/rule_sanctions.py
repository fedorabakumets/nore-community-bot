"""Sanctions for the numbered community rules, independent of manual warnings."""
from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass
from datetime import timedelta

from community_bot.database import Database

WARNING_DAYS = 12
WARNING_SECONDS = timedelta(days=WARNING_DAYS).total_seconds()
MAX_BAN_DAYS = 366


@dataclass(frozen=True)
class Sanction:
    kind: str
    days: int = 0
    warning_count: int = 1

    @property
    def label(self) -> str:
        if self.kind == "ban":
            return f"Бан на {self.days} сут." if self.days else "Бессрочный бан"
        warning = "предупреждение" if self.warning_count == 1 else (
            f"{self.warning_count} предупреждения" if 2 <= self.warning_count <= 4
            else f"{self.warning_count} предупреждений"
        )
        if self.kind == "mute":
            return f"Мут на {self.days} сут. и {warning}"
        return warning.capitalize()

    @property
    def severity(self) -> tuple[int, int]:
        if self.kind == "ban":
            return 2, self.days or MAX_BAN_DAYS + 1
        return int(self.kind == "mute"), self.days


WARN = Sanction("warn")
MUTE = Sanction("mute", 1)
BAN_2 = Sanction("ban", 2)
BAN_6 = Sanction("ban", 6)
FOREVER = Sanction("ban")
INSULT = (WARN, MUTE, BAN_6)
AGGRESSION = (MUTE, MUTE, BAN_6)


@dataclass(frozen=True)
class Rule:
    codes: tuple[str, ...]
    title: str
    steps: tuple[Sanction, ...]
    after_ban: tuple[Sanction, ...] = ()
    private_without_mute: bool = False

    @property
    def family(self) -> str:
        return self.codes[0]

    @property
    def public_line(self) -> str:
        line = f"☛ Санкция за {', '.join(self.codes)}: " + " → ".join(step.label.lower() for step in self.steps)
        if self.after_ban:
            line += "; после бана по этим пунктам: " + " → ".join(step.label.lower() for step in self.after_ban)
        if self.private_without_mute:
            line += "; в связанных личных сообщениях вместо мута с предупреждением выдаётся предупреждение"
        return line + "."


RULES = (
    Rule(("2.1.1", "2.1.2", "2.1.3"), "Оскорбления и травля", INSULT),
    Rule(("2.1.4",), "Неспровоцированная агрессия", AGGRESSION),
    Rule(("2.1.5",), "Угрозы насилием", (Sanction("ban", 30),), (FOREVER,)),
    Rule(("2.2.1",), "Флуд", INSULT),
    Rule(("2.2.2", "2.2.2.а", "2.2.2.б", "2.2.2.в"), "Рассылки и реклама", (WARN, MUTE, FOREVER), (WARN, FOREVER)),
    Rule(("2.3.1", "2.3.2", "2.3.3", "2.3.4"), "Запрещённые материалы", AGGRESSION, (MUTE, FOREVER), True),
    Rule(("2.4.1",), "Имперсонация", AGGRESSION),
    Rule(("2.4.2",), "Обман с использованием чужого имени или образа", (MUTE, MUTE, FOREVER)),
    Rule(("2.4.3",), "Заведомо ложные сведения", (MUTE, MUTE, BAN_2)),
    Rule(("2.4.4",), "Ненамеренное распространение вредоносных материалов", (MUTE, BAN_2), (FOREVER,)),
    Rule(("2.4.5",), "Намеренное распространение вредоносных материалов", (FOREVER,)),
    Rule(("2.5.1", "2.5.2", "2.5.3"), "Нарушение конфиденциальности", (BAN_6,), (FOREVER,)),
    Rule(("2.7.1", "2.7.2", "2.7.3", "2.7.4"), "Злоупотребления в играх и экономике", (WARN,)),
)
BY_CODE = {code: rule for rule in RULES for code in rule.codes}


def parse_codes(args: list[str]) -> tuple[tuple[str, ...], bool]:
    tokens = re.split(r"[\s,;]+", " ".join(args).casefold().strip())
    private = tokens[-1] == "лс"
    codes = tuple(dict.fromkeys(token.rstrip(".") for token in (tokens[:-1] if private else tokens) if token))
    if not codes:
        raise ValueError("Укажите коды из «Нора правила». Пример: Нора нарушение 2.1.1 2.2.1.")
    for code in codes:
        if code not in BY_CODE:
            raise ValueError(f"Код «{code[:32]}» недоступен. Сверьте номер пункта в «Нора правила».")
    if private and not any(BY_CODE[code].private_without_mute for code in codes):
        raise ValueError("Пометка «лс» применяется к пунктам 2.3.1–2.3.4.")
    return codes, private


@dataclass(frozen=True)
class Decision:
    sanction: Sanction
    warned: tuple[str, ...] = ()
    banned: tuple[str, ...] = ()


@dataclass(frozen=True)
class Case:
    audit_id: int
    created: float
    codes: tuple[str, ...]
    days: int
    warned: tuple[str, ...]
    banned: tuple[str, ...]
    voided: bool = False
    stacked: bool = False


def active_warnings(history: list[Case], now: float) -> list[Case]:
    return [case for case in history if not case.voided and case.warned and now - case.created < WARNING_SECONDS]


def decide(codes: tuple[str, ...], private: bool, history: list[Case], now: float) -> Decision:
    bans = [case for case in history if not case.voided and case.banned]
    warnings = active_warnings(history, now)
    candidates: dict[str, Sanction] = {}
    special_repeat = False
    for rule in dict.fromkeys(BY_CODE[code] for code in codes):
        last_ban = max((case.audit_id for case in bans if rule.family in case.banned), default=0)
        repeats = sum(rule.family in case.warned and case.audit_id > last_ban for case in warnings)
        steps = rule.after_ban if last_ban and rule.after_ban else rule.steps
        special_repeat |= bool((last_ban and rule.after_ban) or (repeats and len(steps) > 1))
        sanction = steps[min(repeats, len(steps) - 1)]
        if private and rule.private_without_mute and sanction.kind == "mute":
            sanction = WARN
        candidates[rule.family] = sanction

    primary = max(sorted(candidates), key=lambda family: candidates[family].severity)
    families = (primary, *(family for family in candidates if family != primary))
    # Each rule family contributes once, regardless of repeated or related codes.
    total_days = sum(step.days for step in candidates.values())
    ban_families = tuple(family for family, step in candidates.items() if step.kind == "ban")
    if ban_families:
        permanent = any(step.kind == "ban" and not step.days for step in candidates.values())
        sanction = FOREVER if permanent or total_days > MAX_BAN_DAYS else Sanction("ban", total_days)
        return Decision(sanction, banned=ban_families)

    last_ban = max((case.audit_id for case in bans), default=0)
    # Legacy rulings counted once for general recidivism; don't retroactively increase them.
    active_families = {
        family for case in warnings if case.audit_id > last_ban
        for family in (case.warned if case.stacked else case.warned[:1])
    }
    if not special_repeat and len(active_families | set(families)) >= 3:
        longest = max((case.days for case in bans), default=0)
        days = longest + 2 + total_days
        return Decision(Sanction("ban", days) if days <= MAX_BAN_DAYS else FOREVER, banned=("2.6",))
    return Decision(
        Sanction("mute" if total_days else "warn", total_days, len(families)),
        warned=families,
    )


def case_prefix(target_id: int) -> str:
    return f"rule_case:{target_id}:"


async def case_history(db: Database, target_id: int) -> dict[str, Case]:
    rows = await db.fetchall(
        """SELECT key, value, EXISTS(
               SELECT 1 FROM admin_audit_log
               WHERE action='rule_void' AND target=?
                 AND details=CAST(json_extract(value, '$.audit_id') AS TEXT)
           ) AS voided
           FROM bot_state WHERE key GLOB ?""",
        (str(target_id), case_prefix(target_id) + "*"),
    )
    return {row["key"]: Case(**(json.loads(row["value"]) | {"voided": bool(row["voided"])})) for row in rows}


async def record_case(db: Database, key: str, case: Case, action: str, details: str) -> None:
    async with db.connect() as conn:
        await conn.execute(
            "UPDATE admin_audit_log SET action=?, details=?, status='green' WHERE id=?",
            (action, details, case.audit_id),
        )
        await conn.execute("INSERT INTO bot_state(key, value) VALUES (?, ?)", (key, json.dumps(asdict(case)),))
        await conn.commit()
