"""Restyle the source runner cap directly in the player GLB texture atlas."""
from __future__ import annotations

import io
import json
import shutil
import struct
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source-glb" / "player1.glb"
CORE = ROOT / "public" / "assets" / "core.glb"


def read_glb(path: Path):
    raw = path.read_bytes()
    if raw[:4] != b"glTF" or struct.unpack_from("<I", raw, 4)[0] != 2:
        raise ValueError(f"Not a GLB 2.0 file: {path}")
    offset = 12
    document = binary = None
    while offset < len(raw):
        size, kind = struct.unpack_from("<II", raw, offset)
        offset += 8
        chunk = raw[offset : offset + size]
        offset += size
        if kind == 0x4E4F534A:
            document = json.loads(chunk.decode("utf-8").rstrip("\0 "))
        elif kind == 0x004E4942:
            binary = bytearray(chunk)
    if document is None or binary is None:
        raise ValueError(f"Missing GLB JSON or BIN chunk: {path}")
    return document, binary


def encode_glb(path: Path, document, binary: bytearray):
    document["buffers"][0]["byteLength"] = len(binary)
    json_chunk = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_chunk += b" " * (-len(json_chunk) % 4)
    binary.extend(b"\0" * (-len(binary) % 4))
    output = bytearray(b"glTF" + struct.pack("<II", 2, 0))
    output += struct.pack("<II", len(json_chunk), 0x4E4F534A) + json_chunk
    output += struct.pack("<II", len(binary), 0x004E4942) + binary
    struct.pack_into("<I", output, 8, len(output))
    path.write_bytes(output)


def image_for_material(document, material_name: str):
    material = next(m for m in document["materials"] if m.get("name") == material_name)
    texture_id = material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    return document["textures"][texture_id]["source"]


def extract_image(document, binary, image_id: int):
    image = document["images"][image_id]
    view = document["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return image.get("mimeType", "image/png"), bytes(binary[start : start + view["byteLength"]])


def replace_image(document, binary, image_id: int, data: bytes, mime: str):
    start = (len(binary) + 3) & ~3
    binary.extend(b"\0" * (start - len(binary)))
    binary.extend(data)
    document["bufferViews"].append({"buffer": 0, "byteOffset": start, "byteLength": len(data)})
    document["images"][image_id]["bufferView"] = len(document["bufferViews"]) - 1
    document["images"][image_id]["mimeType"] = mime
    document["images"][image_id].pop("uri", None)


def encode_image(image: Image.Image, mime: str):
    output = io.BytesIO()
    if mime == "image/jpeg":
        image.convert("RGB").save(output, format="JPEG", quality=94, optimize=True)
    else:
        image.save(output, format="PNG", optimize=True)
    return output.getvalue()


def restyle_cap(image: Image.Image):
    rgb = np.asarray(image.convert("RGB")).copy()
    height, width = rgb.shape[:2]
    yy, xx = np.ogrid[:height, :width]
    cap_region = (xx < width * 0.21) & (yy > height * 0.25) & (yy < height * 0.49)
    red, green, blue = [rgb[..., i].astype(np.int16) for i in range(3)]
    green_cap = cap_region & (green > red * 1.20) & (green > blue * 1.04) & (green > 38)

    hsv = np.asarray(Image.fromarray(rgb, "RGB").convert("HSV")).copy()
    hsv[..., 0][green_cap] = 148  # deep navy blue
    hsv[..., 1][green_cap] = np.maximum(hsv[..., 1][green_cap], 145)
    hsv[..., 2][green_cap] = np.clip(hsv[..., 2][green_cap] * 0.58, 38, 145).astype(np.uint8)
    texture = Image.fromarray(hsv, "HSV").convert("RGB")

    # Sew a compact orange rail mark onto the existing cap UV island.
    draw = ImageDraw.Draw(texture)
    draw.rounded_rectangle((166, 620, 250, 674), radius=10, fill=(218, 83, 48), outline=(245, 225, 184), width=4)
    draw.line([(187, 632), (187, 659)], fill=(252, 237, 209), width=5)
    draw.line([(203, 632), (203, 659)], fill=(252, 237, 209), width=5)
    draw.line([(179, 644), (211, 644)], fill=(252, 237, 209), width=4)
    return texture


def update_body(path: Path, source_texture: Image.Image | None = None):
    document, binary = read_glb(path)
    body_id = image_for_material(document, "Boy01_Body_MAT1")
    mime, image_bytes = extract_image(document, binary, body_id)
    with Image.open(io.BytesIO(image_bytes)) as image:
        if source_texture is None:
            output_image = restyle_cap(image)
        else:
            output_image = source_texture.resize(image.size, Image.Resampling.LANCZOS)
    replace_image(document, binary, body_id, encode_image(output_image, mime), mime)
    encode_glb(path, document, binary)
    return output_image


def main():
    backup_dir = Path(tempfile.mkdtemp(prefix="subway-player-style-backup-"))
    shutil.copy2(SOURCE, backup_dir / SOURCE.name)
    shutil.copy2(CORE, backup_dir / CORE.name)
    source_texture = update_body(SOURCE)
    update_body(CORE, source_texture)
    print(f"Restyled player source: {SOURCE}")
    print(f"Synced core player texture: {CORE}")
    print(f"Backups: {backup_dir}")


if __name__ == "__main__":
    main()
