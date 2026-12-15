"""Remove the detached glasses temples from the runner source GLB geometry."""
import json
import struct
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FILES = [
    *sorted((ROOT / "art" / "source-glb").glob("player1*.glb")),
    ROOT / "public" / "assets" / "core.glb",
]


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


def read_accessor(document, binary, accessor_id):
    accessor = document["accessors"][accessor_id]
    view = document["bufferViews"][accessor["bufferView"]]
    formats = {5121: "B", 5123: "H", 5125: "I", 5126: "f"}
    fmt = formats[accessor["componentType"]]
    components = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    element_size = struct.calcsize("<" + fmt) * components
    stride = view.get("byteStride", element_size)
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    result = []
    for index in range(accessor["count"]):
        values = struct.unpack_from("<" + fmt * components, binary, start + index * stride)
        result.append(values[0] if components == 1 else values)
    return result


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


def temple_components(positions, indices):
    adjacency = [set() for _ in positions]
    for start in range(0, len(indices), 3):
        triangle = indices[start : start + 3]
        if len(triangle) != 3:
            continue
        for vertex in triangle:
            adjacency[vertex].update(other for other in triangle if other != vertex)

    visited = set()
    matches = []
    for vertex in range(len(positions)):
        if vertex in visited or not adjacency[vertex]:
            continue
        stack = [vertex]
        visited.add(vertex)
        component = []
        while stack:
            current = stack.pop()
            component.append(current)
            for neighbor in adjacency[current]:
                if neighbor not in visited:
                    visited.add(neighbor)
                    stack.append(neighbor)

        if len(component) != 4:
            continue
        points = [positions[index] for index in component]
        bounds = [(min(p[axis] for p in points), max(p[axis] for p in points)) for axis in range(3)]
        x_min, x_max = bounds[0]
        y_min, y_max = bounds[1]
        z_min, z_max = bounds[2]
        if (
            0.13 <= abs((x_min + x_max) / 2) <= 0.20
            and 1.58 <= y_min <= y_max <= 1.62
            and z_max - z_min >= 0.20
        ):
            matches.append((set(component), bounds))
    return matches


def remove_arms(path: Path):
    document, binary = read_glb(path)
    body = next(mesh for mesh in document["meshes"] if mesh.get("name") == "Boy01_Body_Geo")
    primitive = body["primitives"][0]
    positions = read_accessor(document, binary, primitive["attributes"]["POSITION"])
    old_accessor_id = primitive["indices"]
    old_accessor = document["accessors"][old_accessor_id]
    indices = read_accessor(document, binary, old_accessor_id)
    matches = temple_components(positions, indices)

    if not matches:
        print(f"{path.relative_to(ROOT)}: already clear")
        return
    if len(matches) != 2:
        raise ValueError(f"Expected two glasses temples in {path}, found {len(matches)}")

    arm_vertices = set().union(*(component for component, _ in matches))
    filtered = [
        indices[start : start + 3]
        for start in range(0, len(indices), 3)
        if not arm_vertices.intersection(indices[start : start + 3])
    ]
    removed_triangles = len(indices) // 3 - len(filtered)
    if removed_triangles == 0:
        raise ValueError(f"Glasses temples found but no triangles removed in {path}")
    filtered_indices = [index for triangle in filtered for index in triangle]

    component_type = old_accessor["componentType"]
    fmt = {5121: "B", 5123: "H", 5125: "I"}[component_type]
    index_data = struct.pack("<" + fmt * len(filtered_indices), *filtered_indices)
    aligned_offset = (len(binary) + 3) & ~3
    binary += b"\0" * (aligned_offset - len(binary)) + index_data
    document["bufferViews"].append({
        "buffer": 0,
        "byteOffset": aligned_offset,
        "byteLength": len(index_data),
        "target": 34963,
    })
    new_accessor = dict(old_accessor)
    new_accessor.update({
        "bufferView": len(document["bufferViews"]) - 1,
        "byteOffset": 0,
        "count": len(filtered_indices),
        "min": [min(filtered_indices)],
        "max": [max(filtered_indices)],
    })
    document["accessors"].append(new_accessor)
    primitive["indices"] = len(document["accessors"]) - 1
    encode_glb(path, document, binary)
    print(f"{path.relative_to(ROOT)}: removed {removed_triangles} triangles from glasses arms")


def main():
    for path in FILES:
        remove_arms(path)


if __name__ == "__main__":
    main()
