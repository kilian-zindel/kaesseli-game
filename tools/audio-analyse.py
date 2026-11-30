#!/usr/bin/env python3
"""Measure every render from tools/audio-render.py and write report.md + report.json.

usage: python3 tools/audio-analyse.py [OUTDIR] [--baseline report-v0.json]
Checks (bible §6 + studio/craft/audio.md):
  all       : no NaN, no clipping, master float peak < -1 dBFS, |DC| < 0.002
  modes     : ambience (wind) alone <= -38 dB RMS; music >= 20 dB above ambience (whole-scene RMS);
              music spectral flatness < 0.2; music energy above 4 kHz <= -20 dB relative
  sfx/bells : peak in -12.5..-5.5 dBFS, audible (max 50 ms RMS > -40 dB)
  nosuch    : silent (unknown names are no-ops)
  cows      : the five bells' fundamentals at least 6% apart
"""
import sys, os, glob, json, wave
import numpy as np
from scipy.signal import stft

OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else \
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work', 'audio')
BASE = sys.argv[sys.argv.index('--baseline') + 1] if '--baseline' in sys.argv else None
SR = 44100
LAB = ['master', 'music', 'ambience', 'sfx', 'bells']


def db(x): return float(20 * np.log10(x + 1e-12))


def flatness(x):  # 0 = pure tone, 0.56 = white noise; real music 0.01..0.04
    f, t, Z = stft(x, SR, nperseg=2048)
    P = (np.abs(Z) ** 2 + 1e-20)[(f > 100) & (f < 4000)]
    fl = np.exp(np.mean(np.log(P), 0)) / np.mean(P, 0); e = P.sum(0); k = e > e.max() * 1e-4
    return float(np.average(fl[k], weights=e[k])) if k.any() else float('nan')


def hf(x):
    X = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR)
    return db(np.sqrt(X[f > 4000].sum() / (X.sum() + 1e-30)))


def max50(x):
    n = int(SR * 0.05); m = len(x) // n
    if m == 0: return -240.0
    return db(np.sqrt((x[:m * n].reshape(m, n) ** 2).mean(1)).max())


def fundamental(x):  # lowest strong spectral peak 300..1200 Hz in the first 0.6 s after onset
    on = int(np.argmax(np.abs(x) > np.abs(x).max() * 0.1)); seg = x[on:on + int(SR * 0.6)] * np.hanning(min(len(x) - on, int(SR * 0.6)))
    X = np.abs(np.fft.rfft(seg, 1 << 16)); f = np.fft.rfftfreq(1 << 16, 1 / SR); k = (f > 300) & (f < 1200)
    fk, Xk = f[k], X[k]
    peaks = [i for i in range(1, len(Xk) - 1) if Xk[i] >= Xk[i - 1] and Xk[i] >= Xk[i + 1] and Xk[i] > 0.3 * Xk.max()]
    return float(fk[peaks[0]]) if peaks else float(fk[np.argmax(Xk)])


def load(name):
    with wave.open(f'{OUT}/buses/{name}.wav') as w:
        a = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()).T.astype(np.float64) / 32767
    return a, json.load(open(f'{OUT}/buses/{name}.json'))


