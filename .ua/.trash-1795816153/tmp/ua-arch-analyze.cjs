const fs = require('node:fs');

const [inputPath, outputPath] = process.argv.slice(2);
const {fileNodes, importEdges, allEdges} = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const byId = Object.fromEntries(fileNodes.map(node => [node.id, node]));
const pathParts = fileNodes.map(node => node.filePath.split('/'));
const common = pathParts[0].slice(0, -1);
while (common.length && !pathParts.every(parts => parts.slice(0, common.length).join('/') === common.join('/'))) {
  common.pop();
}
const group = node => {
  const parts = node.filePath.split('/').slice(common.length);
  return parts.length > 1 ? parts[0] : '(root)';
};
const groupIds = Object.fromEntries(fileNodes.map(node => [node.id, group(node)]));
function grouped(key) {
  const result = {};
  for (const node of fileNodes) (result[key(node)] ??= []).push(node.id);
  return result;
}
function count(map, key) {
  map[key] = (map[key] ?? 0) + 1;
}
const directoryGroups = grouped(group);
const nodeTypeGroups = grouped(node => node.type);
const fileFanIn = Object.fromEntries(fileNodes.map(node => [node.id, 0]));
const fileFanOut = {...fileFanIn};
const frequency = {};
const intraGroupDensity = Object.fromEntries(Object.keys(directoryGroups).map(group => [group, {internalEdges: 0, totalEdges: 0, density: 0}]));
const importsFrom = {};
for (const {source, target} of importEdges) {
  const from = groupIds[source];
  const to = groupIds[target];
  fileFanIn[target]++;
  fileFanOut[source]++;
  (importsFrom[source] ??= []).push(target);
  count(frequency, JSON.stringify([from, to]));
  intraGroupDensity[from].totalEdges++;
  if (from === to) intraGroupDensity[from].internalEdges++;
  else intraGroupDensity[to].totalEdges++;
}
for (const stats of Object.values(intraGroupDensity)) stats.density = stats.internalEdges / (stats.totalEdges || 1);
const interGroupImports = Object.entries(frequency).map(([key,count])=> {
  const [from,to]=JSON.parse(key);
  return {from,to,count};
}).filter(row => row.from !== row.to).sort((a,b)=>b.count-a.count);
const dependencyDirection = interGroupImports.filter(({from,to,count})=>count > (frequency[JSON.stringify([to,from])] ?? 0)).map(({from,to})=>({dependent:from,dependsOn:to}));
const crossCategory = {};
const nonCodeLinks = [];
const documentedGroups = new Set();
for (const {source,target,type} of allEdges) {
  const fromType = byId[source].type;
  const toType = byId[target].type;
  if (fromType !== toType) {
    count(crossCategory, JSON.stringify([fromType,toType,type]));
    nonCodeLinks.push({source,target,type});
  }
  if (type === 'documents' && fromType === 'document') documentedGroups.add(groupIds[target]);
}
for (const node of fileNodes.filter(node => /(?:^|\/)README\.(md|rst)$/i.test(node.filePath))) documentedGroups.add(group(node));
const paths = fileNodes.map(node => node.filePath);
const infraFiles = fileNodes.filter(node=>['service','pipeline','resource'].includes(node.type)).map(node=>node.filePath);
const deploymentTopology = {
  hasDockerfile: paths.some(path => /(?:^|\/)Dockerfile(?:\.|$)/.test(path)),
  hasCompose: paths.some(path => /(?:^|\/)(?:docker-)?compose\./.test(path)),
  hasK8s: paths.some(path => /(?:^|\/)(?:kubernetes|k8s)\//.test(path)),
  hasTerraform: paths.some(path => /\.tf$/.test(path)),
  hasCI: fileNodes.some(node => node.type === 'pipeline'),
  infraFiles,
};
const dataPipeline = {
  schemaFiles: (nodeTypeGroups.schema ?? []).map(id => byId[id].filePath),
  migrationFiles: paths.filter(path => /(?:^|\/)migrations\//.test(path)),
  dataModelFiles: paths.filter(path => /(?:^|\/)(?:models|entities)\//.test(path)),
  apiHandlerFiles: (nodeTypeGroups.endpoint ?? []).map(id => byId[id].filePath),
};
const crossCategoryEdges = Object.entries(crossCategory).map(([key,count]) => {
  const [fromType,toType,edgeType] = JSON.parse(key);
  return {fromType,toType,edgeType,count};
});
const docCoverage = {
  groupsWithDocs: documentedGroups.size,
  totalGroups: Object.keys(directoryGroups).length,
  coverageRatio: documentedGroups.size / Object.keys(directoryGroups).length,
  undocumentedGroups: Object.keys(directoryGroups).filter(group => !documentedGroups.has(group)),
};
const patterns = {docs:'documentation', 'deep-dive':'documentation', tools:'utility', fixtures:'test', shared:'types', web:'ui', scripts:'entry', electron:'entry', server:'service', '(root)':'config'};
const patternMatches = Object.fromEntries(Object.keys(directoryGroups).map(name => [name,patterns[name] ?? 'other']));
const fileStats = {
  totalFileNodes: fileNodes.length,
  filesPerGroup: Object.fromEntries(Object.entries(directoryGroups).map(([name,ids])=>[name,ids.length])),
  nodeTypeCounts: Object.fromEntries(Object.entries(nodeTypeGroups).map(([name,ids])=>[name,ids.length])),
};
const stats = {scriptCompleted:true,directoryGroups,nodeTypeGroups,fileFanIn,fileFanOut,importsFrom,crossCategoryEdges,nonCodeLinks,intraGroupDensity,interGroupImports,dependencyDirection,patternMatches,deploymentTopology,dataPipeline,docCoverage,fileStats};
fs.writeFileSync(outputPath, JSON.stringify(stats, null, 2) + '\n');
console.log(JSON.stringify({fileStats,intraGroupDensity,interGroupImports,crossCategoryEdges,deploymentTopology,dataPipeline},null,2));
