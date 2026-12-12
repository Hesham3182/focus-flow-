"""Build the in-app notification chime from the salawat recording.

The app asks for ./notify.mp3 (and the APK copies it into res/raw), but that file
was never in the repo. The build runners have no ffmpeg, so the chime is cut here
frame by frame with nothing but python3: about 1.6 seconds of the salawat clip,
trimmed on a real MPEG frame boundary so the file plays cleanly.
"""
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else 'salawat.mp3'
DST = sys.argv[2] if len(sys.argv) > 2 else 'notify.mp3'
SECONDS = float(sys.argv[3]) if len(sys.argv) > 3 else 1.6

BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
SAMPLERATES = [44100, 48000, 32000]


def frame_len(head):
    if len(head) < 4 or head[0] != 0xFF or (head[1] & 0xE0) != 0xE0:
        return 0
    version = (head[1] >> 3) & 3
    layer = (head[1] >> 1) & 3
    bitrate = (head[2] >> 4) & 0xF
    rate = (head[2] >> 2) & 3
    pad = (head[2] >> 1) & 1
    if version != 3 or layer != 1 or bitrate in (0, 15) or rate == 3:
        return 0
    return int(144 * BITRATES[bitrate] * 1000 / SAMPLERATES[rate]) + pad


def main():
    data = open(SRC, 'rb').read()
    i = 0
    if data[:3] == b'ID3' and len(data) > 10:
        i = 10 + ((data[6] << 21) | (data[7] << 14) | (data[8] << 7) | data[9])
    out = bytearray()
    samples = 0
    target = int(SECONDS * 44100 / 1152) * 1152
    while i < len(data):
        n = frame_len(data[i:i + 4])
        if n <= 0:
            i += 1
            continue
        out += data[i:i + n]
        i += n
        samples += 1152
        if samples >= target:
            break
    if not out:
        raise SystemExit('no MPEG frames found in ' + SRC)
    open(DST, 'wb').write(bytes(out))
    print('wrote %s: %d bytes, %.2fs' % (DST, len(out), samples / 44100.0))


main()
