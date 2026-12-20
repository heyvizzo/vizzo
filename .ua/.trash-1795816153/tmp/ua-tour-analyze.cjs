const fs = require('node:fs');
const path = require('node:path');

function analyze({nodes, edges, layers}) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const graphMaps = () => new Map(nodes.map(node => [node.id, new Set()]));
  const outgoing = graphMaps();
  const incoming = graphMaps();
  const dependencies = graphMaps();
  const mutualCandidates = graphMaps();
  for (const {source, target, type} of edges) {
    if (!byId.has(source) || !byId.has(target) || source === target) continue;
    outgoing.get(source).add(target);
    incoming.get(target).add(source);
    if (type === 'imports' || type === 'calls') {
      dependencies.get(source).add(target);
      mutualCandidates.get(source).add(target);
    }
  }
  const rank = (map, field) => nodes.map(({id,name})=>({id,name,[field]:map.get(id).size})).sort((a,b)=>b[field]-a[field]||a.id.localeCompare(b.id));
  const byIn = rank(incoming, 'fanIn');
  const byOut = rank(outgoing, 'fanOut');
  const highOut = new Set(byOut.slice(0, Math.ceil(nodes.length * 0.10)).map(n=>n.id));
  const lowIn = new Set(byIn.slice(-Math.ceil(nodes.length * 0.25)).map(n=>n.id));
  const entryNames = new Set('index.ts index.js main.ts main.js app.ts app.js server.ts server.js mod.rs main.go main.py main.rs manage.py app.py wsgi.py asgi.py run.py __main__.py Application.java Main.java Program.cs config.ru index.php App.swift Application.kt main.cpp main.c'.split(' '));
  const entryPointCandidates = nodes.map(({id,name,filePath,type,summary})=>{
    let score = 0;
    if (filePath && type === 'file') {
      if (entryNames.has(path.basename(filePath))) score += 3;
      if (filePath.split('/').length <= 2) score += 1;
      if (highOut.has(id)) score += 1;
      if (lowIn.has(id)) score += 1;
    }
    if (type === 'document' && filePath === 'README.md') score += 5;
    else if (type === 'document' && filePath && !filePath.includes('/') && /\.md$/i.test(filePath)) score += 2;
    return {id,score,name,summary};
  }).filter(n=>n.score).sort((a,b)=>b.score-a.score||outgoing.get(b.id).size-outgoing.get(a.id).size||a.id.localeCompare(b.id)).slice(0,5);
  const startNode = entryPointCandidates.find(n=>byId.get(n.id).type === 'file')?.id;
  const order = startNode ? [startNode] : [];
  const depth = new Map(startNode ? [[startNode,0]] : []);
  const byDepth = {};
  for (let index=0; index<order.length; index++) {
    const node=order[index];
    (byDepth[depth.get(node)] ??= []).push(node);
    for (const neighbor of dependencies.get(node)) {
      if (depth.has(neighbor)) continue;
      depth.set(neighbor,depth.get(node)+1);
      order.push(neighbor);
    }
  }
  const inventory = types => nodes.filter(n=>types.includes(n.type)).map(({id,name,type,summary})=>({id,name,type,summary}));
  const clusterCandidates = new Map();
  for (const [source, neighbors] of mutualCandidates) {
    for (const target of neighbors) {
      if (source >= target || !mutualCandidates.get(target).has(source)) continue;
      const members = [source,target];
      for (const id of byId.keys()) {
        if (members.includes(id)) continue;
        const touches = members.filter(member=>outgoing.get(member).has(id)||incoming.get(member).has(id)).length;
        if (touches >= 2) members.push(id);
        if (members.length === 5) break;
      }
      members.sort();
      const edgeCount = members.reduce((total,id)=>total+members.filter(other=>outgoing.get(id).has(other)).length,0);
      clusterCandidates.set(members.join('\n'),{nodes:members,edgeCount});
    }
  }
  return {
    scriptCompleted:true,
    entryPointCandidates,
    fanInRanking:byIn.slice(0,20), fanOutRanking:byOut.slice(0,20),
    bfsTraversal:{startNode,order,depthMap:Object.fromEntries(depth),byDepth},
    nonCodeFiles:{documentation:inventory(['document']),infrastructure:inventory(['service','pipeline','resource']),data:inventory(['table','schema','endpoint']),configuration:inventory(['config'])},
    clusters:[...clusterCandidates.values()].sort((a,b)=>b.edgeCount-a.edgeCount).slice(0,10),
    layers:{count:layers.length,list:layers},
    nodeSummaryIndex:Object.fromEntries(nodes.map(({id,name,type,summary})=>[id,{name,type,summary}])),
    totalNodes:nodes.length,totalEdges:edges.length,
  };
}

try {
  const [input, output] = process.argv.slice(2);
  fs.writeFileSync(output,JSON.stringify(analyze(JSON.parse(fs.readFileSync(input,'utf8'))),null,2));
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
