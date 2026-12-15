"""Give the runner a friendly, teal-eyed smile directly in the GLB assets."""
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
FILES = [
    *sorted((ROOT / "art" / "source-glb").glob("player1*.glb")),
    ROOT / "public" / "assets" / "core.glb",
]
FACE_MESHES = ("Boy01_Brows_Geo", "Boy01_Eyes_Geo", "h_Geo")
UV_OFFSET = 0.6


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


def texture_bytes(document, binary, image):
    view = document["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return binary[start : start + view["byteLength"]]


def recolor_iris(data: bytes) -> tuple[bytes, int]:
    with Image.open(io.BytesIO(data)) as source:
        rgba = np.asarray(source.convert("RGBA"), dtype=np.uint8).copy()
    height, width = rgba.shape[:2]
    rgb = rgba[..., :3].astype(np.float32) / 255.0
    high = rgb.max(axis=2)
    low = rgb.min(axis=2)
    delta = high - low
    saturation = np.divide(delta, high, out=np.zeros_like(delta), where=high > 0)
    hue = np.zeros_like(delta)
    mask = delta > 0
    red, green, blue = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    is_r = mask & (high == red)
    is_g = mask & ~is_r & (high == green)
    is_b = mask & ~is_r & ~is_g
    hue[is_r] = ((green[is_r] - blue[is_r]) / delta[is_r]) % 6.0
    hue[is_g] = (blue[is_g] - red[is_g]) / delta[is_g] + 2.0
    hue[is_b] = (red[is_b] - green[is_b]) / delta[is_b] + 4.0
    hue /= 6.0

    # UV v=.90-1.00 maps to image rows .00-.10. Restrict hue changes to the iris area.
    region = np.zeros((height, width), dtype=bool)
    region[: int(height * 0.10), : int(width * 0.20)] = True
    brown_iris = region & (hue >= 0.025) & (hue <= 0.13) & (saturation > 0.20) & (high > 0.12) & (high < 0.66)
    count = int(brown_iris.sum())
    if count:
        hsv = np.asarray(Image.fromarray(rgba, "RGBA").convert("RGB").convert("HSV"), dtype=np.uint8).copy()
        hsv[..., 0][brown_iris] = 137  # blue-green teal
        hsv[..., 1][brown_iris] = np.maximum(hsv[..., 1][brown_iris], 125)
        recolored = np.asarray(Image.fromarray(hsv, "HSV").convert("RGB"), dtype=np.uint8)
        rgba[..., :3][brown_iris] = recolored[brown_iris]

    output = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(output, format="PNG", optimize=True)
    return output.getvalue(), count


def update_face_uv(document, binary):
    meshes = {mesh.get("name"): mesh for mesh in document["meshes"]}
    changed = 0
    for name in FACE_MESHES:
        mesh = meshes.get(name)
        if mesh is None:
            raise ValueError(f"Missing face mesh {name}")
        for primitive in mesh["primitives"]:
            for attribute, accessor_id in primitive["attributes"].items():
                if not attribute.startswith("TEXCOORD_"):
                    continue
                accessor = document["accessors"][accessor_id]
                view = document["bufferViews"][accessor["bufferView"]]
                start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
                stride = view.get("byteStride", 8)
                values = [struct.unpack_from("<ff", binary, start + i * stride) for i in range(accessor["count"])]
                minimum = min(v for _, v in values)
                maximum = max(v for _, v in values)
                if minimum >= 0.85 and maximum <= 1.0:
                    continue  # Already uses the new expression row.
                if minimum >= 0.25 and maximum <= 0.42:
                    offset = UV_OFFSET
                elif minimum >= 0 and maximum <= 0.15:
                    offset = 0.9 - minimum
                else:
                    raise ValueError(f"Unexpected UV range on {name}/{attribute}: {minimum:.3f}..{maximum:.3f}")
                for i, (u, v) in enumerate(values):
                    struct.pack_into("<ff", binary, start + i * stride, u, v + offset)
                changed += 1
    return binary, changed


def update_source_file(path: Path):
    document, binary = read_glb(path)
    binary, uv_sets = update_face_uv(document, bytearray(binary))
    image = next((item for item in document["images"] if item.get("name") == "Boy01_FacialAnimMap"), None)
    if image is None:
        raise ValueError(f"Missing facial atlas in {path}")
    face_data, recolored = recolor_iris(texture_bytes(document, binary, image))
    if recolored:
        offset = (len(binary) + 3) & ~3
        binary += b"\0" * (offset - len(binary)) + face_data
        document["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(face_data)})
        image["bufferView"] = len(document["bufferViews"]) - 1
    encode_glb(path, document, bytes(binary))
    if uv_sets or recolored:
        print(f"{path.relative_to(ROOT)}: updated {uv_sets} face UV sets; recolored {recolored} iris pixels")
    else:
        print(f"{path.relative_to(ROOT)}: already redesigned")


def make_core_face(path: Path, source_path: Path):
    document, binary = read_glb(path)
    source_doc, source_binary = read_glb(source_path)
    source_image = next(item for item in source_doc["images"] if item.get("name") == "Boy01_FacialAnimMap")
    with Image.open(io.BytesIO(texture_bytes(source_doc, source_binary, source_image))) as source_atlas:
        atlas = source_atlas.convert("RGBA")
        width, height = atlas.size

        # Match build_assets.py's face crop, accounting for the GLB-to-PNG vertical flip.
        us, vs = [], []
        for name in FACE_MESHES:
            mesh = next(mesh for mesh in source_doc["meshes"] if mesh.get("name") == name)
            for primitive in mesh["primitives"]:
                accessor = source_doc["accessors"][primitive["attributes"]["TEXCOORD_0"]]
                view = source_doc["bufferViews"][accessor["bufferView"]]
                start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
                stride = view.get("byteStride", 8)
                for index in range(accessor["count"]):
                    u, v = struct.unpack_from("<ff", source_binary, start + index * stride)
                    us.append(u)
                    vs.append(v)
        u0, u1 = max(0.0, min(us)), min(1.0, max(us))
        v0, v1 = max(0.0, min(vs)), min(1.0, max(vs))
        x0 = max(0, int(u0 * width) - 4)
        x1 = min(width, int(np.ceil(u1 * width)) + 4)
        y0 = max(0, int((1.0 - v1) * height) - 4)
        y1 = min(height, int(np.ceil((1.0 - v0) * height)) + 4)
        face = atlas.crop((x0, y0, x1, y1))

    image = next((item for item in document["images"] if item.get("name") == "face"), None)
    if image is None:
        raise ValueError(f"Missing compiled face texture in {path}")
    old_data = texture_bytes(document, binary, image)
    with Image.open(io.BytesIO(old_data)) as old:
        target_size = old.size
        old_rgba = np.asarray(old.convert("RGBA"))
    face = face.resize(target_size, Image.Resampling.LANCZOS)
    new_rgba = np.asarray(face)
    if np.array_equal(old_rgba, new_rgba):
        print(f"{path.relative_to(ROOT)}: face texture already redesigned")
        return
    output = io.BytesIO()
    face.save(output, format="PNG", optimize=True)
    offset = (len(binary) + 3) & ~3
    binary += b"\0" * (offset - len(binary)) + output.getvalue()
    document["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": output.tell()})
    image["bufferView"] = len(document["bufferViews"]) - 1
    image["mimeType"] = "image/png"
    encode_glb(path, document, bytes(binary))
    print(f"{path.relative_to(ROOT)}: replaced face atlas with the new expression")


def main():
    for path in FILES[:-1]:
        update_source_file(path)
    make_core_face(FILES[-1], ROOT / "art" / "source-glb" / "player1.glb")


if __name__ == "__main__":
    main()
