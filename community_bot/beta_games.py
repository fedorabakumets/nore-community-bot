"""Authorization for closed game alphas."""
from aiohttp import web

from community_bot.helpers import has_permission
from community_bot.permissions import PERM_DICE_ACCESS


async def allowed(db, settings, uid: int) -> bool:
    return await has_permission(db, settings, uid, PERM_DICE_ACCESS)


async def dice_access(request):
    if not await allowed(request.app["db"], request.app["settings"], int(request["actor"]["id"])):
        return web.json_response({"error": "SOON"}, status=403)
    return web.json_response({"allowed": True})
