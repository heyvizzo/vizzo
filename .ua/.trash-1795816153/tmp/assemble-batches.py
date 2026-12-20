from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import sys

root = Path.cwd()
temp = root / ".ua/tmp"
intermediate = root / ".ua/intermediate"

def load(path):
    return json.loads(path.read_text())

def save(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")

def tests(path):
    return bool(re.search(r"(?:\.(?:test|spec)\.|(?:^|/)smoke-|/__tests__/)", path))

def node_type(item):
    path = item["path"]
    return {"config": "config", "docs": "document", "infra": "pipeline",
            "data": {"sql": "table", "graphql": "schema", "proto": "schema"}.get(item["language"], "file")
            }.get(item["fileCategory"], "file")

def complexity(lines):
    if lines > 200:
        return "complex"
    if lines >= 50:
        return "moderate"
    return "simple"

def words(name):
    name = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", name)
    return re.sub(r"([a-z\d])([A-Z])", r"\1 \2", name).replace("-", " ").replace("_", " ")

def file_tags(item):
    path = item["path"]
    parts = Path(path).parts
    topic = parts[1] if len(parts) > 2 else parts[0] if len(parts) > 1 else "project"
    category_tags = {"docs": "documentation", "config": "configuration", "script": "automation",
                     "markup": "interface", "infra": "infrastructure", "data": "data"}
    role = "test" if tests(path) else category_tags.get(item["fileCategory"], "implementation")
    return list(dict.fromkeys((role, parts[0] if len(parts) > 1 else "project",
                               topic, item["language"])))

verified_assets = {
    "af": "Editable Affinity artwork for Vizzo’s brand and app identity.",
    "dmg": "Disk image containing editable app icon templates for the branding workflow.",
    "wav": "Recorded audio fixture replayed by speech smoke tests and benchmarks.",
}

def fallback(item, structure):
    path = item["path"]
    if item["language"] in verified_assets:
        return verified_assets[item["language"]]
    subject = words(Path(path).name.split(".")[0])
    if tests(path):
        return f"Exercises {subject.removeprefix('smoke ')} behavior and expected outcomes."
    sections = [s["heading"] for s in structure.get("sections", []) if s.get("heading")][:4]
    if sections:
        return "Covers " + ", ".join(f"“{section}”" for section in sections) + "."
    exports = [s["name"] for s in structure.get("exports", [])][:4]
    if exports:
        return "Provides " + ", ".join(f"`{name}`" for name in exports) + f" for the {Path(path).parent.name or 'project'} subsystem."
    return f"{subject[:1].upper() + subject[1:]} {item['fileCategory']} in the {Path(path).parent.as_posix()} directory."

def symbol_summary(symbol, calls, kind):
    name = symbol["name"]
    if kind == "class":
        methods = symbol.get("methods", [])[:4]
        surface = methods or symbol.get("properties", [])[:4]
        detail = ", ".join(f"`{m}`" for m in surface)
        return f"Encapsulates {words(name).lower()} behavior and exposes {detail}." if detail else f"Defines the `{name}` type and its contract."
    activity = words(name).lower()
    params = symbol.get("params", [])
    expected = [p for p in params if len(p) < 45][:4]
    pieces = [f"`{p}`" for p in expected]
    if name.startswith(("create", "build", "resolve", "parse", "read", "write", "format", "normalize", "is", "has", "start", "install", "handle", "load", "save", "run", "render", "open", "close")) and " " in activity:
        if activity.startswith(("is ", "has ")):
            description = "Checks whether " + activity
        else:
            verb, _, noun = activity.partition(" ")
            present = {"parse": "Parses", "resolve": "Resolves", "create": "Creates", "close": "Closes", "normalize": "Normalizes", "write": "Writes", "save": "Saves"}.get(verb, verb.capitalize() + "s")
            description = present + " " + noun
    else:
        description = f"Implements the `{name}` operation"
    if pieces:
        description += " using " + ", ".join(pieces)
    elif calls:
        description += " through " + ", ".join(f"`{callee}`" for callee in list(dict.fromkeys(calls))[:3])
    return description + "."

def edge(source, target, kind, weight):
    return dict(source=source, target=target, type=kind, weight=weight, direction="forward")

scan = load(intermediate / "scan-result.json")
batches = load(intermediate / "batches.json")["batches"]
file_ids = {item["path"]: f"{node_type(item)}:{item['path']}" for item in scan["files"]}
all_semantics = {}
extra_semantic_edges = defaultdict(list)
for sidecar in sorted(temp.glob("semantics-*.json")):
    all_semantics.update(load(sidecar))
for sidecar in sorted(temp.glob("semantic-edges-*.json")):
    for entry in load(sidecar):
        extra_semantic_edges[entry["sourcePath"]].append(entry)

structures = {}
read_errors = set()
for batch in batches:
    index = batch["batchIndex"]
    result = load(temp / f"ua-file-extract-results-{index}.json")
    assert result["scriptCompleted"], f"Structure extraction incomplete for {index}"
    structures.update((item["path"], item) for item in result["results"])
    read_errors.update(err["path"] for err in result.get("filesUnreadable", []))

symbol_nodes = defaultdict(list)
exported_nodes = defaultdict(dict)
for path, item in structures.items():
    if item["fileCategory"] not in ("code", "script"):
        continue
    exports = {entry["name"] for entry in item.get("exports", [])}
    calls_by_symbol = defaultdict(list)
    for call in item.get("callGraph", []):
        calls_by_symbol[call["caller"]].append(call["callee"])
    group = all_semantics.get(path, {})
    symbol_semantics = group.get("symbols", {}) if isinstance(group, dict) else {}
    for field, kind in (("functions", "function"), ("classes", "class")):
        by_name = {}
        for declaration in item.get(field, []):
            name = declaration["name"]
            start, end = declaration["startLine"], declaration["endLine"]
            count = end - start + 1
            if kind == "function" and count < 10 and (count < 2 or name not in exports):
                continue
            if kind == "class" and count < 20 and len(declaration.get("methods", [])) < 2 and name not in exports:
                continue
            if name in by_name and count <= by_name[name][0]:
                continue
            by_name[name] = (count, declaration)
        for name, (count, declaration) in by_name.items():
            summary = symbol_semantics.get(name) or symbol_summary(declaration, calls_by_symbol[name], kind)
            tags = [kind, "exported" if name in exports else "local", "test" if tests(path) else item["language"]]
            node = dict(id=f"{kind}:{path}:{name}", type=kind, name=name, filePath=path, summary=summary,
                        lineRange=[declaration["startLine"], declaration["endLine"]],
                        tags=tags, complexity=complexity(count))
            symbol_nodes[path].append(node)
            if name in exports:
                exported_nodes[path][name] = node["id"]

fallback_paths = []
doc_reference = re.compile(r"`([^\x60\n]+)`|\]\(((?:\.{1,2}/)?[\w./-]+\.[\w]+)(?:#[^\s)]+)?\)")
weights = {"documents": 0.5, "configures": 0.6, "depends_on": 0.6, "deploys": 0.7, "related": 0.5}
for batch in batches:
    nodes, edges = [], []
    index = batch["batchIndex"]
    print(f"Analyzing batch {index}/{len(batches)} ({', '.join(f['path'] for f in batch['files'][:3])}{', …' if len(batch['files']) > 3 else ''})")
    for item in batch["files"]:
        path = item["path"]
        if path in read_errors:
            continue
        structure = structures.get(path, {})
        content = all_semantics.get(path)
        if isinstance(content, str):
            content = {"summary": content}
        if not content:
            fallback_paths.append(path)
            content = {}
        identifier = file_ids[path]
        tags = content.get("tags") or file_tags(item)
        if item["language"] in verified_assets:
            tags = ["asset", "fixture" if path.startswith("fixtures/") else "branding", item["language"]]
        file_complexity = content.get("complexity") or complexity(structure.get("nonEmptyLines", item["sizeLines"]))
        if item["language"] in verified_assets:
            file_complexity = "simple"
        nodes.append(dict(id=identifier, type=node_type(item), name=Path(path).name, filePath=path,
                          summary=content.get("summary") or fallback(item, structure), tags=tags, complexity=file_complexity))
        imports = batch["batchImportData"].get(path, [])
        edges.extend(edge(identifier, file_ids[target], "imports", 0.7) for target in imports)
        if tests(path):
            edges.extend(edge(file_ids[target], identifier, "tested_by", 0.5)
                         for target in imports if not tests(target) and Path(path).stem.rsplit(".", 1)[0] == Path(target).stem)
        local_functions = {n["name"]: n["id"] for n in symbol_nodes[path] if n["type"] == "function"}
        all_local_functions = {f["name"] for f in structure.get("functions", [])}
        for symbol in symbol_nodes[path]:
            nodes.append(symbol)
            edges.append(edge(identifier, symbol["id"], "contains", 1.0))
            if symbol["id"] in exported_nodes[path].values():
                edges.append(edge(identifier, symbol["id"], "exports", 0.8))
        for call in structure.get("callGraph", []):
            caller, callee = call["caller"], call["callee"]
            if caller not in local_functions or not re.fullmatch(r"[\w$]+", callee):
                continue
            target = local_functions.get(callee)
            if not target and callee not in all_local_functions:
                possibilities = [exported_nodes[p][callee] for p in imports if callee in exported_nodes[p]
                                 and exported_nodes[p][callee].startswith("function:")]
                if len(possibilities) == 1:
                    target = possibilities[0]
            if target:
                edges.append(edge(local_functions[caller], target, "calls", 0.8))
        if node_type(item) == "document":
            text = (root / path).read_text(errors="replace")
            references = set()
            for match in doc_reference.finditer(text):
                ref = (match[1] or match[2]).strip().split(":")[0]
                if ref in file_ids and ref != path:
                    references.add(ref)
                elif re.fullmatch(r"\.?\.?/?[\w./-]+\.[\w]+", ref):
                    candidate = (root / path).parent.joinpath(ref).resolve()
                    if candidate.is_relative_to(root) and candidate.relative_to(root).as_posix() in file_ids:
                        target = candidate.relative_to(root).as_posix()
                        if target != path:
                            references.add(target)
            edges.extend(edge(identifier, file_ids[target], "documents", 0.5) for target in sorted(references))
        for entry in extra_semantic_edges[path]:
            if entry["targetPath"] in file_ids and entry["type"] in weights:
                edges.append(edge(identifier, file_ids[entry["targetPath"]], entry["type"], weights[entry["type"]]))
    edge_map = {(e["source"], e["target"], e["type"]): e for e in edges}
    save(intermediate / f"batch-{index}.json", dict(nodes=nodes, edges=list(edge_map.values())))

print(f"Semantic coverage: {len(file_ids) - len(fallback_paths)}/{len(file_ids)} curated file summaries.")
print(f"Structural results: {len(structures)}/{len(file_ids)} paths.")
save(temp / "batch-report.json", dict(fallbackPaths=fallback_paths, unreadablePaths=sorted(read_errors)))
