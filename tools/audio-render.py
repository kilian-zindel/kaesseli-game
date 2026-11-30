#!/usr/bin/env python3
"""Render every Kässeli music mode and every SFX to WAV, headlessly.

usage: python3 tools/audio-render.py [ROOT] [OUTDIR] [only-scene-substring]
  ROOT   project root (default: this file's parent's parent)
  OUTDIR default ROOT/work/audio

Writes OUTDIR/<scene>.wav (master, mono 16-bit), OUTDIR/buses/<scene>.wav
(5 channels: master, music, ambience, sfx, bells; 16-bit) and
OUTDIR/buses/<scene>.json (float peaks, NaN and clip counts measured before
16-bit conversion, page errors). Then run tools/audio-analyse.py.
"""
import sys, os, json, base64, wave, shutil
import numpy as np
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(HERE)
OUT = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(ROOT, 'work', 'audio')
ONLY = sys.argv[3] if len(sys.argv) > 3 else None
SR = 44100
CHROME = next((p for p in [shutil.which('google-chrome'), shutil.which('chromium'), shutil.which('chromium-browser'),
                           '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] if p and os.path.exists(p)), None)

K = 'KAudio.'
SCENES = {}
# ---- modes ----
SCENES['mode-title'] = (34, [[0.05, K + "setMode('title')"]])
SCENES['mode-morning'] = (20, [[0.05, K + "setMode('morning')"]])
day = [[0.05, K + "setMode('day')"], [1.0, K + "horn()"]]
for t, n in [(3.0, 'gravel'), (3.6, 'clinkMuffled'), (4.6, 'gravel'), (5.4, 'stick'), (6.3, 'tidy'), (7.2, 'bikebell'),
             (7.6, 'tyre'), (8.8, 'cardoor'), (9.7, 'clinkMuffled'), (10.6, 'scuff'), (11.4, 'skip')]:
    day.append([t, K + f"sfx('{n}')"])
SCENES['mode-day'] = (15, day)
dusk = [[0.05, K + "setMode('dusk')"], [0.1, K + "sfx('doorOpen')"], [3.0, K + "sfx('tip')"]]
t, kinds = 3.2, ['exact', 'exact', 'round', 'exact', 'short', 'drawing', 'exact', 'plus1', 'debt']
for i, k in enumerate(kinds):
    dusk.append([round(t, 3), K + f"coin({i},'{k}')"]); t += max(0.11, 0.26 * 0.93 ** i)
dusk += [[t + 0.3, K + "sfx('note')"], [t + 0.9, K + "dayTotal(40,38)"]]
SCENES['mode-dusk'] = (24, dusk)
SCENES['mode-heli'] = (20, [[0.05, K + "setMode('heli')"], [0.2, K + "heli('approach')"], [5, K + "heli('hover')"],
                            [8.5, K + "heli('set')"], [9.6, K + "bell(4,true)"], [11, K + "heli('leave')"]])
SCENES['mode-end'] = (46, [[0.05, K + "setMode('end')"]])
# ---- stingers and payoffs (no beds) ----
SCENES['summer-beat'] = (8, [[0.1, K + "summer(true)"]])
SCENES['summer-miss'] = (8, [[0.1, K + "summer(false)"]])
SCENES['phraseA'] = (13, [[0.05, K + "setMode('dusk')"], [0.1, K + "dayTotal(20,20)"]])
lad, t = [], 0.2
for i in range(16):
    lad.append([round(t, 3), K + f"coin({i},'exact')"]); t += max(0.11, 0.26 * 0.93 ** i)
SCENES['ladder'] = (6, lad)
SCENES['coin-kinds'] = (5, [[0.1, K + "coin(3,'exact')"], [1.1, K + "coin(3,'plus1')"], [2.1, K + "coin(3,'short')"],
                            [3.1, K + "coin(3,'change')"]])
for i in range(5):
    SCENES[f'bell-{i}'] = (3, [[0.1, K + f"bell({i})"], [1.5, K + f"bell({i},true)"]])
# ---- every SFX from bible §6 ----
SFX = ['pick', 'drop', 'clink', 'tag', 'latch', 'doorShut', 'doorOpen', 'horn', 'gravel', 'stick', 'bikebell', 'tyre',
       'cardoor', 'scuff', 'clinkMuffled', 'tip', 'note', 'pin', 'nail', 'build', 'spoil', 'overflow', 'tidy', 'skip',
       'refuse', 'slip', 'cowTap', 'chalk']
for n in SFX:
    SCENES[f'sfx-{n}'] = (3.2 if n in ('horn', 'skip', 'cardoor') else 2.2, [[0.1, K + f"sfx('{n}')"], [0.15, "1"]])
SCENES['sfx-drop-eier'] = (2, [[0.1, K + "sfx('drop','eier')"]])
SCENES['sfx-drop-kaese'] = (2, [[0.1, K + "sfx('drop','kaese')"]])
SCENES['sfx-nosuch'] = (1.5, [[0.1, K + "sfx('nosuch')"], [0.2, K + "sfx()"], [0.4, K + "setMode('bogus')"]])


def main():
    os.makedirs(os.path.join(OUT, 'buses'), exist_ok=True)
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True, args=['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text) if m.type in ('warning', 'error') else None)
        for name, (dur, acts) in SCENES.items():
            if ONLY and ONLY not in name:
                continue
            before = len(errs)
            pg.goto(f'file://{ROOT}/dev/audio-harness.html?render')
            res = pg.evaluate('([d,a]) => __run(d,a)', [dur, acts])
            ch = np.stack([np.frombuffer(base64.b64decode(c), '<i2') for c in res['data']])
            with wave.open(f'{OUT}/{name}.wav', 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(ch[0].astype('<i2').tobytes())
            with wave.open(f'{OUT}/buses/{name}.wav', 'wb') as w:
                w.setnchannels(ch.shape[0]); w.setsampwidth(2); w.setframerate(SR); w.writeframes(ch.T.astype('<i2').tobytes())
            meta = {'scene': name, 'dur': dur, 'stats': res['stats'], 'errors': res['errs'] + errs[before:]}
            json.dump(meta, open(f'{OUT}/buses/{name}.json', 'w'), indent=1)
            print(f'{name:18s} {dur:5.1f}s  peak {20*np.log10(res["stats"][0]["peak"]+1e-12):6.1f} dBFS  nan {res["stats"][0]["nan"]}  errs {len(meta["errors"])}')
        b.close()
    print('page errors:', errs if errs else 'none')


if __name__ == '__main__':
    main()
