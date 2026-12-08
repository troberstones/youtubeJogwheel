# YouTube Jog Wheel

A Chrome extension that adds a floating jog wheel to YouTube for fine scrubbing.

![The jog wheel panel over a YouTube video](docs/screenshot-full.jpg)

The panel has two sizes. The **mini view** is a compact bar with a small wheel, the time and
the play/step buttons:

![The jog wheel in mini view](docs/screenshot-mini.jpg)

<sub>Video in screenshots: *Big Buck Bunny* © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).</sub>

## Install

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and choose this folder
4. Open or reload any YouTube video

## Controls

| Action | Effect |
| --- | --- |
| Drag around the wheel (rotate mode, `↻`) | Scrub: one full turn = the `s/rev` setting (default 2 s). Suits trackpads |
| Drag left/right on the wheel (drag mode, `↔`) | Scrub: 300 px = one turn's worth (the `s/rev` setting). Suits mice; you can drag past the edge of the panel |
| Drag left/right on the video | Scrub, at the same scale as drag mode. A plain click still plays/pauses, and YouTube's own controls (progress bar, buttons) work as usual. Only while the panel is showing |
| `↻` / `↔` button | Switch between rotate and drag mode (remembered) |
| …with Shift held | 10× coarser |
| …with Option/Alt held | 10× finer |
| Scroll over the wheel | 1 frame per notch (Shift = 10 frames) |
| ▶ / ❚❚ button | Play / pause (plays from the jog wheel's position) |
| `.5` `1` `1.5` `2` `2.5` `3` buttons | Playback speed. The current speed is highlighted in green, including changes made with YouTube's own controls (none is highlighted for other speeds) |
| `,` / `.` keys | Step 1 frame back / forward (Option/Alt = 10 frames). Active while the panel is showing; ignored while typing in a text box |
| ◀\| / \|▶ buttons | Step 1 frame (Shift-click = 10) |
| `s/rev` button | Cycle 0.5 / 1 / 2 / 5 / 10 / 30 seconds per turn |
| `fps` button | Frame rate for frame stepping. Green = auto-detected; click to override (auto/24/25/30/50/60) |
| Drag `⠿` | Move the panel. The full and mini views each remember their own position |
| `–` / `⤢` button | Switch to the mini view / back to the full view (remembered) |
| `⚡` button | Frame cache on/off (on by default; hover to see how many frames are cached) |
| Option+J / Alt+J, or the extension's toolbar button | Show/hide the panel. The toolbar button shows a green **ON** or grey **OFF** badge on YouTube tabs |

Jogging pauses the video; press the play button (or Space/K) to resume. The panel also works in fullscreen.

The frame rate is auto-detected by timing frames while the video plays (it takes under a second of playback).
Until the video has played briefly, the `fps` button shows `auto` and steps assume 30 fps.

## Frame cache

Seeking to an exact frame makes Chrome decode forward from the previous keyframe, about 50 ms
per step. While the video is paused, every frame it shows is copied into a cache (at up to
854 px wide). Jogging back over a cached frame draws it instantly over the video, and the
real frame replaces it as soon as the seek finishes. The first pass over a stretch runs at
normal speed; going back and forth over it again is instant.

The cache holds up to 256 MB (about 150 frames at 480p) and drops the least recently used
frames first. It's cleared when the video or frame rate changes, or when you turn it off.
