"""Replace the December 5 Orpheus announcement once using the saved event."""

from __future__ import annotations

import json
import logging
import os
from datetime import UTC, datetime

from community_bot import events_api
from community_bot.december_cabin import PRODUCTION_ENVIRONMENT, PRODUCTION_SERVICE, EventRequest
from community_bot.release_backup import verify_requested_release_backup

logger = logging.getLogger(__name__)


async def run(db, settings, bot):
    if (
        os.getenv("RAILWAY_SERVICE_ID") != PRODUCTION_SERVICE
        or os.getenv("RAILWAY_ENVIRONMENT_ID") != PRODUCTION_ENVIRONMENT
        or datetime.now(UTC) >= datetime(2026, 12, 8, tzinfo=UTC)
    ):
        return
    try:
        events = await db.fetchall(
            "SELECT event_id, revision, message_id FROM studio_events WHERE chat_id=? AND status='active' "
            "AND message_id>0 AND title=? AND starts_at=? LIMIT 2",
            (settings.community_chat_id, "Рок-опера «Орфей»", "2027-02-21T16:00:00+00:00"),
        )
        if len(events) != 1:
            raise ValueError("Expected exactly one active event matching the original Orpheus announcement")
        event = events[0]
        cfg = await events_api.config(db, event["event_id"])
        if cfg.get("legacy_unpinned"):
            return
        if not cfg.get("media_id") or not cfg.get("links") or not cfg.get("poll"):
            raise ValueError("Original event cover, ticket links or poll could not be verified")
        await verify_requested_release_backup(db, request="orpheus-republish-2026-12-05")
        response = await events_api.publish(
            EventRequest(db, settings, bot, {"id": event["event_id"], "revision": event["revision"]}),
            replace_legacy=True,
        )
        message_id = json.loads(response.body)["message_id"]
        logger.info("Orpheus republished: chat=%s message=%s", settings.community_chat_id, message_id)
    except Exception:
        logger.exception("Could not republish the Orpheus announcement")
