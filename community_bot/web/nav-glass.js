'use strict';

window.NoraLiquidNav = (() => {
  const margin = 20;
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

  const vertex = `
    attribute vec2 point;
    void main() { gl_Position = vec4(point, 0., 1.); }
  `;
  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D scene;
    uniform vec2 size;
    uniform vec2 density;
    uniform vec4 lens;
    uniform vec3 tint;
    uniform vec2 light;
    uniform float lift;

    // xy is the outward direction of the bevel; z is distance from its rim.
    vec3 capsule(vec2 p, vec2 halfSize) {
      float radius = halfSize.y;
      vec2 q = abs(p) - halfSize + radius;
      vec2 corner = max(q, 0.);
      float reach = length(corner);
      vec2 normal = reach > .0001 ? corner / reach : (q.x > q.y ? vec2(1.,0.) : vec2(0.,1.));
      return vec3(normal * sign(p), reach + min(max(q.x,q.y),0.) - radius);
    }

    vec3 sampleScene(vec2 p) {
      return texture2D(scene, clamp(p / size, vec2(.001), vec2(.999))).rgb;
    }

    vec3 glass(vec2 p, vec3 rim, float depth, float strength, float haze) {
      float inset = max(0., -rim.z);
      float bevel = 1. - smoothstep(0., depth, inset);
      // Bend an incident ray through a rounded face; the travel in glass
      // widens with the thickness of the face.
      vec3 normal = normalize(vec3(rim.xy * bevel * 1.65, 1.));
      vec3 ray = refract(vec3(0.,0.,-1.), normal, .68);
      vec2 offset = ray.xy / max(.3, -ray.z) * strength;
      vec2 at = p + offset;
      vec3 center = sampleScene(at);
      vec3 rgb = vec3(sampleScene(at + offset * .09).r, center.g, sampleScene(at - offset * .10).b);
      vec3 diffuse = (sampleScene(at + vec2(2.4,1.)) + sampleScene(at - vec2(2.4,1.))) * .5;
      float grain = abs(dot(center - tint, vec3(.299,.587,.114)));
      vec3 color = mix(mix(rgb,diffuse,haze), tint, .16 + .34 * smoothstep(.08,.58,grain));
      float fresnel = pow(1. - normal.z, 2.);
      float facing = dot(rim.xy, light);
      float glint = pow(max(0., facing), 3.);
      float bounce = pow(max(0., -facing), 4.) * .38;
      float edge = exp(-inset * 1.05);
      color -= vec3(.14) * bevel * (1. - glint) * smoothstep(0.,1.7,inset);
      color += vec3(.97,.98,1.) * (edge * (.13 + .50 * (glint + bounce)) + fresnel * .22);
      return color;
    }

    void main() {
      vec2 p = vec2(gl_FragCoord.x / density.x, size.y - gl_FragCoord.y / density.y);
      vec3 shell = capsule(p - size * .5, size * .5 - 20.);
      vec3 active = capsule(p - lens.xy, lens.zw);
      float seam = 9. * lift;
      float joint = max(seam - abs(shell.z - active.z), 0.);
      float join = joint * joint / max(4. * seam, .001);
      float outline = min(shell.z, active.z) - join;
      float mask = 1. - smoothstep(-.55,.55,outline);
      float lensMask = 1. - smoothstep(-1.2,.9,active.z);
      if (mask < .001) discard;
      vec3 base = glass(p, shell, 10., 26., .20);
      // A quiet internal shadow separates the moving lens from the dock.
      base *= 1. - .18 * exp(-pow(max(0.,active.z-1.) * .31,2.));
      vec2 magnified = mix(p, lens.xy, .035 + lift * .055);
      vec3 focus = glass(magnified, active, 11. + 3. * lift, 31. + 8. * lift, .13);
      float bridge = smoothstep(-.9,1.2,shell.z) * smoothstep(0.,2.8,join);
      float alpha = mask * (.67 + .24 * lensMask);
      vec3 color = mix(base, focus, max(lensMask,bridge));
      gl_FragColor = vec4(color * alpha, alpha);
    }
  `;

  // Sample only the strip visible through the dock. The DOM remains the scene;
  // this painter picks up its intersecting surfaces, images and simple text.
  function backdrop(canvas, app, wake) {
    const ctx = canvas.getContext('2d', {alpha: false});
    const images = new Map(), blocked = new WeakSet();
    const textRange = document.createRange();
    const colorProbe = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
    colorProbe.canvas.width = colorProbe.canvas.height = 1;
    let dynamic = false, region;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');

    function imageFor(url) {
      if (!/^(?:blob:|data:)/i.test(url) && new URL(url, location.href).origin !== location.origin) return null;
      if (images.has(url)) return images.get(url);
      const img = new Image();
      img.onload = wake;
      if (images.size >= 24) images.delete(images.keys().next().value);
      images.set(url, img);
      img.src = url;
      return img;
    }

    function media(img, rect, fit, position = '50% 50%') {
      if (!img || blocked.has(img)) return;
      const w = img.naturalWidth ?? img.videoWidth ?? img.width;
      const h = img.naturalHeight ?? img.videoHeight ?? img.height;
      if (!w || !h) return;
      let dw = rect.width, dh = rect.height;
      if (fit === 'cover' || fit === 'contain') {
        const scale = (fit === 'cover' ? Math.max : Math.min)(dw / w, dh / h);
        dw = w * scale; dh = h * scale;
      }
      const [x = '50%', y = '50%'] = position.split(' ');
      const offset = (space, value) => value.endsWith('%') ? space * parseFloat(value) / 100 :
        value.endsWith('px') ? parseFloat(value) : space / 2;
      ctx.drawImage(img, rect.left + offset(rect.width - dw, x), rect.top + offset(rect.height - dh, y), dw, dh);
      if (img instanceof HTMLVideoElement && !img.paused && !img.ended) dynamic = true;
    }

    function intersects(rect) {
      return rect.width && rect.height && rect.right > region.left && rect.left < region.right &&
        rect.bottom > region.top && rect.top < region.bottom;
    }

    function imageUrl(css) {
      return css.match(/url\("([^"]+)"\)|url\('([^']+)'\)|url\(([^)]+)\)/)?.slice(1).find(Boolean);
    }

    function paint(node, limit) {
      if (limit.remaining-- <= 0) return;
      const rect = node.getBoundingClientRect();
      if (!intersects(rect)) return;
      const style = getComputedStyle(node);
      if (style.visibility !== 'visible' || style.display === 'none' || +style.opacity === 0) return;
      const {left, top, width, height} = rect;
      const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2);
      const isMedia = node.matches('img,video,canvas');
      const url = imageUrl(style.backgroundImage);
      ctx.save();
      ctx.globalAlpha *= +style.opacity;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(left, top, width, height, radius);
      else ctx.rect(left, top, width, height);
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent') {
        ctx.fillStyle = style.backgroundColor;
        ctx.fill();
      }
      if (isMedia || url || style.overflowX !== 'visible' || style.overflowY !== 'visible') ctx.clip();
      if (url) media(imageFor(url), rect, style.backgroundSize, style.backgroundPosition);
      if (isMedia) {
        const src = node.currentSrc || node.src;
        if (!src || /^(?:data:|blob:)/.test(src) || new URL(src, location.href).origin === location.origin) {
          media(node, rect, style.objectFit, style.objectPosition);
        }
        if (node.matches('.nora-profile-waves.is-playing canvas')) dynamic = true;
      } else {
        for (const child of node.childNodes) {
          if (child.nodeType === Node.ELEMENT_NODE && child instanceof HTMLElement) paint(child, limit);
          if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue;
          textRange.selectNodeContents(child);
          const lines = textRange.getClientRects();
          if (lines.length !== 1 || !intersects(lines[0])) continue;
          ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          ctx.fillStyle = style.color;
          ctx.textBaseline = 'middle';
          ctx.fillText(child.textContent.trim().slice(0, 160), lines[0].left,
            lines[0].top + lines[0].height / 2, lines[0].width);
        }
      }
      ctx.restore();
    }

    return {
      draw(rect, color) {
        region = rect;
        dynamic = false;
        ctx.setTransform(canvas.width / rect.width, 0, 0, canvas.height / rect.height,
          -rect.left * canvas.width / rect.width, -rect.top * canvas.height / rect.height);
        const body = getComputedStyle(document.body);
        ctx.fillStyle = body.backgroundColor === 'rgba(0, 0, 0, 0)' ? color : body.backgroundColor;
        if (document.body.classList.contains('nora-profile-music') && app.dataset.screen === 'lk') {
          ctx.fillStyle = body.getPropertyValue('--music-profile-base').trim() || color;
        }
        ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
        const gift = document.documentElement.matches('[data-gift-theme]:not([data-nora-winter])') &&
          imageUrl(body.getPropertyValue('--gift-pattern'));
        const pattern = gift && imageFor(gift);
        if (pattern?.naturalWidth) {
          ctx.save();
          ctx.globalAlpha = .22;
          const bodyTop = document.body.getBoundingClientRect().top;
          const tile = 88;
          for (let y = rect.top - (rect.top - bodyTop) % tile; y < rect.bottom; y += tile) {
            for (let x = Math.floor(rect.left / tile) * tile; x < rect.right; x += tile) {
              ctx.drawImage(pattern, x, y, tile, tile);
            }
          }
          ctx.restore();
        }
        const limit = {remaining: 220};
        for (const layer of document.querySelectorAll('body > :is(.winter-snowfall,.nora-profile-waves)')) {
          if (layer.classList.contains('winter-snowfall') && layer.getClientRects().length && !reduced.matches) dynamic = true;
          paint(layer, limit);
        }
        const preview = document.querySelector('.nora-swipe-viewport:not([hidden])');
        if (preview) paint(preview, limit);
        paint(app, limit);
        return dynamic;
      },
      reset() {
        // A browser can mark a media canvas as tainted even with a local URL.
        // Recover once without sampling such canvases again.
        app.querySelectorAll('canvas,video').forEach(node => blocked.add(node));
        const wave = document.querySelector('.nora-profile-waves canvas');
        if (wave) blocked.add(wave);
        canvas.width = canvas.width;
      },
      tint(color) {
        colorProbe.fillStyle = color;
        colorProbe.fillRect(0, 0, 1, 1);
        return Array.from(colorProbe.getImageData(0, 0, 1, 1).data.slice(0, 3), c => c / 255);
      }
    };
  }

  function renderer(canvas, app, wake) {
    const gl = canvas.getContext('webgl', {alpha: true, antialias: false, premultipliedAlpha: true,
      depth: false, stencil: false, powerPreference: 'low-power'});
    if (!gl) return null;
    const compile = (type, src) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src); gl.compileShader(shader);
      return shader;
    };
    const vert = compile(gl.VERTEX_SHADER, vertex), frag = compile(gl.FRAGMENT_SHADER, fragment);
    const program = gl.createProgram();
    gl.attachShader(program, vert); gl.attachShader(program, frag); gl.linkProgram(program);
    gl.deleteShader(vert); gl.deleteShader(frag);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    const quad = gl.createBuffer(), texture = gl.createTexture();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(point);
    gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);

    const loc = Object.fromEntries(['size','density','lens','tint','light','lift']
      .map(key => [key, gl.getUniformLocation(program, key)]));
    const band = document.createElement('canvas'), sample = backdrop(band, app, wake);
    let rect, currentColor, allocated = false, recovered = false;
    return {
      resize(box) {
        const scale = Math.min(devicePixelRatio || 1, 1.6);
        rect = new DOMRect(box.left - margin, box.top - margin, box.width + 2 * margin, box.height + 2 * margin);
        const width = Math.ceil(rect.width * scale), height = Math.ceil(rect.height * scale);
        if (!allocated || canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          band.width = Math.ceil(rect.width * .80);
          band.height = Math.ceil(rect.height * .80);
          allocated = false;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(loc.size, rect.width, rect.height);
        gl.uniform2f(loc.density, canvas.width / rect.width, canvas.height / rect.height);
      },
      sample(color) {
        if (color !== currentColor) {
          currentColor = color;
          gl.uniform3fv(loc.tint, sample.tint(color));
        }
        const dynamic = sample.draw(rect, color);
        try {
          if (allocated) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, band);
          else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, band);
        } catch (error) {
          if (recovered) throw error;
          recovered = true;
          sample.reset();
          return this.sample(color);
        }
        allocated = true;
        return dynamic;
      },
      draw(x, y, width, height, lift, lightX) {
        gl.uniform4f(loc.lens, x + margin, y + margin, width / 2, height / 2);
        gl.uniform2f(loc.light, lightX, -Math.sqrt(1 - lightX * lightX));
        gl.uniform1f(loc.lift, lift);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      dispose() {
        gl.deleteTexture(texture);
        gl.deleteBuffer(quad);
        gl.deleteProgram(program);
      }
    };
  }

  // Closed-form underdamped spring. Retargeting keeps both position and
  // velocity, and the same step works at variable refresh rates.
  function advance(spring, target, time, frequency, damping) {
    const decay = frequency * damping;
    const speed = frequency * Math.sqrt(1 - damping * damping);
    const angle = speed * time;
    const fade = Math.exp(-decay * time);
    const offset = spring.value - target;
    const sine = (spring.velocity + decay * offset) / speed;
    const phase = offset * Math.cos(angle) + sine * Math.sin(angle);
    spring.value = target + fade * phase;
    spring.velocity = fade * (speed * (sine * Math.cos(angle) - offset * Math.sin(angle)) - decay * phase);
    if (Math.abs(spring.value - target) < .04 && Math.abs(spring.velocity) < .7) {
      spring.value = target;
      spring.velocity = 0;
      return false;
    }
    return true;
  }

  function mount(nav, app, telegram, activate) {
    const controller = new AbortController();
    const options = {signal: controller.signal};
    const buttons = [...nav.querySelectorAll('button')];
    const canvas = nav.querySelector('.nav-optics'), lens = nav.querySelector('.nav-lens');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const opaque = matchMedia('(prefers-reduced-transparency: reduce)');
    const state = () => ({value: 0, velocity: 0});
    const position = state(), stretch = state(), lift = state();
    let selected, box, geometry, optics, pointer, frame = 0, last = 0, lastSample = -Infinity;
    let waitingSample = true, measure = true, initialized = false, dynamic = false;
    let retry = true, suppressClick = false, trackUntil = 0, scrollEnd = 0;
    let previousY = scrollY, scrollRun = 0, lastGeometry, profileMusic = false;

    function wake() {
      if (!controller.signal.aborted && !frame && !document.hidden) frame = requestAnimationFrame(paint);
    }
    function invalidate() {
      waitingSample = true;
      wake();
    }
    function invalidateBackdrop() {
      if (optics) invalidate();
    }
    function showDock() {
      clearTimeout(scrollEnd);
      scrollRun = 0;
      if (!nav.hasAttribute('data-scroll-away')) return;
      nav.removeAttribute('data-scroll-away');
      invalidate();
    }
    function onScroll(event) {
      // Only document scrolling can move the dock. Carousel and sheet scroll
      // events still invalidate the optics when it is on screen.
      if (event.target !== document) {
        invalidateBackdrop();
        return;
      }
      const y = Math.max(0, scrollY);
      const delta = y - previousY;
      previousY = y;
      if (!delta) return;
      if (y < 12 || nav.inert || pointer || nav.matches(':has(:focus-visible)') ||
          document.querySelector('dialog[open]')) {
        showDock();
        invalidateBackdrop();
        return;
      }
      scrollRun = Math.sign(delta) === Math.sign(scrollRun) ? scrollRun + delta : delta;
      if (scrollRun < -9) showDock();
      else if (scrollRun > 26) nav.setAttribute('data-scroll-away', '');
      if (nav.hasAttribute('data-scroll-away')) {
        clearTimeout(scrollEnd);
        scrollEnd = setTimeout(showDock, 420);
      } else invalidateBackdrop();
    }
    function resize() {
      measure = true;
      invalidate();
    }
    function fallback() {
      nav.removeAttribute('data-refracting');
      optics?.dispose();
      optics = null;
      dynamic = false;
    }
    function paint(now) {
      frame = 0;
      const introducing = document.body.classList.contains('intro-playing');
      if (!selected || nav.hasAttribute('data-scroll-away') || (nav.inert && !introducing) || nav.offsetWidth === 0 ||
          getComputedStyle(nav).visibility !== 'visible' || (initialized && document.querySelector('dialog[open]'))) {
        last = 0;
        pointer = null;
        return;
      }
      // A CSS glass lens avoids copying the moving profile canvas into another GPU context.
      const music = app.dataset.screen === 'lk' && document.body.classList.contains('nora-profile-music');
      if (music !== profileMusic) {
        profileMusic = music;
        if (music) fallback();
        else retry = true;
        measure = true;
      }
      if (measure || !geometry) {
        const rect = nav.getBoundingClientRect();
        const transform = getComputedStyle(nav).transform;
        const offset = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
        box = new DOMRect(rect.left, rect.top - offset, rect.width, rect.height);
        geometry = buttons.map(button => ({
          x: button.offsetLeft + button.offsetWidth / 2, y: button.offsetTop + button.offsetHeight / 2,
          width: button.offsetWidth, height: button.offsetHeight
        }));
        if (retry && !profileMusic && !opaque.matches && !optics) {
          retry = false;
          try { optics = renderer(canvas, app, invalidate); } catch { fallback(); }
        }
        optics?.resize(box);
        measure = false;
        waitingSample = true;
        lastSample = -Infinity;
      }
      const slot = geometry[buttons.indexOf(selected)];
      const target = pointer?.drag ? pointer.x : slot.x;
      if (!initialized || reduced.matches) {
        position.value = target;
        position.velocity = stretch.value = stretch.velocity = lift.velocity = 0;
        lift.value = 0;
        initialized = true;
      }
      const dt = last ? Math.min((now - last) / 1000, .2) : 1 / 60;
      last = now;
      const move = !reduced.matches && advance(position, target, dt, pointer?.drag ? 42 : 25, .75);
      const squash = clamp(Math.abs(position.velocity) / 3800, 0, .25);
      const deform = !reduced.matches && advance(stretch, squash + (pointer ? -.045 : 0), dt, 28, .62);
      const press = !reduced.matches && advance(lift, pointer ? 1 : 0, dt, 28, .69);
      const raised = clamp(lift.value, 0, 1.05);
      const width = slot.width * (1 + stretch.value + raised * .08);
      const height = slot.height * (1 - stretch.value * .46 + raised * .19);
      const center = clamp(position.value, width / 2 - 3, box.width - width / 2 + 3);
      const y = slot.y - 7 * raised;
      const shape = [center, y, width, height, raised];
      const changed = !lastGeometry || shape.some((value, i) => value !== lastGeometry[i]);
      const moving = move || deform || press;
      const needsSample = waitingSample || dynamic || now < trackUntil;
      let sampled = false;
      // Reuse the last scene while the spring moves. The optical shape still
      // follows the display, without rebuilding the DOM strip on its frames.
      if (optics && needsSample && (!moving || lastSample === -Infinity) && now - lastSample >= 30) {
        try {
          dynamic = optics.sample(getComputedStyle(canvas).color);
          waitingSample = false;
          lastSample = now;
          sampled = true;
        } catch { fallback(); }
      }
      if (changed) {
        lens.style.width = slot.width + 'px';
        lens.style.height = slot.height + 'px';
        lens.style.transform = `translate3d(${center - slot.width / 2}px,${y - slot.height / 2}px,0)
          scale(${width / slot.width},${height / slot.height})`;
        lastGeometry = shape;
      }
      if (optics && (changed || sampled)) {
        try {
          const light = clamp(.20 + (center / box.width - .5) * .78 + position.velocity / 4200, -.77, .77);
          optics.draw(center, y, width, height, raised, light);
          if (!nav.hasAttribute('data-refracting')) nav.setAttribute('data-refracting', '');
        } catch { fallback(); }
      }
      if (moving || optics && (waitingSample || dynamic || now < trackUntil)) wake();
      else last = 0;
    }

    nav.addEventListener('pointerdown', event => {
      const button = event.target.closest('button');
      if (pointer || !geometry || !event.isPrimary || event.button !== 0 ||
          button?.getAttribute('aria-disabled') === 'true') return;
      suppressClick = false;
      const left = nav.getBoundingClientRect().left;
      const offset = position.value - (event.clientX - left);
      const slot = geometry[buttons.indexOf(selected)];
      pointer = {id:event.pointerId, start:event.clientX, top:event.clientY, left, x:position.value, drag:false,
        offset:Math.abs(offset) <= slot.width / 2 ? offset : 0};
      wake();
    }, options);
    function drag(event) {
      if (pointer?.id !== event.pointerId) return;
      const dx = event.clientX - pointer.start;
      const dy = event.clientY - pointer.top;
      if (!pointer.drag && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        pointer = null;
        wake();
        return;
      }
      if (!pointer.drag && Math.abs(dx) < 7) return;
      if (!pointer.drag) nav.setPointerCapture(event.pointerId);
      pointer.drag = true;
      const min = geometry[0].x, max = geometry.at(-1).x;
      const proposed = event.clientX - pointer.left + pointer.offset;
      const bound = clamp(proposed, min, max);
      pointer.x = bound + (proposed - bound) * .14;
      wake();
    }
    function release(event) {
      if (pointer?.id !== event.pointerId) return;
      const {drag: dragged, x} = pointer;
      pointer = null;
      if (dragged) {
        suppressClick = true;
        if (event.type === 'pointerup') {
          const index = geometry.reduce((best, slot, i) =>
            Math.abs(slot.x - x) < Math.abs(geometry[best].x - x) ? i : best, 0);
          activate(buttons[index].dataset.tab);
        }
      }
      wake();
    }
    nav.addEventListener('pointermove', drag, options);
    // Until capture begins the pointer may leave the dock (or end elsewhere).
    for (const event of ['pointerup','pointercancel']) window.addEventListener(event, release, {...options,capture:true});
    nav.addEventListener('lostpointercapture', event => {
      // A touch starts with implicit capture on the button. Transferring
      // capture from that button to the dock must keep the gesture alive.
      if (event.target === nav) release(event);
    }, options);
    nav.addEventListener('click', event => {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.stopImmediatePropagation();
      event.preventDefault();
    }, {...options,capture:true});

    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      fallback();
    }, options);
    canvas.addEventListener('webglcontextrestored', () => { retry = true; resize(); }, options);
    opaque.addEventListener('change', () => { fallback(); retry = true; resize(); }, options);
    reduced.addEventListener('change', wake, options);
    const dimensions = new ResizeObserver(resize);
    dimensions.observe(nav);
    const root = document.documentElement;
    const observers = new MutationObserver(invalidate);
    observers.observe(root, {attributes:true, attributeFilter:['data-app-theme','data-gift-theme','data-nora-winter','class']});
    observers.observe(document.body, {attributes:true, attributeFilter:['class']});
    observers.observe(nav, {attributes:true, attributeFilter:['inert','hidden']});
    observers.observe(app, {attributes:true, attributeFilter:['style'], childList:true});
    document.querySelectorAll('dialog').forEach(dialog => observers.observe(dialog, {
      attributes:true, attributeFilter:['open']
    }));
    window.addEventListener('scroll', onScroll, {...options,passive:true,capture:true});
    app.addEventListener('load', invalidateBackdrop, {...options,capture:true});
    app.addEventListener('play', invalidateBackdrop, {...options,capture:true});
    document.addEventListener('visibilitychange', invalidate, options);
    document.addEventListener('focusin', event => {
      if (nav.contains(event.target) && event.target.matches(':focus-visible')) showDock();
      if (editable(event.target)) keyboard();
    }, options);
    document.addEventListener('focusout', event => {
      if (editable(event.target)) requestAnimationFrame(keyboard);
    }, options);
    window.visualViewport?.addEventListener('resize', keyboard, options);
    window.addEventListener('resize', keyboard, options);
    let viewportWidth = innerWidth, restingHeight = innerHeight;
    const viewportEvents = ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged'];
    for (const event of viewportEvents) telegram?.onEvent?.(event, keyboard);

    function editable(element) {
      return element?.matches('input:not([type=button],[type=checkbox],[type=radio]),textarea,[contenteditable=true]');
    }
    function keyboard() {
      if (controller.signal.aborted) return;
      const input = editable(document.activeElement);
      const height = Math.min(innerHeight, visualViewport?.height || innerHeight, telegram?.viewportHeight || innerHeight);
      if (Math.abs(viewportWidth - innerWidth) > 40) {
        viewportWidth = innerWidth;
        restingHeight = innerHeight;
      }
      if (!input) restingHeight = innerHeight;
      const shrunk = Math.max(restingHeight, innerHeight, telegram?.viewportStableHeight || 0, root.clientHeight) - height;
      root.toggleAttribute('data-nav-keyboard', !!input && shrunk > 110);
      resize();
    }

    return {
      destroy() {
        controller.abort();
        dimensions.disconnect();
        observers.disconnect();
        cancelAnimationFrame(frame);
        showDock();
        for (const event of viewportEvents) telegram?.offEvent?.(event, keyboard);
        root.removeAttribute('data-nav-keyboard');
        fallback();
      },
      select(id) {
        const button = buttons.find(item => item.dataset.tab === id);
        if (!button) return;
        if (selected !== button) {
          showDock();
          selected = button;
          trackUntil = performance.now() + 290;
        }
        invalidate();
      }
    };
  }
  return {mount};
})();
