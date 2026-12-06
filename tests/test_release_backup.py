import json
import os
import sqlite3

import pytest

from community_bot.database import Database
from community_bot.release_backup import (
    REQUEST_VARIABLE,
    verify_city_profile_backup,
    verify_profile_links_backup,
    verify_requested_release_backup,
    verify_widget_notification_backup,
)


async def database(tmp_path):
    db = Database(tmp_path / "source.sqlite3")
    await db.initialize()
    await db.ensure_user(7, telegram_name="Анна")
    await db.add_cookies(7, 123, "test")
    await db.execute("UPDATE users SET cookie_debt = 17 WHERE user_id = 7")
    # Exercise the upgrade from the actual pre-release table layout.
    await db.execute("DROP TABLE wallet_intents")
    return db


async def test_backup_gate_without_request_does_not_create_or_open_database(tmp_path, monkeypatch):
    monkeypatch.delenv(REQUEST_VARIABLE, raising=False)
    db = Database(tmp_path / "missing.sqlite3")
    assert not await verify_requested_release_backup(db)
    assert not db.path.exists()


async def test_backup_restores_wal_and_checks_upgrade_without_mutating_live_data(tmp_path, monkeypatch):
    db = await database(tmp_path)
    monkeypatch.setenv(REQUEST_VARIABLE, "nora-release-17-test")
    async with db.connect() as active:
        await active.execute("UPDATE users SET cookies = 456 WHERE user_id = 7")
        await active.commit()
        assert await verify_requested_release_backup(db)
    user = await db.get_user(7)
    assert (user["cookies"], user["cookie_debt"]) == (456, 17)
    assert await db.fetchone("SELECT name FROM sqlite_master WHERE name = 'wallet_intents'") is None
    assert (await db.fetchone("SELECT COUNT(*) AS count FROM users"))["count"] == 1
    backup = tmp_path / ".nora-backups" / "before-nora-release-17-test.sqlite3"
    if os.name != "nt":
        assert backup.stat().st_mode & 0o777 == 0o600
        assert backup.parent.stat().st_mode & 0o777 == 0o700
    report = json.loads(backup.with_suffix(".verified.json").read_text())
    assert report["integrity_ok"] and report["balances_preserved"] and report["replay_blocked"]
    assert not list(backup.parent.glob("restore-check-*"))


async def test_success_marker_preserves_original_recovery_point_on_restart(tmp_path, monkeypatch):
    db = await database(tmp_path)
    monkeypatch.setenv(REQUEST_VARIABLE, "nora-release-17-test")
    assert await verify_requested_release_backup(db)
    await db.add_cookies(7, 50, "later")
    assert not await verify_requested_release_backup(db)
    with sqlite3.connect(tmp_path / ".nora-backups" / "before-nora-release-17-test.sqlite3") as backup:
        assert backup.execute("SELECT cookies FROM users WHERE user_id = 7").fetchone()[0] == 123
    assert (await db.get_user(7))["cookies"] == 173


async def test_restore_failure_never_marks_success_or_changes_live_data(tmp_path, monkeypatch):
    db = await database(tmp_path)
    monkeypatch.setenv(REQUEST_VARIABLE, "nora-release-17-test")

    async def fail(*_args):
        raise RuntimeError("simulated restore failure")

    monkeypatch.setattr("community_bot.release_backup._verify_restored_copy", fail)
    with pytest.raises(RuntimeError, match="simulated"):
        await verify_requested_release_backup(db)
    assert (await db.get_user(7))["cookies"] == 123
    assert not list((tmp_path / ".nora-backups").glob("*.verified.json"))


async def test_missing_production_database_blocks_release_instead_of_creating_empty_database(tmp_path, monkeypatch):
    monkeypatch.setenv(REQUEST_VARIABLE, "nora-release-17-test")
    db = Database(tmp_path / "missing.sqlite3")
    with pytest.raises(RuntimeError, match="existing database"):
        await verify_requested_release_backup(db)
    assert not db.path.exists()


async def test_widget_release_preserves_existing_sqlite_before_adding_table(tmp_path, monkeypatch):
    monkeypatch.delenv(REQUEST_VARIABLE, raising=False)
    db = await database(tmp_path)
    await db.execute("DROP TABLE widget_notifications")
    assert await verify_widget_notification_backup(db)
    assert await db.fetchone("SELECT name FROM sqlite_master WHERE name='widget_notifications'") is None
    backup_dir = tmp_path / ".nora-backups"
    report = json.loads((backup_dir / "before-widget-notifications-v1.verified.json").read_text())
    assert report["integrity_ok"] and report["ledger_preserved"]
    assert not await verify_widget_notification_backup(db)
    await db.initialize()
    assert (await db.get_user(7))["cookies"] == 123
    assert not await verify_widget_notification_backup(db)


async def test_widget_release_skips_new_installation(tmp_path):
    db = Database(tmp_path / "new.sqlite3")
    assert not await verify_widget_notification_backup(db)
    assert not db.path.exists()
    await db.initialize()
    assert not await verify_widget_notification_backup(db)
    assert not (tmp_path / ".nora-backups").exists()



async def test_city_migration_verifies_recovery_before_schema_change(tmp_path):
    db = await database(tmp_path)
    await db.execute("ALTER TABLE users DROP COLUMN city")
    assert await verify_city_profile_backup(db)
    backup = tmp_path / ".nora-backups" / "before-city-profile-20261121.sqlite3"
    report = backup.with_suffix(".verified.json")
    assert backup.is_file() and report.is_file()
    assert json.loads(report.read_text())["integrity_ok"]
    cols = {row["name"] for row in await db.fetchall("PRAGMA table_info(users)")}
    assert "city" not in cols
    await db.initialize()
    assert "city" in {row["name"] for row in await db.fetchall("PRAGMA table_info(users)")}
    assert not await verify_city_profile_backup(db)
    assert (await db.get_user(7))["cookies"] == 123


async def test_profile_link_migration_preserves_recoverable_copy_of_old_schema(tmp_path):
    db = await database(tmp_path)
    await db.update_profile(7, "tg_channel_url", "@old_channel")
    await db.execute("ALTER TABLE users DROP COLUMN twitch_url")
    await db.execute("ALTER TABLE profile_tgk_prompts DROP COLUMN platform")
    assert await verify_profile_links_backup(db)

    backup = tmp_path / ".nora-backups" / "before-profile-links-20261206.sqlite3"
    assert json.loads(backup.with_suffix(".verified.json").read_text())["integrity_ok"]
    with sqlite3.connect(backup) as copy:
        assert copy.execute("SELECT tg_channel_url FROM users WHERE user_id = 7").fetchone() == (
            "https://t.me/old_channel",
        )
        assert "twitch_url" not in {row[1] for row in copy.execute("PRAGMA table_info(users)")}
    assert "twitch_url" not in {row["name"] for row in await db.fetchall("PRAGMA table_info(users)")}
    await db.initialize()
    assert (await db.get_user(7))["tg_channel_url"] == "https://t.me/old_channel"
    assert not await verify_profile_links_backup(db)
