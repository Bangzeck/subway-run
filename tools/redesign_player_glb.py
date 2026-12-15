"""Redesign the source runner model and sync the baked game model textures."""
from __future__ import annotations

import io
import json
import math
import shutil
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source-glb" / "player1.glb"
CORE = ROOT / "public" / "assets" / "core.glb"
TEMP = Path.home() / "AppData" / "Local" / "Temp"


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
        raise ValueError(f"Missing JSON or BIN chunk: {path}")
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


def image_id_for_material(document, material_name: str) -> int:
    material = next(m for m in document["materials"] if m.get("name") == material_name)
    texture_id = material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    return document["textures"][texture_id]["source"]


def extract_image(document, binary: bytearray, image_id: int):
    image = document["images"][image_id]
    view = document["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return image.get("mimeType", "image/png"), bytes(binary[start : start + view["byteLength"]])


def replace_image(document, binary: bytearray, image_id: int, data: bytes, mime: str):
    start = (len(binary) + 3) & ~3
    binary.extend(b"\0" * (start - len(binary)))
    binary.extend(data)
    document["bufferViews"].append({"buffer": 0, "byteOffset": start, "byteLength": len(data)})
    document["images"][image_id]["bufferView"] = len(document["bufferViews"]) - 1
    document["images"][image_id]["mimeType"] = mime
    document["images"][image_id].pop("uri", None)


def accessor_values(document, binary, accessor_id: int):
    accessor = document["accessors"][accessor_id]
    view = document["bufferViews"][accessor["bufferView"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    fmt = {5121: "B", 5123: "H", 5125: "I", 5126: "f"}[accessor["componentType"]]
    stride = view.get("byteStride", struct.calcsize(fmt) * width)
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    return [
        struct.unpack_from("<" + fmt * width, binary, offset + i * stride)
        for i in range(accessor["count"])
    ]


def triangle_mask(document, binary, size, select):
    body_mesh = next(m for m in document["meshes"] if m.get("name") == "Boy01_Body_Geo")
    primitive = body_mesh["primitives"][0]
    positions = accessor_values(document, binary, primitive["attributes"]["POSITION"])
    uvs = accessor_values(document, binary, primitive["attributes"]["TEXCOORD_0"])
    indices = [item[0] for item in accessor_values(document, binary, primitive["indices"])]
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    width, height = size
    for offset in range(0, len(indices) - 2, 3):
        ids = indices[offset : offset + 3]
        points = [positions[index] for index in ids]
        center = tuple(sum(point[axis] for point in points) / 3 for axis in range(3))
        if not select(center):
            continue
        polygon = [
            (round(uvs[index][0] * width), round(uvs[index][1] * height))
            for index in ids
        ]
        draw.polygon(polygon, fill=255)
    return np.asarray(mask, dtype=np.uint8) > 0


def set_positions(document, binary, mesh_name: str, sx: float, sy: float, z_lift: float = 0.0):
    node = next(n for n in document["nodes"] if n.get("name") == mesh_name)
    primitive = document["meshes"][node["mesh"]]["primitives"][0]
    position_id = primitive["attributes"]["POSITION"]
    accessor = document["accessors"][position_id]
    view = document["bufferViews"][accessor["bufferView"]]
    stride = view.get("byteStride", 12)
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    values = accessor_values(document, binary, position_id)
    cx = (min(p[0] for p in values) + max(p[0] for p in values)) * 0.5
    cy = (min(p[1] for p in values) + max(p[1] for p in values)) * 0.5
    edited = []
    for i, (x, y, z) in enumerate(values):
        new = ((x - cx) * sx + cx, (y - cy) * sy + cy, z + z_lift)
        struct.pack_into("<fff", binary, offset + i * stride, *new)
        edited.append(new)
    accessor["min"] = [min(p[axis] for p in edited) for axis in range(3)]
    accessor["max"] = [max(p[axis] for p in edited) for axis in range(3)]

    normal_id = primitive["attributes"].get("NORMAL")
    if normal_id is None:
        return
    normal_accessor = document["accessors"][normal_id]
    normal_view = document["bufferViews"][normal_accessor["bufferView"]]
    normal_stride = normal_view.get("byteStride", 12)
    normal_offset = normal_view.get("byteOffset", 0) + normal_accessor.get("byteOffset", 0)
    for i, (nx, ny, nz) in enumerate(accessor_values(document, binary, normal_id)):
        nx, ny = nx / sx, ny / sy
        length = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        struct.pack_into("<fff", binary, normal_offset + i * normal_stride, nx / length, ny / length, nz / length)


def recolor_cap(texture: Image.Image):
    rgb = np.asarray(texture.convert("RGB"))
    hsv = np.asarray(texture.convert("HSV")).copy()
    height, width = hsv.shape[:2]
    yy, xx = np.ogrid[:height, :width]
    cap = (xx < width * 0.21) & (yy > height * 0.25) & (yy < height * 0.49)
    orange = cap & (hsv[..., 0] < 24) & (hsv[..., 1] > 72) & (hsv[..., 2] > 45)
    hsv[..., 0][orange] = 101  # deep green; stays distinct in every baked colour style
    hsv[..., 1][orange] = np.clip(hsv[..., 1][orange] * 0.72 + 24, 0, 165)
    hsv[..., 2][orange] = np.clip(hsv[..., 2][orange] * 0.76 + 10, 35, 190)
    return Image.fromarray(hsv.astype(np.uint8), "HSV").convert("RGB")


def recolor_face_atlas(texture: Image.Image, is_core=False):
    rgba = np.asarray(texture.convert("RGBA")).copy()
    height, width = rgba.shape[:2]
    yy, xx = np.ogrid[:height, :width]
    if is_core:
        # The game's compact expression strip places the two idle eyes at its left.
        eye_region = (xx < width * 0.20) & (yy > height * 0.20) & (yy < height * 0.82)
    else:
        eye_region = (xx < width * 0.20) & (yy > height * 0.90)
    r, g, b = [rgba[..., channel].astype(np.int16) for channel in range(3)]
    colored_iris = eye_region & (rgba[..., 3] > 20) & (r > 20) & (r < 190) & (g < 190) & (b < 190)
    warm_iris = colored_iris & (((r > g * 1.12) & (g > b * 1.08)) | ((g > r * 1.10) & (b > r * 1.10)))
    # A clear amber iris changes the face while keeping its original painted highlights.
    value = np.maximum(np.maximum(r, g), b).astype(np.float32)
    rgba[..., 0][warm_iris] = np.clip(value[warm_iris] * 1.04, 0, 255).astype(np.uint8)
    rgba[..., 1][warm_iris] = np.clip(value[warm_iris] * 0.60, 0, 255).astype(np.uint8)
    rgba[..., 2][warm_iris] = np.clip(value[warm_iris] * 0.18, 0, 255).astype(np.uint8)

    brow_region = (xx > width * 0.90) & (yy > (height * 0.10 if is_core else height * 0.90))
    dark = brow_region & (rgba[..., 3] > 20) & (r < 85) & (g < 85) & (b < 85)
    brow_value = np.maximum(np.maximum(r, g), b).astype(np.float32)
    rgba[..., 0][dark] = np.clip(brow_value[dark] * 0.72, 0, 255).astype(np.uint8)
    rgba[..., 1][dark] = np.clip(brow_value[dark] * 0.40, 0, 255).astype(np.uint8)
    rgba[..., 2][dark] = np.clip(brow_value[dark] * 0.28, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def redesign_body(texture: Image.Image, document, binary):
    image = texture.convert("RGB")
    width, height = image.size
    pixels = np.asarray(image).copy()

    sleeves = triangle_mask(
        document,
        binary,
        image.size,
        lambda p: 0.96 <= p[1] <= 1.49 and abs(p[0]) >= 0.20,
    )
    cuffs = triangle_mask(
        document,
        binary,
        image.size,
        lambda p: 0.94 <= p[1] <= 1.015 and abs(p[0]) >= 0.20,
    )
    sleeve_rgb = pixels.astype(np.float32) / 255.0
    maximum = sleeve_rgb.max(axis=2)
    minimum = sleeve_rgb.min(axis=2)
    luminance = sleeve_rgb[..., 0] * 0.2126 + sleeve_rgb[..., 1] * 0.7152 + sleeve_rgb[..., 2] * 0.0722
    neutral_sleeves = sleeves & ((maximum - minimum) < 0.20) & (luminance > 0.10)
    cream = np.clip(luminance * 0.72 + 0.38, 0.74, 0.94)
    for channel, factor in enumerate((1.0, 0.94, 0.78)):
        pixels[..., channel][neutral_sleeves] = np.clip(cream[neutral_sleeves] * factor * 255, 0, 255).astype(np.uint8)

    # Gold knit cuffs give the gray hoodie a clear varsity-jacket construction.
    cuff_luma = np.clip(luminance * 0.82 + 0.12, 0.12, 0.82)
    for channel, factor in enumerate((1.0, 0.67, 0.29)):
        pixels[..., channel][cuffs] = np.clip(cuff_luma[cuffs] * factor * 255, 0, 255).astype(np.uint8)

    image = Image.fromarray(pixels, "RGB")
    image = recolor_cap(image)

    # Replace the old cap lettering with one small sewn compass badge.
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((165, 620, 252, 671), radius=9, fill=(38, 76, 56), outline=(218, 194, 132), width=4)
    draw.line([(202, 659), (202, 633), (190, 646), (202, 633), (214, 646)], fill=(236, 220, 167), width=5, joint="curve")
    draw.line([(190, 658), (214, 658)], fill=(236, 220, 167), width=4)

    # Warm the dark hairline slightly without changing the skin shading.
    pixels = np.asarray(image).copy()
    x0, x1, y0, y1 = int(width * 0.40), int(width * 0.69), 0, int(height * 0.12)
    hair = pixels[y0:y1, x0:x1].astype(np.int16)
    dark_hair = (hair[..., 0] < 72) & (hair[..., 1] < 72) & (hair[..., 2] < 72) & (hair.max(axis=2) > 6)
    hair[..., 0][dark_hair] = np.clip(hair[..., 0][dark_hair] + 10, 0, 255)
    hair[..., 1][dark_hair] = np.clip(hair[..., 1][dark_hair] + 5, 0, 255)
    pixels[y0:y1, x0:x1] = hair.astype(np.uint8)
    return Image.fromarray(pixels, "RGB")


def encode_image(image: Image.Image, mime: str, size=None):
    if size and image.size != size:
        image = image.resize(size, Image.Resampling.LANCZOS)
    output = io.BytesIO()
    if mime == "image/jpeg":
        image.convert("RGB").save(output, format="JPEG", quality=94, optimize=True)
    else:
        image.save(output, format="PNG", optimize=True)
    return output.getvalue()


def update_model(path: Path, is_core=False):
    document, binary = read_glb(path)
    body_id = image_id_for_material(document, "Boy01_Body_MAT1")
    face_id = image_id_for_material(document, "Boy01_Eyes_MAT2")
    body_mime, body_bytes = extract_image(document, binary, body_id)
    face_mime, face_bytes = extract_image(document, binary, face_id)

    body_image = Image.open(io.BytesIO(body_bytes)).convert("RGB")
    if is_core:
        # Core already has the reduced 512 px body map. Use the designed source map at the same size.
        source_document, source_binary = read_glb(SOURCE)
        source_body_id = image_id_for_material(source_document, "Boy01_Body_MAT1")
        _, source_body_bytes = extract_image(source_document, source_binary, source_body_id)
        body_image = Image.open(io.BytesIO(source_body_bytes)).convert("RGB").resize(body_image.size, Image.Resampling.LANCZOS)
    else:
        body_image = redesign_body(body_image, document, binary)

    face_image = Image.open(io.BytesIO(face_bytes)).convert("RGBA")
    # Core's 1024x103 face atlas is the used source strip after UV remapping.
    face_image = recolor_face_atlas(face_image, is_core=is_core)

    replace_image(document, binary, body_id, encode_image(body_image, body_mime), body_mime)
    replace_image(document, binary, face_id, encode_image(face_image, face_mime), face_mime)

    scales = {"Boy01_Eyes_Geo": (0.86, 0.90, 0.004), "Boy01_Brows_Geo": (0.96, 0.94, 0.004), "h_Geo": (1.08, 1.0, 0.004)}
    for mesh_name, (sx, sy, z_lift) in scales.items():
        set_positions(document, binary, mesh_name, sx, sy, z_lift)
    encode_glb(path, document, binary)
    print(f"Updated {path}")


def main():
    TEMP.mkdir(parents=True, exist_ok=True)
    source_backup = TEMP / "player1-before-runner-redesign.glb"
    core_backup = TEMP / "core-before-runner-redesign.glb"
    if not source_backup.exists():
        shutil.copy2(SOURCE, source_backup)
    if not core_backup.exists():
        shutil.copy2(CORE, core_backup)
    update_model(SOURCE)
    update_model(CORE, is_core=True)
    print(f"Backups: {source_backup} and {core_backup}")


if __name__ == "__main__":
    main()
