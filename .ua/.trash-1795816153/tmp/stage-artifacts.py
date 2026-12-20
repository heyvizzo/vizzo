from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sys

root = Path.cwd()
intermediate = root / ".ua/intermediate"
temp = root / ".ua/tmp"

def load(path):
    return json.loads(path.read_text())

def save(path, payload):
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")

file_types = {"file", "config", "document", "service", "pipeline", "table", "schema", "resource", "endpoint"}
scan = load(intermediate / "scan-result.json")
graph = load(intermediate / "assembled-graph.json")
files = {n["filePath"]: n for n in graph["nodes"] if n["type"] in file_types}
node_ids = {node["id"] for node in graph["nodes"]}
utc_now = datetime.now(timezone.utc).isoformat(timespec="seconds")
layers = load(intermediate / "layers.json")
if isinstance(layers, dict):
    layers = layers["layers"]
label_path = intermediate / "container-labels.json"
labels = {}
if label_path.is_file():
    try:
        payload = load(label_path)
        if isinstance(payload, dict):
            payload = payload.get("layers", payload.get("containerLabels", []))
        labels = {entry["layerId"]: entry["labels"] for entry in payload}
    except (TypeError, KeyError, ValueError) as error:
        print(f"Optional container labels could not be loaded: {error}")

def layer_ref(value):
    if isinstance(value, dict):
        value = value["id"]
    if value in node_ids:
        return value
    if value in files:
        return files[value]["id"]
    return None

for layer in layers:
    layer.setdefault("id", "layer:" + re.sub(r"[^a-z0-9]+", "-", layer["name"].lower()).strip("-"))
    ids = layer.pop("nodes", layer.get("nodeIds", []))
    layer["nodeIds"] = list(dict.fromkeys(i for value in ids if (i := layer_ref(value))))
    local_ids = set(layer["nodeIds"])
    additions = []
    for label in labels.get(layer["id"], []):
        members = list(dict.fromkeys(i for value in label["nodeIds"] if (i := layer_ref(value)) in local_ids))
        if label["name"].strip() and len(members) >= 2:
            additions.append({"name": label["name"], "nodeIds": members})
    if additions:
        layer["containerLabels"] = additions

tour = load(intermediate / "tour.normalized.json")
save(intermediate / "assembled-graph.json", dict(
    version="1.0.0",
    project=dict(name=scan["name"], description=scan["description"].split(" Note: this project has over 100 source files;")[0],
                 languages=scan["languages"], frameworks=scan["frameworks"], analyzedAt=utc_now,
                 gitCommitHash=(temp / "current-head.txt").read_text().strip()),
    nodes=graph["nodes"], edges=graph["edges"], layers=layers, tour=tour,
))

if "--graph-only" in sys.argv:
    raise SystemExit(0)

raw_lessons = list(sorted(intermediate.glob("code-lessons.detailed.*.json")))
if (intermediate / "code-lessons.json").is_file():
    raw_lessons.append(intermediate / "code-lessons.json")
if not raw_lessons:
    raise SystemExit("No detailed lessons staged")
lessons = {}
line_counts = {entry["path"]: entry["sizeLines"] for entry in scan["files"]}
tour_orders = {step["order"] for step in tour}
anchor_by_id = {}
for step in tour:
    for node_id in step["nodeIds"]:
        anchor_by_id.setdefault(node_id, step["order"])
for path in raw_lessons:
    raw = load(path)
    for file, lesson in raw.get("files", raw).items():
        if file in lessons:
            print(f"Duplicate lesson entry for {file}; keeping the first")
            continue
        if file not in files:
            print(f"Ignored unknown lesson path {file}")
            continue
        valid_sections = []
        last_end = 0
        for section in lesson.get("sections", []):
            line_range = section.get("lineRange", [])
            if len(line_range) != 2 or not all(isinstance(n, int) for n in line_range):
                print(f"Ignored invalid lesson range in {file}")
                continue
            start, end = line_range
            if not last_end < start <= end <= line_counts[file] or not section.get("title") or not section.get("explanation"):
                print(f"Ignored invalid lesson section in {file}: {line_range}")
                continue
            if section.get("tourOrder") not in tour_orders:
                section.pop("tourOrder", None)
            valid_sections.append(section)
            last_end = end
        entry = {"overview": lesson.get("overview") or files[file]["summary"], "sections": valid_sections[:10]}
        lessons[file] = entry

missing = [path for path, node in files.items() if node["id"] in anchor_by_id and not lessons.get(path, {}).get("sections")]
if missing:
    raise SystemExit(f"Missing detailed source sections for {missing}")

for path, node in files.items():
    if path not in lessons:
        lessons[path] = {"overview": node["summary"], "sections": []}
save(intermediate / "code-lessons.normalized.json", dict(version=1, generatedAt=utc_now, files=lessons))
detailed = sum(bool(lesson["sections"]) for lesson in lessons.values())
print(f"Staged {detailed} detailed lessons and {len(lessons) - detailed} file overviews")
