import asyncio
import threading
import time
from contextlib import asynccontextmanager
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from PIL import Image

from community_bot.media_cache import MediaImages
from community_bot.miniapp import normalized_photo, normalized_profile_photo


def photo():
    output = BytesIO()
    with Image.new('RGB', (200, 100), 'red') as image:
        image.save(output, 'JPEG')
    return output.getvalue()


async def test_s3_hit_skips_telegram_and_decoder_and_thumb_has_separate_key(monkeypatch):
    raw = photo()
    bot = SimpleNamespace(download=AsyncMock())
    service = MediaImages(bot)
    service.config = dict.fromkeys(service.config, 'configured')
    objects = {}
    def download(file_id, destination):
        destination.write(raw)
    bot.download.side_effect = download
    monkeypatch.setattr(service, '_get', AsyncMock(side_effect=objects.get))
    monkeypatch.setattr(service, '_put', AsyncMock(side_effect=objects.__setitem__))
    full = await service.photo('private-telegram-id')
    assert await service.photo('private-telegram-id') == full
    assert bot.download.await_count == 1
    thumb = await service.photo('private-telegram-id', thumb=True)
    assert Image.open(BytesIO(thumb)).size == (96, 48)
    assert len(objects) == 2
    assert all('private-telegram-id' not in key for key in objects)


async def test_storage_outage_falls_back_and_has_cooldown(monkeypatch, caplog):
    raw = photo()
    async def download(file_id, destination):
        destination.write(raw)
    service = MediaImages(SimpleNamespace(download=download))
    service.config = dict.fromkeys(service.config, 'secret-not-for-logs')
    calls = []
    async def unavailable(key):
        calls.append(key)
        raise OSError('secret-not-for-logs')
    monkeypatch.setattr(service, '_get', unavailable)
    assert await service.photo('first')
    assert await service.photo('second')
    assert len(calls) == 1
    assert 'secret-not-for-logs' not in caplog.text


async def test_parallel_decoders_are_serialized(monkeypatch):
    from community_bot import miniapp

    service = MediaImages(None)
    active = 0
    peak = 0
    lock = threading.Lock()
    def decode(raw):
        nonlocal active, peak
        with lock:
            active += 1
            peak = max(peak, active)
        time.sleep(.02)
        with lock:
            active -= 1
        return raw
    monkeypatch.setattr(miniapp, 'normalized_photo', decode)
    assert await asyncio.gather(*(service.normalize(b'image') for _ in range(5))) == [b'image'] * 5
    assert peak == 1


def test_large_jpeg_is_reduced_and_exif_orientation_preserved():
    output = BytesIO()
    with Image.new('RGB', (4000, 2000), 'blue') as image:
        exif = Image.Exif()
        exif[274] = 6
        image.save(output, 'JPEG', exif=exif)
    result = normalized_photo(output.getvalue())
    with Image.open(BytesIO(result)) as image:
        assert image.size == (800, 1600)
        assert image.mode == 'RGB'


@pytest.mark.parametrize('format', ['JPEG', 'HEIF', 'AVIF', 'GIF', 'BMP', 'TIFF', 'WEBP'])
def test_profile_photo_accepts_camera_and_export_formats(format):
    source = BytesIO()
    with Image.new('RGB', (2100, 96), '#ce120d') as image:
        if format == 'HEIF':
            from pillow_heif import from_pillow

            from_pillow(image).save(source)
        else:
            image.save(source, format=format)
    source.seek(0)
    with Image.open(BytesIO(normalized_profile_photo(source))) as photo:
        assert photo.format == 'JPEG'
        assert photo.size == (1600, 80)  # The narrow panorama fits Telegram's display limits.
        assert photo.getpixel((800, 40))[0] > 170


async def test_s3_signed_requests_and_response_limit():
    service = MediaImages(None)
    service.config = dict(ENDPOINT='https://storage.example.test', BUCKET='test-bucket', REGION='auto',
                          ACCESS_KEY_ID='test-access', SECRET_ACCESS_KEY='test-secret')
    content = SimpleNamespace(readexactly=AsyncMock(side_effect=asyncio.IncompleteReadError(b'cached', 6)))
    replies = [
        SimpleNamespace(status=404),
        SimpleNamespace(status=200, content_length=6, content=content),
        SimpleNamespace(status=200, content_length=6 * 1024 * 1024),
        SimpleNamespace(status=200),
    ]
    calls = []

    @asynccontextmanager
    async def request(method, url, *, data, headers, allow_redirects):
        assert not allow_redirects
        assert headers['Authorization'].startswith('AWS4-HMAC-SHA256 Credential=test-access/')
        assert '/auto/s3/aws4_request' in headers['Authorization']
        assert 'X-Amz-Content-SHA256' in headers
        calls.append((method, str(url), data, headers.get('Content-Type')))
        yield replies.pop(0)

    service.session = SimpleNamespace(request=request, close=AsyncMock())
    assert await service._get('images/v1/missing.jpg') is None
    assert await service._get('images/v1/image.jpg') == b'cached'
    assert await service._get('images/v1/oversize.jpg') is None
    await service._put('images/v1/image.jpg', b'jpeg')
    assert calls == [
        ('GET', 'https://test-bucket.storage.example.test/images/v1/missing.jpg', None, None),
        ('GET', 'https://test-bucket.storage.example.test/images/v1/image.jpg', None, None),
        ('GET', 'https://test-bucket.storage.example.test/images/v1/oversize.jpg', None, None),
        ('PUT', 'https://test-bucket.storage.example.test/images/v1/image.jpg', b'jpeg', 'image/jpeg'),
    ]
    content.readexactly.assert_awaited_once_with(5 * 1024 * 1024 + 1)
    await service.close()
    service.session.close.assert_awaited_once()


async def test_cancellation_waits_for_decoder_before_releasing_slot(monkeypatch):
    from community_bot import miniapp

    started, finish = threading.Event(), threading.Event()
    def decode(raw):
        started.set()
        finish.wait(timeout=2)
        return raw
    monkeypatch.setattr(miniapp, 'normalized_profile_photo', decode)
    service = MediaImages(None)
    task = asyncio.create_task(service.normalize(b'image', profile=True))
    assert await asyncio.to_thread(started.wait, 2)
    task.cancel()
    await asyncio.sleep(.01)
    assert service.gate.locked()
    finish.set()
    try:
        await task
    except asyncio.CancelledError:
        pass
    assert not service.gate.locked()
