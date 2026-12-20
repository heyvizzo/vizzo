const fs = require('node:fs');
const { version, project, nodes, edges, layers, tour } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const scan = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const issues = [];
const warnings = [];
const fileTypes = new Set(['file', 'config', 'document', 'service', 'pipeline', 'table', 'schema', 'resource', 'endpoint']);
const nodeTypes = new Set([...fileTypes, 'class', 'function', 'module', 'concept']);
const edgeTypes = new Set(['imports', 'exports', 'contains', 'inherits', 'implements', 'calls', 'subscribes', 'publishes', 'middleware',
  'reads_from', 'writes_to', 'transforms', 'validates', 'depends_on', 'tested_by', 'configures', 'related', 'similar_to', 'deploys',
  'serves', 'provisions', 'triggers', 'migrates', 'documents', 'routes', 'defines_schema']);
const count = (items, key) => items.reduce((totals, item) => {
  totals[item[key]] = (totals[item[key]] ?? 0) + 1;
  return totals;
}, {});

if (version !== '1.0.0' || !project?.name || !project?.gitCommitHash) issues.push('Missing project metadata');
const nodeIds = new Set();
const files = new Map();
for (const node of nodes) {
  if (!nodeTypes.has(node.type) || !node.id?.startsWith(node.type + ':') || !node.name || !node.summary
      || !node.tags?.length || !['simple', 'moderate', 'complex'].includes(node.complexity)) {
    issues.push('Invalid node ' + node.id);
  }
  if (nodeIds.has(node.id)) issues.push('Duplicate node ' + node.id);
  nodeIds.add(node.id);
  if (fileTypes.has(node.type)) {
    if (!node.filePath || files.has(node.filePath)) issues.push('Invalid or duplicate file path ' + node.filePath);
    files.set(node.filePath, node.id);
  } else if (['function', 'class'].includes(node.type)) {
    const [start, end] = node.lineRange ?? [];
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
      issues.push('Invalid line range for ' + node.id);
    }
  }
}
const edgeKeys = new Set();
const activity = new Set();
for (const edge of edges) {
  if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target) || !edgeTypes.has(edge.type)
      || !['forward', 'backward', 'bidirectional'].includes(edge.direction)
      || !Number.isFinite(edge.weight) || edge.weight < 0 || edge.weight > 1) issues.push('Invalid edge ' + JSON.stringify(edge));
  const key = JSON.stringify([edge.source, edge.target, edge.type]);
  if (edgeKeys.has(key)) issues.push('Duplicate edge ' + key);
  edgeKeys.add(key);
  activity.add(edge.source);
  activity.add(edge.target);
}
const assigned = new Set();
for (const layer of layers) {
  if (!layer.id?.startsWith('layer:') || !layer.name || !layer.description || !layer.nodeIds?.length) issues.push('Invalid layer ' + layer.id);
  for (const id of layer.nodeIds) {
    if (!nodeIds.has(id)) issues.push('Unknown node in layer ' + id);
    if (assigned.has(id)) issues.push('Overlapping layer assignment ' + id);
    assigned.add(id);
  }
}
const inventory = new Set(scan.files.map(file => file.path));
for (const path of inventory) {
  if (!files.has(path)) issues.push('Missing scanned path ' + path);
  else if (!assigned.has(files.get(path))) issues.push('Unassigned file node ' + files.get(path));
  for (const target of scan.importMap[path] ?? []) {
    const key = JSON.stringify([files.get(path), files.get(target), 'imports']);
    if (!edgeKeys.has(key)) issues.push('Missing scanned import ' + key);
  }
}
for (const [path, id] of files) {
  if (!inventory.has(path)) issues.push('Unknown file path ' + path);
  if (!activity.has(id)) warnings.push('File has no mapped edges ' + path);
}
const tourOrders = new Set();
for (const step of tour) {
  if (!Number.isInteger(step.order) || step.order < 1 || tourOrders.has(step.order) || !step.title
      || !step.description || !step.nodeIds?.length) issues.push('Invalid tour step ' + step.order);
  tourOrders.add(step.order);
  for (const id of step.nodeIds) if (!nodeIds.has(id)) issues.push('Unknown node in tour ' + id);
}
const stats = {
  files: files.size, nodes: nodes.length, edges: edges.length, layers: layers.length, tourSteps: tour.length,
  nodeTypes: count(nodes, 'type'), edgeTypes: count(edges, 'type'), fileCategories: count(scan.files, 'fileCategory'),
};
fs.writeFileSync(process.argv[4], JSON.stringify({ issues, warnings, stats }, null, 2) + '\n');
console.log(JSON.stringify({ issues, isolatedFiles: warnings.length, stats }, null, 2));
process.exitCode = issues.length ? 1 : 0;
