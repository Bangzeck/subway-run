"""Bake runner colour variants into GLB files; the game only swaps these assets."""
import io
import json
import shutil
import struct
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source-glb" / "player1.glb"
CORE = ROOT / "public" / "assets" / "core.glb"
OUTPUT = ROOT / "public" / "assets"
STYLES = {
    "classic": 0.99,
    "ocean": 0.55,
    "ember": 0.045,
    "violet": 0.75,
}


def read_glb(path: Path):
    raw = path.read_bytes()
    if raw[:4] != b"glTF" or struct.unpack_from("<I", raw, 4)[0] != 2:
        raise ValueError(f"Not a GLB 2.0 file: {path}")
    offset = 12
    document = None
    binary = None
    while offset < len(raw):
        size, kind = struct.unpack_from("<II", raw, offset)
        offset += 8
        chunk = raw[offset : offset + size]
        offset += size
        if kind == 0x4E4F534A:
            document = json.loads(chunk.decode("utf-8").rstrip("\0 "))
        elif kind == 0x004E4942:
            binary = chunk
    if document is None or binary is None:
        raise ValueError(f"Missing GLB JSON or BIN chunk: {path}")
    return document, binary


def encode_glb(path: Path, document, binary: bytes):
    document["buffers"][0]["byteLength"] = len(binary)
    json_chunk = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_chunk += b" " * (-len(json_chunk) % 4)
    binary += b"\0" * (-len(binary) % 4)
    output = bytearray(b"glTF" + struct.pack("<II", 2, 0))
    output += struct.pack("<II", len(json_chunk), 0x4E4F534A) + json_chunk
    output += struct.pack("<II", len(binary), 0x004E4942) + binary
    struct.pack_into("<I", output, 8, len(output))
    path.write_bytes(output)


def body_image(document, binary):
    material = next(m for m in document["materials"] if m.get("name") == "Boy01_Body_MAT1")
    texture_id = material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image_id = document["textures"][texture_id]["source"]
    image = document["images"][image_id]
    view = document["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return image_id, image.get("mimeType", "image/png"), binary[start : start + view["byteLength"]]


def replace_image(document, binary, image_id, data):
    offset = (len(binary) + 3) & ~3
    binary += b"\0" * (offset - len(binary)) + data
    document["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(data)})
    document["images"][image_id]["bufferView"] = len(document["bufferViews"]) - 1
    return binary


def recolor(data: bytes, hue: float, mime: str) -> bytes:
    with Image.open(io.BytesIO(data)) as source:
        rgba = np.asarray(source.convert("RGBA"), dtype=np.float32) / 255.0

    rgb = rgba[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    high = np.maximum(np.maximum(r, g), b)
    low = np.minimum(np.minimum(r, g), b)
    light = (high + low) * 0.5
    delta = high - low
    saturation = np.divide(delta, 1.0 - np.abs(2.0 * light - 1.0), out=np.zeros_like(delta), where=delta > 0)

    pixel_hue = np.zeros_like(delta)
    mask = delta > 0
    is_r = mask & (high == r)
    is_g = mask & ~is_r & (high == g)
    is_b = mask & ~is_r & ~is_g
    pixel_hue[is_r] = ((g[is_r] - b[is_r]) / delta[is_r]) % 6.0
    pixel_hue[is_g] = (b[is_g] - r[is_g]) / delta[is_g] + 2.0
    pixel_hue[is_b] = (r[is_b] - g[is_b]) / delta[is_b] + 4.0
    pixel_hue = (pixel_hue / 6.0) % 1.0

    blue_cloth = (saturation > 0.25) & (pixel_hue >= 0.48) & (pixel_hue <= 0.73)
    recolor_mask = (
        (rgba[..., 3] * 255.0 >= 12)
        & ~((saturation > 0.2) & ~blue_cloth)
        & (light >= 0.12)
        # Keep the new pale sleeve panels intact across all four outfit colours.
        & (light < 0.72)
    )
    target_saturation = 0.42 + np.minimum(0.18, (0.55 - np.abs(light - 0.5)) * 0.3)
    chroma = (1.0 - np.abs(2.0 * light - 1.0)) * target_saturation
    hp = (hue % 1.0) * 6.0
    x = chroma * (1.0 - np.abs((hp % 2.0) - 1.0))
    sector = int(hp)
    red = np.zeros_like(chroma)
    green = np.zeros_like(chroma)
    blue = np.zeros_like(chroma)
    if sector == 0:
        red, green = chroma, x
    elif sector == 1:
        red, green = x, chroma
    elif sector == 2:
        green, blue = chroma, x
    elif sector == 3:
        green, blue = x, chroma
    elif sector == 4:
        red, blue = x, chroma
    else:
        red, blue = chroma, x
    lift = light - chroma * 0.5
    rgb[..., 0][recolor_mask] = (red + lift)[recolor_mask]
    rgb[..., 1][recolor_mask] = (green + lift)[recolor_mask]
    rgb[..., 2][recolor_mask] = (blue + lift)[recolor_mask]

    image = Image.fromarray(np.clip(rgba * 255.0, 0, 255).astype(np.uint8), "RGBA")
    output = io.BytesIO()
    if mime == "image/jpeg":
        image.convert("RGB").save(output, format="JPEG", quality=92, optimize=True)
    else:
        image.save(output, format="PNG", optimize=True)
    return output.getvalue()


def main():
    base_source, source_binary = read_glb(SOURCE)
    source_image_id, source_mime, original_image = body_image(base_source, source_binary)
    source_variants = {}
    for style, hue in STYLES.items():
        source_path = SOURCE.with_name(f"player1-{style}.glb")
        document = json.loads(json.dumps(base_source))
        replacement = recolor(original_image, hue, source_mime)
        output_binary = replace_image(document, source_binary, source_image_id, replacement)
        encode_glb(source_path, document, output_binary)
        print(f"{source_path.name}: refreshed baked {style} source variant")
        source_variants[style] = body_image(*read_glb(source_path))[2]

    core, core_binary = read_glb(CORE)
    core_image_id, core_mime, core_image_data = body_image(core, core_binary)
    with Image.open(io.BytesIO(core_image_data)) as image:
        target_size = image.size
    for style in STYLES:
        with Image.open(io.BytesIO(source_variants[style])) as image:
            baked = image.convert("RGB").resize(target_size, Image.Resampling.LANCZOS)
            encoded = io.BytesIO()
            if core_mime == "image/jpeg":
                baked.save(encoded, format="JPEG", quality=92, optimize=True)
            else:
                baked.save(encoded, format="PNG", optimize=True)
        document = json.loads(json.dumps(core))
        output_binary = replace_image(document, core_binary, core_image_id, encoded.getvalue())
        destination = OUTPUT / f"core-player-{style}.glb"
        encode_glb(destination, document, output_binary)
        print(f"{destination.name}: built from player1-{style}.glb")


if __name__ == "__main__":
    main()
