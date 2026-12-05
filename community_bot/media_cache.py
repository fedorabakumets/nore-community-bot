"""Private profile photos and cached Telegram image derivatives."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import time
from io import BytesIO

import aiohttp
from aiogram.types import BufferedInputFile
from yarl import URL

from community_bot.database import PROFILE_PHOTO_PREFIX

logger = logging.getLogger(__name__)
MAX_IMAGE = 5 * 1024 * 1024


async def _thread(operation, *args):
    task = asyncio.create_task(asyncio.to_thread(operation, *args))
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        # A cancelled HTTP request must not release the decoder slot while its thread runs.
        try:
            await task
        finally:
            raise


class MediaImages:
    def __init__(self, bot, db=None):
        self.bot = bot
        self.db = db
        self.gate = asyncio.Lock()
        self.session: aiohttp.ClientSession | None = None
        self.retry_after = 0.0
        self.config = {name: os.getenv('MEDIA_S3_' + name, '').strip() for name in (
            'ENDPOINT', 'BUCKET', 'REGION', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY',
        )}

    def _request(self, method, key, raw=None):
        from botocore.auth import S3SigV4Auth
        from botocore.awsrequest import AWSRequest
        from botocore.credentials import Credentials

        endpoint = URL(self.config['ENDPOINT'])
        url = endpoint.with_host(f"{self.config['BUCKET']}.{endpoint.host}").joinpath(key)
        headers = {'Content-Type': 'image/jpeg'} if raw is not None else {}
        request = AWSRequest(method=method, url=str(url), data=raw, headers=headers)
        credentials = Credentials(self.config['ACCESS_KEY_ID'], self.config['SECRET_ACCESS_KEY'])
        S3SigV4Auth(credentials, 's3', self.config['REGION']).add_auth(request)
        if self.session is None:
            self.session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(connect=2, sock_read=3),
                auto_decompress=False,
            )
        return self.session.request(
            method, url, data=raw, headers=dict(request.headers), allow_redirects=False,
        )

    async def _get(self, key):
        async with self._request('GET', key) as response:
            if response.status == 404:
                return None
            if response.status != 200:
                raise OSError(f'Media S3 returned HTTP {response.status}')
            if response.content_length is not None and response.content_length > MAX_IMAGE:
                return None
            try:
                await response.content.readexactly(MAX_IMAGE + 1)
            except asyncio.IncompleteReadError as error:
                # EOF before the limit is a cache hit.
                return error.partial
            return None

    async def _put(self, key, raw):
        async with self._request('PUT', key, raw) as response:
            if not 200 <= response.status < 300:
                raise OSError(f'Media S3 returned HTTP {response.status}')

    async def _storage(self, operation, *args):
        if not all(self.config.values()) or time.monotonic() < self.retry_after:
            return None
        try:
            return await operation(*args)
        except Exception:
            self.retry_after = time.monotonic() + 60
            logger.warning('Media S3 unavailable; using Telegram for 60 seconds')
            return None

    async def avatar(self, file_id, *, thumb=False):
        if not file_id.startswith(PROFILE_PHOTO_PREFIX):
            return await self.photo(file_id, thumb=thumb)

        raw = await self.db.stored_profile_photo(file_id)
        if raw is None:
            raise ValueError('Фото профиля отсутствует')
        if thumb:
            from community_bot.social_profiles import thumbnail

            async with self.gate:
                return await _thread(thumbnail, raw)
        return raw

    async def photo(self, file_id, *, thumb=False):
        from community_bot.miniapp import normalized_photo

        key = 'images/v1/' + hashlib.sha256(file_id.encode()).hexdigest() + ('-thumb' if thumb else '') + '.jpg'
        # Bound downloads and image decoders, and recheck S3 after waiting for another request.
        async with self.gate:
            raw = await self._storage(self._get, key)
            if raw is not None:
                return raw
            if self.bot is None:
                raise ValueError('Фото из Telegram недоступно')
            output = BytesIO()
            await self.bot.download(file_id, destination=output)
            raw = await _thread(normalized_photo, output.getvalue())
            if thumb:
                from community_bot.social_profiles import thumbnail

                raw = await _thread(thumbnail, raw)
            await self._storage(self._put, key, raw)
            return raw

    async def normalize(self, source, *, profile=False):
        from community_bot.miniapp import normalized_photo, normalized_profile_photo

        decoder = normalized_profile_photo if profile else normalized_photo
        async with self.gate:
            return await _thread(decoder, source)

    async def close(self):
        if self.session is not None:
            await self.session.close()


def images(request):
    return request.app.get('media_images') or MediaImages(request.app.get('bot'), request.app.get('db'))


async def profile_photo_input(db, file_id: str) -> str | BufferedInputFile | None:
    if not file_id.startswith(PROFILE_PHOTO_PREFIX):
        return file_id
    raw = await db.stored_profile_photo(file_id)
    return BufferedInputFile(raw, filename='nora-avatar.jpg') if raw is not None else None
