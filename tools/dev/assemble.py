"""Cross-fade the rendered shots, add captions and write the film.  assemble.py <ffmpeg> [--web]
--web also rewrites the short loop and poster the site shows to browsers that cannot run the city."""
import json, subprocess, sys
FF = sys.argv[1]; R = 'release/media/raw'; M = json.load(open(R + '/manifest.json')); X = 0.7; FPS = 60
TAG = ['-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
inp, f, off = [], [], 0.0
for i, s in enumerate(M): inp += ['-i', f"{R}/{s['n']}.mp4"]
for s in M: inp += ['-loop', '1', '-framerate', '60', '-t', f"{s['s']:.3f}", '-i', f"{R}/cap_{s['n']}.png"]
n = len(M)
for i, s in enumerate(M):
    d = s['s']; a, z = (1.2, d - 1.6) if s['n'] == 'open' else (3.0, d) if s['n'] == 'end' else (0.9, d - 1.3)
    out = '' if s['n'] == 'end' else f",fade=out:st={z - .7:.2f}:d=0.7:alpha=1"
    f.append(f"[{n + i}:v]format=rgba,fade=in:st={a:.2f}:d=0.8:alpha=1{out}[c{i}];[{i}:v]settb=AVTB,fps={FPS}[v{i}];[v{i}][c{i}]overlay=0:0:format=auto,setpts=PTS-STARTPTS,settb=AVTB,fps={FPS},format=yuv420p[s{i}]")
cur, T = 's0', M[0]['s']
for i in range(1, n):
    f.append(f"[{cur}][s{i}]xfade=transition=fade:duration={X}:offset={T - X:.3f}[x{i}]"); cur = f'x{i}'; T += M[i]['s'] - X
f.append(f"[{cur}]fade=in:st=0:d=0.8,fade=out:st={T - 1.2:.2f}:d=1.2,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[out]"); print('length', round(T, 1))
run = lambda *a: subprocess.run([FF, '-y', '-loglevel', 'error', *a], check=True)
run(*inp, '-filter_complex', ';'.join(f), '-map', '[out]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '20M', '-bufsize', '40M', *TAG, '-profile:v', 'high', '-movflags', '+faststart', '-r', '60', 'release/media/living-boston-1080p60.mp4')
run('-i', 'release/media/living-boston-1080p60.mp4', '-vf', 'scale=1280:720:flags=lanczos,fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', *TAG, '-movflags', '+faststart', 'release/media/living-boston-720p30.mp4')
if '--web' not in sys.argv: sys.exit(0)
# quiet loop for browsers that cannot run the city: opening and dusk, no captions
idx = {s['n']: s for s in M}; a, b = idx['open']['s'], idx['night']['s']
run('-i', f'{R}/open.mp4', '-i', f'{R}/night.mp4', '-filter_complex', f"[0:v]settb=AVTB,fps=30[a];[1:v]settb=AVTB,fps=30[b];[a][b]xfade=transition=fade:duration=1:offset={a - 1:.2f},scale=960:540:flags=lanczos,fade=in:st=0:d=0.6,fade=out:st={a + b - 1.8:.2f}:d=0.8,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[o]", '-map', '[o]', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '30', '-maxrate', '1400k', '-bufsize', '2800k', *TAG, '-movflags', '+faststart', '-an', 'web/static/media/preview.mp4')
run('-ss', '4', '-i', f'{R}/night.mp4', '-frames:v', '1', '-vf', 'scale=1600:-1:flags=lanczos', '-q:v', '4', 'web/static/media/poster.jpg')
