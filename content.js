(() => {
  'use strict';

  // ---- Settings (persisted in localStorage on youtube.com) ----
  const STORE_KEY = 'ytJogWheel';
  const SECONDS_PER_REV = [0.5, 1, 2, 5, 10, 30];
  const FPS_OPTIONS = ['auto', 24, 25, 30, 50, 60];
  const FALLBACK_FPS = 30;
  const SPEED_PRESETS = [0.5, 1, 1.5, 2, 2.5, 3];

  const settings = Object.assign(
    { visible: true, secPerRev: 2, fps: 'auto', cache: true, mode: 'rotate', mini: false, x: null, y: null, miniX: null, miniY: null },
    JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
  );
  const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(settings));

  const getVideo = () =>
    document.querySelector('video.html5-main-video') || document.querySelector('video');

  // ---- UI ----
  const panel = document.createElement('div');
  panel.id = 'yt-jog-panel';
  // Build DOM without innerHTML: YouTube enforces Trusted Types.
  const el = (tag, cls, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    n.className = cls;
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v);
    }
    n.append(...children);
    return n;
  };
  panel.append(
    el('div', 'jog-header', {},
      el('span', 'jog-grip', { title: 'Drag to move' }, '⠿', el('span', 'jog-title', { text: ' Jog' })),
      el('span', 'jog-header-buttons', {},
        el('button', 'jog-mode'),
        el('button', 'jog-cache', { text: '⚡' }),
        el('button', 'jog-size'),
        el('button', 'jog-close', { title: 'Hide (Option/Alt+J, or the toolbar button)', text: '×' }))),
    el('div', 'jog-wheel', {},
      el('div', 'jog-rotor', {}, el('div', 'jog-dimple'))),
    el('div', 'jog-readout', { text: '0:00.000' }),
    el('div', 'jog-controls jog-transport', {},
      el('button', 'jog-step', { 'data-dir': '-1', title: 'Back 1 frame (Shift = 10)', text: '◀|' }),
      el('button', 'jog-play', { text: '▶' }),
      el('button', 'jog-step', { 'data-dir': '1', title: 'Forward 1 frame (Shift = 10)', text: '|▶' })),
    el('div', 'jog-controls jog-speed', {},
      ...SPEED_PRESETS.map((r) =>
        el('button', 'jog-speed-preset', {
          'data-rate': r,
          title: `Play at ${r}×`,
          text: String(r).replace(/^0\./, '.'),
        }))),
    el('div', 'jog-controls', {},
      el('button', 'jog-rate', { title: 'Seconds per full rotation (click to change)' }),
      el('button', 'jog-fps'))
  );

  const $ = (sel) => panel.querySelector(sel);
  const wheel = $('.jog-wheel');
  const rotor = $('.jog-rotor');
  const readout = $('.jog-readout');
  const rateBtn = $('.jog-rate');
  const fpsBtn = $('.jog-fps');
  const cacheBtn = $('.jog-cache');
  const modeBtn = $('.jog-mode');
  const sizeBtn = $('.jog-size');
  const playBtn = $('.jog-play');
  const speedBtns = [...panel.querySelectorAll('.jog-speed-preset')];

  // ---- Frame-rate detection ----
  // While the video plays, requestVideoFrameCallback reports each presented frame's
  // media timestamp. The gap between consecutive frames is the frame duration.
  const COMMON_FPS = [12, 15, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];
  let detectedFps = null;
  let trackedVideo = null;
  let samples = [];
  let lastFrame = null;

  const estimateFps = () => {
    const sorted = [...samples].sort((a, b) => a - b);
    // Lower quartile: dropped/skipped frames only ever make gaps longer.
    const raw = 1 / sorted[Math.floor(sorted.length * 0.25)];
    const near = COMMON_FPS.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a));
    const fps = Math.abs(near - raw) / near < 0.03 ? near : Math.round(raw * 100) / 100;
    if (fps !== detectedFps) {
      detectedFps = fps;
      renderButtons();
    }
  };

  const resetDetection = () => {
    detectedFps = null;
    samples = [];
    lastFrame = null;
    renderButtons();
  };

  const trackVideo = (v) => {
    if (!v || v === trackedVideo || !v.requestVideoFrameCallback) return;
    trackedVideo = v;
    resetDetection();
    // YouTube reuses the <video> element across videos: start over when the source changes.
    v.addEventListener('loadstart', () => {
      if (v !== trackedVideo) return;
      resetDetection();
      clearCache();
    });
    v.addEventListener('play', hideOverlay);
    const onFrame = (_now, meta) => {
      if (v !== trackedVideo) return; // a newer <video> took over
      if (v.paused) onPausedFrame(v, meta);
      const playing = !v.paused && !v.seeking;
      if (playing && lastFrame && meta.presentedFrames - lastFrame.frames === 1) {
        const d = meta.mediaTime - lastFrame.time;
        if (d > 0.004 && d < 0.1) {
          samples.push(d);
          if (samples.length > 120) samples.shift();
          if (samples.length >= 20 && samples.length % 10 === 0) estimateFps();
        }
      }
      lastFrame = playing ? { time: meta.mediaTime, frames: meta.presentedFrames } : null;
      v.requestVideoFrameCallback(onFrame);
    };
    v.requestVideoFrameCallback(onFrame);
  };

  const currentFps = () =>
    settings.fps === 'auto' ? detectedFps ?? FALLBACK_FPS : settings.fps;
  // Frame maths uses exact NTSC rates (24000/1001 etc.) so frame numbers don't drift.
  const exactFps = () => {
    const f = currentFps();
    return [23.976, 29.97, 59.94].includes(f) ? (Math.round(f) * 1000) / 1001 : f;
  };
  const fpsKnown = () => settings.fps !== 'auto' || detectedFps != null;

  const renderButtons = () => {
    rateBtn.textContent = `${settings.secPerRev}s/rev`;
    const auto = settings.fps === 'auto';
    fpsBtn.textContent = auto && !detectedFps ? 'auto' : `${currentFps()}fps`;
    fpsBtn.classList.toggle('auto', auto);
    fpsBtn.title = auto
      ? detectedFps
        ? `Auto-detected ${detectedFps} fps (click to override)`
        : `Detecting frame rate — play the video for a moment. Using ${FALLBACK_FPS} fps until then. (Click to override)`
      : 'Manual frame rate (click to change)';
  };

  // ---- Frame cache ----
  // Seeking to an exact frame makes Chrome decode forward from the previous keyframe
  // (~50 ms per step). While paused, every frame the video shows is copied into a cache;
  // jogging back over a cached frame draws it instantly on a canvas over the video.
  //
  // The canvas stays up for the whole jog gesture and is removed once, after jogging
  // stops and the real video has landed on the target frame. Swapping between canvas
  // and video on every step would flicker (different sharpness, and on a cache miss the
  // video may still be showing an older frame).
  const OVERLAY_HOLD_MS = 300; // keep the overlay this long after the last jog input
  const CACHE_MAX_BYTES = 256 * 1024 * 1024;
  const CACHE_MAX_WIDTH = 854; // ~480p copies: ~1.6 MB each, ~150 frames in the budget
  const cache = new Map(); // frame number -> ImageBitmap; Map order doubles as LRU order
  let cacheBytes = 0;
  let cacheFps = null;
  let overlayOn = false;
  let overlayKey = null; // frame number currently drawn on the overlay
  let targetKey = null; // frame number the user has jogged to
  let landedKey = null; // frame number the real video last presented
  let jogUntil = 0;
  const overlay = document.createElement('canvas');
  overlay.id = 'yt-jog-overlay';
  const octx = overlay.getContext('2d');

  const frameAt = (t) => Math.floor(t * exactFps() + 0.01);
  const frameOfMeta = (meta) => Math.round(meta.mediaTime * exactFps());

  const renderCache = () => {
    cacheBtn.classList.toggle('on', settings.cache);
    cacheBtn.title = settings.cache
      ? `Frame cache on: ${cache.size} frames (${Math.round(cacheBytes / 1048576)} MB). Click to turn off.`
      : 'Frame cache off. Click to turn on.';
  };

  const hideOverlay = () => {
    overlayOn = false;
    overlayKey = null;
    overlay.style.display = 'none';
  };

  const showOverlay = (v) => {
    if (overlay.parentElement !== v.parentElement) v.parentElement.appendChild(overlay);
    const w = Math.min(CACHE_MAX_WIDTH, v.videoWidth);
    const h = Math.round((v.videoHeight * w) / v.videoWidth);
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    Object.assign(overlay.style, {
      left: `${v.offsetLeft}px`,
      top: `${v.offsetTop}px`,
      width: `${v.offsetWidth}px`,
      height: `${v.offsetHeight}px`,
      display: 'block',
    });
    overlayOn = true;
  };

  const drawOverlay = (src, key) => {
    octx.drawImage(src, 0, 0, overlay.width, overlay.height);
    overlayKey = key;
  };

  const clearCache = () => {
    for (const bmp of cache.values()) bmp.close();
    cache.clear();
    cacheBytes = 0;
    cacheFps = null;
    hideOverlay();
    renderCache();
  };

  const onPausedFrame = (v, meta) => {
    const key = frameOfMeta(meta);
    landedKey = key;
    // A real frame landed. Show it on the overlay only if it's closer to the target than
    // what's already drawn, so the picture never jumps back to a stale frame.
    if (overlayOn && targetKey != null &&
        Math.abs(key - targetKey) < Math.abs((overlayKey ?? Infinity) - targetKey)) {
      drawOverlay(v, key);
    }
    if (!settings.cache || !fpsKnown() || !meta.width) return;
    if (cacheFps !== exactFps()) {
      clearCache();
      cacheFps = exactFps();
    }
    if (cache.has(key)) return;
    const w = Math.min(CACHE_MAX_WIDTH, meta.width);
    const h = Math.round((meta.height * w) / meta.width);
    const fpsAtCapture = cacheFps;
    createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' })
      .then((bmp) => {
        if (cacheFps !== fpsAtCapture || cache.has(key) || !settings.cache) return bmp.close();
        cache.set(key, bmp);
        cacheBytes += w * h * 4;
        while (cacheBytes > CACHE_MAX_BYTES) {
          const [oldKey, old] = cache.entries().next().value;
          cache.delete(oldKey);
          cacheBytes -= old.width * old.height * 4;
          old.close();
        }
        renderCache();
      })
      .catch(() => {});
  };

  const showCached = (v, t) => {
    if (!settings.cache || cacheFps !== exactFps() || !v.videoWidth) return;
    jogUntil = performance.now() + OVERLAY_HOLD_MS;
    targetKey = frameAt(t);
    const bmp = cache.get(targetKey);
    if (!bmp) return; // miss: keep the overlay's current frame until a closer one lands
    cache.delete(targetKey); // move to the LRU tail
    cache.set(targetKey, bmp);
    if (!overlayOn) showOverlay(v);
    if (overlayKey !== targetKey) drawOverlay(bmp, targetKey);
  };

  // Called every animation frame: drop the overlay once jogging has stopped and the real
  // video shows the target frame (or after a second, if no new frame was ever reported,
  // e.g. the seek landed on the frame that was already showing).
  const maybeHideOverlay = (v) => {
    if (!overlayOn || pendingTime != null || v.seeking) return;
    const idle = performance.now() - jogUntil;
    if (idle > 0 && (landedKey === targetKey || idle > 1000)) hideOverlay();
  };

  const applyVisibility = () => {
    panel.style.display = settings.visible ? '' : 'none';
    // Tell the background script, which shows ON/OFF on the toolbar button for this tab.
    // Throws if the extension was reloaded under this page; the badge just won't update.
    try {
      chrome.runtime.sendMessage({ visible: settings.visible }).catch(() => {});
    } catch {}
  };

  // Each view keeps its own position: x/y for the full view, miniX/miniY for the mini view.
  const posKeys = () => (settings.mini ? ['miniX', 'miniY'] : ['x', 'y']);

  const applyPosition = () => {
    const [kx, ky] = posKeys();
    if (settings[kx] == null || settings[ky] == null) {
      panel.style.right = '24px';
      panel.style.bottom = '24px';
      panel.style.left = panel.style.top = '';
      return;
    }
    // Keep it on screen if the window shrank.
    const x = Math.min(Math.max(0, settings[kx]), window.innerWidth - panel.offsetWidth);
    const y = Math.min(Math.max(0, settings[ky]), window.innerHeight - panel.offsetHeight);
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
    panel.style.right = panel.style.bottom = '';
  };

  // Stop clicks/keys on the panel from reaching YouTube (e.g. toggling play in fullscreen).
  for (const type of ['click', 'dblclick', 'mousedown', 'pointerdown', 'wheel', 'keydown']) {
    panel.addEventListener(type, (e) => e.stopPropagation());
  }

  // ---- Seeking ----
  // Requests are coalesced, and a new seek is only issued once the previous one has
  // finished, so the decoder isn't restarted on every mouse move.
  let pendingTime = null;

  const seekBy = (delta) => {
    const v = getVideo();
    if (!v || !isFinite(v.duration)) return;
    if (!v.paused) v.pause();
    const base = pendingTime ?? v.currentTime;
    pendingTime = Math.min(Math.max(0, base + delta), v.duration);
    showCached(v, pendingTime);
  };

  const fmt = (t) => {
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = (t % 60).toFixed(3).padStart(6, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };

  let rotation = 0; // visual rotation of the wheel, degrees

  const tick = () => {
    const v = getVideo();
    trackVideo(v);
    if (v && pendingTime != null && !v.seeking) {
      v.currentTime = pendingTime;
      pendingTime = null;
    }
    if (v) maybeHideOverlay(v);
    if (v) renderPlay(v);
    if (v) renderSpeed(v);
    if (settings.visible && v) readout.textContent = fmt(pendingTime ?? v.currentTime);
    requestAnimationFrame(tick);
  };

  // ---- Jog wheel dragging ----
  // Two modes: 'rotate' (drag in a circle, suits trackpads) and 'drag' (drag left/right,
  // suits mice). In drag mode, DRAG_PX_PER_REV pixels of horizontal movement equal one
  // full turn, so the s/rev setting controls both.
  const DRAG_PX_PER_REV = 300;
  let lastAngle = null;
  let lastX = null;

  const renderMode = () => {
    const drag = settings.mode === 'drag';
    modeBtn.textContent = drag ? '↔' : '↻';
    modeBtn.title = drag
      ? 'Drag mode: drag left/right on the wheel to scrub. Click for rotate mode.'
      : 'Rotate mode: drag in a circle to scrub. Click for drag mode.';
    wheel.classList.toggle('drag-mode', drag);
    wheel.title = `${drag ? 'Drag left/right' : 'Drag in a circle'} to scrub (Shift = coarser, Option/Alt = finer). Scroll = 1 frame per notch (Shift = 10).`;
  };

  const angleAt = (e) => {
    const r = wheel.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
  };

  wheel.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    wheel.setPointerCapture(e.pointerId);
    wheel.classList.add('active');
    if (settings.mode === 'drag') lastX = e.clientX;
    else lastAngle = angleAt(e);
  });

  wheel.addEventListener('pointermove', (e) => {
    let turns; // fraction of a full turn moved since the last event
    if (lastX != null) {
      turns = (e.clientX - lastX) / DRAG_PX_PER_REV;
      lastX = e.clientX;
    } else if (lastAngle != null) {
      const a = angleAt(e);
      let d = a - lastAngle;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      lastAngle = a;
      turns = d / (2 * Math.PI);
    } else return;
    if (!turns) return;

    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    seekBy(turns * settings.secPerRev * mult);
    rotation += turns * 360;
    rotor.style.transform = `rotate(${rotation}deg)`;
  });

  const endDrag = () => {
    lastAngle = null;
    lastX = null;
    wheel.classList.remove('active');
  };
  wheel.addEventListener('pointerup', endDrag);
  wheel.addEventListener('pointercancel', endDrag);

  // ---- Drag on the video itself ----
  // While the panel is showing, dragging left/right on the video scrubs it, on the same
  // scale as drag mode. A press only becomes a scrub after it moves a few pixels, so a
  // plain click still reaches YouTube (play/pause); the click that ends a scrub is
  // swallowed so it doesn't toggle playback. YouTube's own controls are left alone.
  const VIDEO_DRAG_THRESHOLD = 6; // px
  const PLAYER_UI =
    '.ytp-chrome-bottom, .ytp-chrome-top, .ytp-popup, .ytp-ce-element, .ytp-ad-module, ' +
    '.ytp-cards-teaser, .ytp-endscreen-content, button, a, input, textarea';
  let videoDrag = null; // { startX, lastX, scrubbing }

  window.addEventListener('pointerdown', (e) => {
    if (!settings.visible || e.button !== 0 || e.pointerType === 'touch') return;
    const t = e.composedPath()[0];
    if (!(t instanceof Element) || !t.closest('.html5-video-player') || t.closest(PLAYER_UI)) return;
    videoDrag = { startX: e.clientX, lastX: e.clientX, scrubbing: false };
  }, true);

  window.addEventListener('pointermove', (e) => {
    if (!videoDrag) return;
    if (!videoDrag.scrubbing) {
      if (Math.abs(e.clientX - videoDrag.startX) < VIDEO_DRAG_THRESHOLD) return;
      videoDrag.scrubbing = true;
      document.documentElement.classList.add('yt-jog-scrubbing');
    }
    const turns = (e.clientX - videoDrag.lastX) / DRAG_PX_PER_REV;
    videoDrag.lastX = e.clientX;
    if (!turns) return;
    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    seekBy(turns * settings.secPerRev * mult);
    rotation += turns * 360;
    rotor.style.transform = `rotate(${rotation}deg)`;
  }, true);

  const endVideoDrag = () => {
    if (videoDrag?.scrubbing) {
      document.documentElement.classList.remove('yt-jog-scrubbing');
      const swallow = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    }
    videoDrag = null;
  };
  window.addEventListener('pointerup', endVideoDrag, true);
  window.addEventListener('pointercancel', endVideoDrag, true);

  // Mouse wheel / trackpad over the jog wheel: frame stepping.
  let wheelAccum = 0;
  wheel.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      // A mouse notch arrives as one big delta (~100px, or deltaMode=line):
      // treat each as exactly one notch. Trackpads send many small deltas: accumulate.
      let notches;
      if (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) {
        const per = e.deltaMode === 1 ? 3 : 100; // lines vs pixels per notch
        notches = Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / per));
        wheelAccum = 0;
      } else {
        wheelAccum += e.deltaY;
        notches = Math.trunc(wheelAccum / 40);
        wheelAccum -= notches * 40;
      }
      if (!notches) return;
      const frames = notches * (e.shiftKey ? 10 : 1);
      seekBy(frames / exactFps());
      rotation += frames * 6;
      rotor.style.transform = `rotate(${rotation}deg)`;
    },
    { passive: false }
  );

  // ---- Buttons ----
  let shownPaused = null;
  const renderPlay = (v) => {
    if (v.paused === shownPaused) return;
    shownPaused = v.paused;
    playBtn.textContent = v.paused ? '▶' : '❚❚';
    playBtn.title = v.paused ? 'Play' : 'Pause';
  };

  // The preset matching the video's speed is highlighted. Speed is read back from the
  // video every frame, so changes made elsewhere (YouTube's menu, Shift+< / Shift+>)
  // show up too; a speed that isn't a preset leaves none highlighted.
  let shownRate = null;
  const renderSpeed = (v) => {
    if (v.playbackRate === shownRate) return;
    shownRate = v.playbackRate;
    for (const b of speedBtns) b.classList.toggle('on', Number(b.dataset.rate) === shownRate);
  };

  for (const b of speedBtns) {
    b.addEventListener('click', () => {
      const v = getVideo();
      if (v) v.playbackRate = Number(b.dataset.rate);
    });
  }

  playBtn.addEventListener('click', () => {
    const v = getVideo();
    if (!v) return;
    if (v.paused) {
      // Start from where the jog wheel is, even if that seek hasn't been issued yet.
      if (pendingTime != null) {
        v.currentTime = pendingTime;
        pendingTime = null;
      }
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  });

  panel.querySelectorAll('.jog-step').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      const frames = Number(btn.dataset.dir) * (e.shiftKey ? 10 : 1);
      seekBy(frames / exactFps());
    })
  );

  const cycle = (list, cur) => list[(list.indexOf(cur) + 1) % list.length];
  rateBtn.addEventListener('click', () => {
    settings.secPerRev = cycle(SECONDS_PER_REV, settings.secPerRev);
    renderButtons();
    save();
  });
  fpsBtn.addEventListener('click', () => {
    settings.fps = cycle(FPS_OPTIONS, settings.fps);
    renderButtons();
    save();
  });

  // Mini view: a compact bar with a small wheel, the time and the transport buttons.
  // The layout change is all CSS (see .mini in content.css).
  const renderSize = () => {
    panel.classList.toggle('mini', settings.mini);
    sizeBtn.textContent = settings.mini ? '⤢' : '–';
    sizeBtn.title = settings.mini ? 'Full view' : 'Mini view';
  };
  sizeBtn.addEventListener('click', () => {
    settings.mini = !settings.mini;
    renderSize();
    applyPosition(); // move to this view's own saved position
    save();
  });

  modeBtn.addEventListener('click', () => {
    settings.mode = settings.mode === 'drag' ? 'rotate' : 'drag';
    renderMode();
    save();
  });

  cacheBtn.addEventListener('click', () => {
    settings.cache = !settings.cache;
    if (!settings.cache) clearCache();
    renderCache();
    save();
  });

  $('.jog-close').addEventListener('click', () => {
    settings.visible = false;
    applyVisibility();
    save();
  });

  // ---- Moving the panel ----
  const grip = $('.jog-grip');
  let dragOffset = null;
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const r = panel.getBoundingClientRect();
    dragOffset = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  grip.addEventListener('pointermove', (e) => {
    if (!dragOffset) return;
    const [kx, ky] = posKeys();
    settings[kx] = e.clientX - dragOffset.x;
    settings[ky] = e.clientY - dragOffset.y;
    applyPosition();
  });
  grip.addEventListener('pointerup', () => {
    dragOffset = null;
    save();
  });

  // ---- Show/hide: Alt+J (Option+J on macOS) or the extension's toolbar button ----
  const toggle = () => {
    settings.visible = !settings.visible;
    applyVisibility();
    applyPosition();
    save();
  };
  // Typing in YouTube's search box, comments etc. must not trigger shortcuts.
  const isTyping = (e) => {
    const t = e.composedPath()[0];
    return t instanceof Element && (t.isContentEditable || !!t.closest('input, textarea, select'));
  };

  // Captured on window, so these run before YouTube's own key handlers.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || isTyping(e)) return;

      if (e.altKey && e.code === 'KeyJ') {
        e.preventDefault();
        e.stopPropagation();
        toggle();
        return;
      }

      // , and . step one frame (YouTube's own keys for this, but using the detected
      // frame rate and the frame cache); Option/Alt steps 10. Shift is left alone:
      // Shift+, and Shift+. are YouTube's playback-speed keys. Only while the panel shows.
      const dir = e.code === 'Comma' ? -1 : e.code === 'Period' ? 1 : 0;
      if (dir && !e.shiftKey && settings.visible) {
        e.preventDefault();
        e.stopPropagation();
        const frames = dir * (e.altKey ? 10 : 1);
        seekBy(frames / exactFps());
        rotation += frames * 6;
        rotor.style.transform = `rotate(${rotation}deg)`;
      }
    },
    true
  );
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg === 'toggle') toggle();
  });

  // ---- Fullscreen ----
  // The panel is a popover, so it renders in the browser's top layer: above the page
  // and above any fullscreen element, whichever element YouTube makes fullscreen.
  // Entering fullscreen hides open popovers, and the top layer stacks in show order,
  // so re-show the panel after every fullscreen change to put it back on top.
  panel.setAttribute('popover', 'manual');
  const raise = () => {
    if (!panel.isConnected) document.body.appendChild(panel);
    if (panel.matches(':popover-open')) panel.hidePopover();
    panel.showPopover();
    applyPosition();
  };
  document.addEventListener('fullscreenchange', raise);
  window.addEventListener('resize', applyPosition);

  renderButtons();
  renderCache();
  renderMode();
  renderSize();
  applyVisibility();
  raise();
  requestAnimationFrame(tick);
})();