def main():
    rows, fails_all, cows = {}, [], {}
    for path in sorted(glob.glob(f'{OUT}/buses/*.json')):
        name = os.path.basename(path)[:-5]
        a, meta = load(name)
        skip = SR if name.startswith('mode-') else 0
        b = a[:, skip:]
        r = {'buses': {}, 'fails': [], 'warn': []}
        for i, lab in enumerate(LAB):
            x = b[i]; rms = db(np.sqrt(np.mean(x ** 2)))
            r['buses'][lab] = {'rms': round(rms, 1), 'peak': round(db(meta['stats'][i]['peak']), 1)}
        st0 = meta['stats'][0]
        if any(s['nan'] for s in meta['stats']): r['fails'].append('NaN')
        if any(s['clip'] for s in meta['stats']): r['fails'].append('clipping')
        if db(st0['peak']) >= -1: r['fails'].append('master peak >= -1 dBFS')
        if abs(b[0].mean()) > 0.002: r['fails'].append('DC offset')
        if meta['errors']: r['fails'].append('page errors: ' + '; '.join(meta['errors'])[:200])
        mus, amb = r['buses']['music']['rms'], r['buses']['ambience']['rms']
        r['flat_music'] = round(flatness(b[1]), 3) if mus > -90 else None
        r['hf_music'] = round(hf(b[1]), 1) if mus > -90 else None
        r['hf_master'] = round(hf(b[0]), 1) if r['buses']['master']['rms'] > -90 else None
        r['loudest50'] = round(max50(b[0]), 1)
        if name.startswith('mode-'):
            if amb > -38: r['fails'].append(f'ambience {amb} dB RMS > -38')
            if mus > -90:
                r['music_minus_amb'] = round(mus - amb, 1)
                if mus - amb < 20: r['fails'].append(f'music only {mus - amb:.1f} dB above ambience')
            if r['flat_music'] is not None and r['flat_music'] >= 0.2: r['fails'].append('music noise-like (flatness)')
            if r['hf_music'] is not None and r['hf_music'] > -20: r['fails'].append('music HF > -20 dB')
            if r['hf_music'] is not None and r['hf_music'] > -25: r['warn'].append('music HF above -25 dB')
        elif name == 'sfx-nosuch':
            if r['buses']['master']['peak'] > -90: r['fails'].append('unknown sfx made sound')
        elif name.startswith('sfx-') or name.startswith('bell-') or name in ('ladder', 'coin-kinds'):
            pk = r['buses']['master']['peak']
            if not (-12.5 <= pk <= -5.5): r['fails'].append(f'peak {pk} outside -12..-6 dBFS')
            if r['loudest50'] < -40: r['fails'].append('inaudible')
        else:
            if r['flat_music'] is not None and r['flat_music'] >= 0.2: r['fails'].append('music noise-like (flatness)')
        if name.startswith('bell-'):
            cows[name] = round(fundamental(a[0][: int(SR * 1.4)]), 1)
        rows[name] = r
        if r['fails']: fails_all.append(name)
    f0 = sorted(cows.values())
    cow_ok = all(f0[i + 1] / f0[i] > 1.06 for i in range(len(f0) - 1)) if len(f0) > 1 else True
    if not cow_ok: fails_all.append('cow bells not distinct')
    base = json.load(open(BASE)) if BASE and os.path.exists(BASE) else None
    json.dump({'scenes': rows, 'cow_f0': cows, 'cow_distinct': cow_ok, 'fails': fails_all}, open(f'{OUT}/report.json', 'w'), indent=1)

    L = ['# Kässeli audio: measured', '',
         'Rendered headlessly (OfflineAudioContext, 44.1 kHz) by `tools/audio-render.py`, measured by `tools/audio-analyse.py`.',
         'Mode scenes skip the first second (fade-in). dB values: RMS and peak in dBFS; HF = energy above 4 kHz relative to total.', '',
         f'**Result: {"PASS" if not fails_all else "FAIL: " + ", ".join(fails_all)}**', '',
         '## Modes', '',
         '| scene | master rms / peak | music rms | ambience rms | bells rms | sfx rms | music - amb | flat music | HF music | HF master | result |',
         '|---|---|---|---|---|---|---|---|---|---|---|']

    def fmt(v): return '-' if v is None or v <= -200 else f'{v:.1f}'

    def prev(name, key):
        if not base or name not in base['scenes']: return ''
        p = base['scenes'][name]
        v = p['buses']['master'][key] if key in ('rms', 'peak') else p.get(key)
        return f' (was {fmt(v) if isinstance(v, (int, float)) else v})' if v is not None else ''
    for n, r in rows.items():
        if not (n.startswith('mode-') or n in ('phraseA', 'summer-beat', 'summer-miss')): continue
        B = r['buses']
        L.append(f"| {n} | {fmt(B['master']['rms'])} / {fmt(B['master']['peak'])}{prev(n, 'peak')} | {fmt(B['music']['rms'])} | {fmt(B['ambience']['rms'])} | "
                 f"{fmt(B['bells']['rms'])} | {fmt(B['sfx']['rms'])} | {fmt(r.get('music_minus_amb'))}{prev(n, 'music_minus_amb')} | "
                 f"{r['flat_music'] if r['flat_music'] is not None else '-'} | {fmt(r['hf_music'])} | {fmt(r['hf_master'])} | "
                 f"{'PASS' if not r['fails'] else 'FAIL ' + '; '.join(r['fails'])}{(' (' + '; '.join(r['warn']) + ')') if r['warn'] else ''} |")
    L += ['', '## SFX, bells, coins', '', '| scene | peak dBFS | loudest 50 ms | HF master | result |', '|---|---|---|---|---|']
    for n, r in rows.items():
        if n.startswith('mode-') or n in ('phraseA', 'summer-beat', 'summer-miss'): continue
        L.append(f"| {n} | {fmt(r['buses']['master']['peak'])}{prev(n, 'peak')} | {fmt(r['loudest50'])} | {fmt(r['hf_master'])} | "
                 f"{'PASS' if not r['fails'] else 'FAIL ' + '; '.join(r['fails'])} |")
    L += ['', '## Cow bells (seeded, distinct)', '', ' | '.join(f'{k}: {v} Hz' for k, v in cows.items()) + f'  -> distinct (>6% apart): {cow_ok}', '']
    open(f'{OUT}/report.md', 'w').write('\n'.join(L) + '\n')
    print('\n'.join(L))


if __name__ == '__main__':
    main()
