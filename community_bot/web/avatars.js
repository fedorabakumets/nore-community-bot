'use strict';

window.NoraAvatars = (() => {
  const selector = 'img[data-avatar-media],video[data-avatar-media]';
  const watched = new Set();
  const visible = new WeakSet();
  const playback = new WeakMap();
  const failed = new WeakMap();
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!target.isConnected) continue;
      if (isIntersecting) {
        visible.add(target);
        target.play().catch(() => {});
      } else {
        visible.delete(target);
        if (!target.paused) target.pause();
      }
    }
  });

  function fromBlob(blob, etag = null) {
    return {url: URL.createObjectURL(blob), video: blob.type === 'video/mp4', etag};
  }

  function element(media, scope, alt = '') {
    if (!media.video) {
      const image = new Image();
      image.alt = alt;
      image.decoding = 'async';
      image.src = media.url;
      return image;
    }
    const video = document.createElement('video');
    video.defaultMuted = video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (alt) video.setAttribute('aria-label', alt);
    else video.setAttribute('aria-hidden', 'true');
    const positions = playback.get(media) || new Map();
    playback.set(media, positions);
    const previous = scope && positions.get(scope);
    const plays = scope === 'profile' || scope === 'profile-viewer' ? 3 : 1;
    let completed = previous?.completed || 0;
    if (previous?.ended) {
      video.addEventListener('loadedmetadata', () => {
        video.currentTime = Math.max(0, video.duration - 1 / 48);
      }, {once: true});
    } else {
      video.addEventListener('loadedmetadata', () => {
        if (!video.isConnected) return;
        if (previous) video.currentTime = Math.min(previous.time, video.duration);
        watched.add(video);
        observer.observe(video);
      }, {once: true});
      if (scope) {
        video.addEventListener('timeupdate', () => {
          if (video.isConnected && !positions.get(scope)?.ended) {
            positions.set(scope, {time: video.currentTime, completed});
          }
        });
      }
      video.addEventListener('ended', () => {
        if (!video.isConnected || ++completed > plays) return;
        if (completed < plays) {
          video.currentTime = 0;
          if (scope) positions.set(scope, {time: 0, completed});
          if (visible.has(video)) video.play().catch(() => {});
          return;
        }
        if (scope) positions.set(scope, {ended: true});
        observer.unobserve(video);
        visible.delete(video);
        watched.delete(video);
      });
    }
    video.src = media.url;
    return video;
  }

  function clear(node) {
    node.querySelector(selector)?.remove();
  }

  function paint(node, media, scope, {mini = false, alt = ''} = {}) {
    const old = node.querySelector(selector);
    if (old?.src === media.url || failed.get(node) === media) return;
    const fallback = old?.dataset.avatarFallback ?? node.textContent;
    const next = element(media, scope, alt);
    next.dataset.avatarMedia = '';
    next.dataset.avatarFallback = fallback;
    next.addEventListener('error', () => {
      failed.set(node, media);
      if (next.parentNode !== node) return;
      if (mini) next.remove();
      else node.textContent = fallback;
    }, {once: true});
    if (mini) {
      old?.remove();
      next.dataset.miniAvatar = '';
      node.prepend(next);
    } else {
      node.replaceChildren(next);
    }
  }

  new MutationObserver(() => {
    for (const video of watched) {
      if (video.isConnected) continue;
      video.pause();
      observer.unobserve(video);
      watched.delete(video);
    }
  }).observe(document.body, {childList: true, subtree: true});

  return {selector, fromBlob, element, paint, clear};
})();

// Authenticated previews are shared by all lists and refreshed without restarting a clip.
(() => {
  const cache = new Map(), pending = new Set();
  let active = 0, timer;
  const nodesFor = id => document.querySelectorAll(`[data-person-avatar="${id}"]`);
  function paint(node, media) {
    const surface = node.closest('[data-avatar-surface]')?.dataset.avatarSurface
      || (node.closest('.friend-row') ? 'friends' : node.closest('[id]')?.id || 'list');
    NoraAvatars.paint(node, media, surface, {mini: true});
  }
  function clear(id) {
    const old = cache.get(id);
    if (old?.media) URL.revokeObjectURL(old.media.url);
    cache.delete(id);
    nodesFor(id).forEach(NoraAvatars.clear);
  }
  async function load(id) {
    active++;
    pending.add(id);
    const current = cache.get(id)?.media;
    try {
      const headers = {Authorization: 'tma ' + auth};
      if (current?.etag) headers['If-None-Match'] = current.etag;
      const response = await fetch('/api/people/' + id + '/avatar?size=thumb', {headers});
      if (response.status === 304 && current) {
        cache.set(id, {media: current, until: Date.now() + 60000});
      } else if (response.ok) {
        const media = NoraAvatars.fromBlob(await response.blob(), response.headers.get('ETag'));
        clear(id);
        cache.set(id, {media, until: Date.now() + 60000});
      } else {
        clear(id);
        cache.set(id, {until: Date.now() + 30000});
      }
    } catch {
      clear(id);
      cache.set(id, {until: Date.now() + 10000});
    } finally {
      active--;
      pending.delete(id);
      schedule();
    }
  }
  function hydrate() {
    if (typeof auth === 'undefined' || !auth || document.hidden) return;
    const nodes = document.querySelectorAll('[data-person-avatar]');
    const nearby = new Set();
    for (const node of nodes) {
      const id = node.dataset.personAvatar;
      if (!/^\d+$/.test(id)) continue;
      if (node.hasAttribute('data-avatar-unavailable')) {
        NoraAvatars.clear(node);
        continue;
      }
      const rect = node.getBoundingClientRect();
      if (!rect.height || rect.bottom < -160 || rect.top > innerHeight + 160) continue;
      nearby.add(id);
      const hit = cache.get(id);
      if (hit?.until > Date.now()) {
        if (hit.media) paint(node, hit.media);
      } else if (active < 4 && !pending.has(id)) {
        load(id);
      }
    }
    if (cache.size > 200) {
      for (const id of cache.keys()) {
        if (cache.size <= 200) break;
        if (!nearby.has(id) && !pending.has(id)) clear(id);
      }
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(hydrate, 30);
  }
  new MutationObserver(schedule).observe(document.body, {childList: true, subtree: true});
  setInterval(schedule, 15000);
  document.addEventListener('scroll', schedule, {capture: true, passive: true});
  document.addEventListener('toggle', schedule, true);
  document.addEventListener('visibilitychange', schedule);
  schedule();
})();
