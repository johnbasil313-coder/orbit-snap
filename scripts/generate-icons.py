import math
import os
import struct
import zlib


def write_png(path: str, width: int, height: int, pixels: bytearray) -> None:
    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(1)  # Sub filter for vastly better PNG compression
        start = y * stride
        row = pixels[start : start + stride]
        for i in range(stride):
            left = row[i - 4] if i >= 4 else 0
            raw.append((row[i] - left) & 0xFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", ihdr)
    png += chunk(b"IDAT", zlib.compress(bytes(raw), level=9))
    png += chunk(b"IEND", b"")

    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def clamp(v: float, lo: float = 0.0, hi: float = 255.0) -> int:
    return int(max(lo, min(hi, round(v))))


def render_icon(size: int) -> bytearray:
    buf = bytearray(size * size * 4)
    inv = 1.0 / size

    # Normalized design coordinates matching icon.svg
    cx, cy = 0.5, 0.5625
    ring_r = 0.265
    halo_r = 0.33
    orb_x, orb_y = 0.6875, 0.375
    next_x, next_y = 0.332, 0.23
    next_r = 0.086

    for y in range(size):
        ny = (y + 0.5) * inv
        for x in range(size):
            nx = (x + 0.5) * inv

            # Radial space background gradient
            bg_d = math.hypot(nx - 0.5, ny - 0.45)
            bg_t = min(1.0, bg_d / 0.68)
            r = 19 * (1 - bg_t) + 5 * bg_t
            g = 26 * (1 - bg_t) + 7 * bg_t
            b = 58 * (1 - bg_t) + 18 * bg_t

            # Outer subtle halo ring
            dc = math.hypot(nx - cx, ny - cy)
            halo_d = abs(dc - halo_r)
            if halo_d < 0.012:
                k = (1.0 - halo_d / 0.012) * 0.28
                r += 56 * k
                g += 242 * k
                b += 255 * k

            # Main neon orbit ring (cyan -> violet gradient)
            ring_d = abs(dc - ring_r)
            if ring_d < 0.036:
                core = max(0.0, 1.0 - ring_d / 0.015)
                glow = max(0.0, 1.0 - ring_d / 0.036) ** 2 * 0.55
                mix = max(0.0, min(1.0, (nx + ny) * 0.5))
                cr = 56 * (1 - mix) + 124 * mix
                cg = 242 * (1 - mix) + 92 * mix
                cb = 255
                k = min(1.0, core + glow)
                r += cr * k
                g += cg * k
                b += cb * k

            # Center core glow
            if dc < 0.095:
                k = (1.0 - dc / 0.095) ** 2
                r += 56 * k * 0.9
                g += 242 * k * 0.9
                b += 255 * k * 0.9
            if dc < 0.028:
                k = 1.0 - dc / 0.028
                r = r * (1 - k) + 255 * k
                g = g * (1 - k) + 255 * k
                b = b * (1 - k) + 255 * k

            # Next target ring (magenta)
            dn = math.hypot(nx - next_x, ny - next_y)
            n_ring_d = abs(dn - next_r)
            if n_ring_d < 0.022:
                k = (1.0 - n_ring_d / 0.022) ** 1.5 * 0.9
                r += 255 * k
                g += 62 * k
                b += 242 * k
            if dn < 0.024:
                k = (1.0 - dn / 0.024)
                r += 255 * k
                g += 110 * k
                b += 250 * k

            # Glowing player orb (magenta bloom + white core)
            do = math.hypot(nx - orb_x, ny - orb_y)
            if do < 0.14:
                k = (1.0 - do / 0.14) ** 2.1
                r += 255 * k * 0.95
                g += 62 * k * 0.95
                b += 242 * k * 0.95
            if do < 0.052:
                k = max(0.0, 1.0 - (do / 0.052) ** 2)
                r = r * (1 - k) + 255 * k
                g = g * (1 - k) + 255 * k
                b = b * (1 - k) + 255 * k

            idx = (y * size + x) * 4
            buf[idx] = clamp(r)
            buf[idx + 1] = clamp(g)
            buf[idx + 2] = clamp(b)
            buf[idx + 3] = 255
    return buf


if __name__ == "__main__":
    out_dir = os.path.join("public", "icons")
    for s in (192, 512):
        pixels = render_icon(s)
        write_png(os.path.join(out_dir, f"icon-{s}.png"), s, s, pixels)
        print(f"Generated icon-{s}.png")
