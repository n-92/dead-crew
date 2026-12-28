"""Shrinks an exported GLB by storing normals as whole numbers. Every browser three.js runs in can read them."""
import json
import struct
from array import array


def pack(path):
    data = open(path, "rb").read()
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + length])
    blob = data[28 + length:]
    normals = {p["attributes"]["NORMAL"] for m in gltf["meshes"] for p in m["primitives"]}
    out = bytearray()
    views = []
    for i, accessor in enumerate(gltf["accessors"]):
        view = gltf["bufferViews"][accessor["bufferView"]]
        assert "byteStride" not in view and not accessor.get("byteOffset"), "the exporter packs one accessor per view"
        start = view.get("byteOffset", 0)
        raw = blob[start:start + view["byteLength"]]
        fresh = {k: v for k, v in view.items() if k != "byteOffset"}
        if i in normals:
            floats = array("f", raw)
            small = array("b")
            for k in range(0, len(floats), 3):
                small.extend([max(-127, min(127, round(v * 127))) for v in floats[k:k + 3]] + [0])
            raw = small.tobytes()
            fresh["byteStride"] = 4
            accessor.update(componentType=5120, normalized=True)
        accessor["bufferView"] = len(views)
        views.append({**fresh, "byteOffset": len(out), "byteLength": len(raw)})
        out += raw + b"\0" * (-len(raw) % 4)
    gltf["bufferViews"] = views
    gltf["buffers"] = [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        gltf[key] = sorted({*gltf.get(key, []), "KHR_mesh_quantization"})
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + out)
