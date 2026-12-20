const fs = require('node:fs');
const assert = require('node:assert/strict');

const input = JSON.parse(fs.readFileSync('.ua/intermediate/lesson-input-1.json', 'utf8'));
const tour = JSON.parse(fs.readFileSync('.ua/intermediate/tour.normalized.json', 'utf8'));
const anchors = new Map(input.map(({filePath,tourOrder}) => [filePath,tourOrder]));
const lessons = {
  'docs/README.md': [
    "This is the starting point for running Vizzo and finding its architecture, feature plans, and benchmarks. The overview explains the product interaction that the tour follows from the browser pane into the voice server.",
    [
      ['Product and documentation', 1, 13, "The opening describes how a desktop browser pane and voice sidebar turn gestures and speech into requests. The document table is a map of related material. Start with the architecture contract for message types and timing, and use the drawing and thread plans for feature detail."],
      ['Development and checks', 15, 32, "The basic launch opens Electron and lets the user pick the project folder and supply provider keys in Settings. The fake-vendor command exercises the graphical flow with canned speech and text. The later check commands distinguish TypeScript and unit-test verification from replaying an utterance through the server."],
      ['Drawing and voice links', 34, 44, "Draw mode freezes a screenshot and sends it with the marks, referenced elements and optional dictation. Voice links connect phrases to marks by selection or timing. The drawing smoke run uses the sandboxed page preload against a local fixture so drawing behavior can be tested without microphone or model access."],
      ['Transport and timing', 46, 51, "The decisions explain why pointer samples are compared with speech word timestamps and why actual playback time matters for latency. Read the examples as the rationale for checking both the audio clock and the page sample clock in the source."],
    ],
  ],
  'electron/main.ts': [
    "The Electron main process owns the windows, the embedded page and sidebar, and the voice server utility process. Following the launch and sender checks shows which operations run in each process and how data crosses those boundaries.",
    [
      ['Start the voice process', 376, 402, "Electron forks the bundled server with the selected project path, local settings location and writable data directories. Readiness comes back as a utility-process message, which gives callers a promise to wait on before they rely on the local server."],
      ['Serve the desktop UI', 405, 452, "Packaged builds serve the renderer bundle through a local static server, while development starts Vite with the voice server port in its environment. The once-only promises coordinate web serving and the voice process. The sidebar switches from its gate to chat after a project is available."],
      ['Isolate page and sidebar', 655, 728, "The desktop window hosts separate web views for the shell, embedded page, sidebar and divider. The embedded browser runs in a persistent partition with its own sandboxed preload and denies permission requests. The sidebar uses the app preload and grants media permission for talk input."],
      ['Select the working project', 793, 817, "Picking a project updates the stored folder and tells Settings and the running voice process about it. The request counter accompanies the switch, allowing a subsequent Changes reply to identify its project transition. The chat loads after startup when needed."],
      ['Reconcile application startup', 1269, 1301, "On readiness, the process sets up its IPC handlers and menu, applies settings and creates the window. The quit callbacks route user-initiated exit through the app's shutdown decision, then release the worker and local web servers."],
    ],
  ],
  'electron/server-entry.ts': [
    "This is the entry script for the Electron utility process that hosts the Node voice server. It translates desktop messages about the selected folder, browser page and settings into server state.",
    [
      ['Select project resources', 22, 33, "A project switch updates the active server directory, points the Changes scanner at that directory when enabled, and warms saved harnesses again. Warming happens here because a provider process starts in a specific working directory."],
      ['Listen and publish readiness', 35, 47, "The utility process restores persisted thread state and attaches a lifecycle monitor before starting the loopback server. It reports the actual port to the desktop and begins publishing activity and Changes status for shell controls."],
      ['Handle desktop messages', 49, 94, "The parent port carries project, page, settings and lifecycle events. Settings text updates debounce warming of idle agents, while environment changes replace existing warm processes so new ones inherit the new values. A flush request replies when lifecycle persistence has settled."],
      ['Start saved runtime state', 96, 100, "The entry point applies the launch project, publishes its current review status, and starts price loading. Startup also activates the saved speech selection, keeping local helper startup tied to the chosen models."],
    ],
  ],
  'electron/page-preload.ts': [
    "The sandboxed page preload observes the embedded document and provides its interaction data to the sidebar through Electron IPC. The same preload hosts page overlays, so the tour can follow an input sample and the returned highlight on either side of one boundary.",
    [
      ['Collect timed page samples', 110, 141, "A sampler captures cursor data and sends batches with the page time origin added. React details live in the page's JavaScript world, so the preload obtains them asynchronously and attaches them to refreshed samples. Leaving the pane clears the last hovered element."],
      ['Record per-document context', 143, 153, "The page-context recorder reports clicks and selections for the active turn. Events carry a document ID and epoch-based timestamps so the sidebar can collect context from multiple documents if a click navigates mid-turn."],
      ['Wire comments and threads', 195, 246, "The shared form hub targets dictation at the active page form. Thread markers can delegate the actual panel to Electron while reporting anchor geometry from the page. Comment and thread actions travel over separate IPC channels."],
      ['Capture drawing context', 247, 281, "The preload hides its overlays before asking Electron for a screenshot and waits for paint so they do not appear in it. It also records visible element hits before the drawing surface covers them, which lets a submitted mark retain page context."],
      ['Process sidebar commands', 378, 446, "The command handler starts and stops recording, updates overlays and routes state to page editors. Stopping flushes cursor samples before the final page events so the sidebar can send them together. A newly loaded document asks for the active recording start and resumes collection if needed."],
    ],
  ],
  'web/cursor/pageBridge.ts': [
    "This module defines the page-to-sidebar IPC contract and presents the remote embedded document as timed input for a chat turn. Read its guards and timestamp conversions together to understand how raw page messages become usable context.",
    [
      ['Validate actions at the boundary', 138, 220, "Runtime guards recognize structured comment, thread, panel and orb actions before clients act on them. For example, a comment send needs either an element path or a validated drawing annotation, and thread deletion needs an explicit supported mode."],
      ['Translate and merge timestamps', 242, 265, "A single offset shifts the nested click, selection and highlight times consistently. The merge keeps events from each observed document in collection order and takes the first document's preselection, preserving context even when a turn spans navigation."],
      ['Collect remote turn context', 282, 327, "The adapter subtracts the sidebar's time origin from incoming epoch timestamps and keeps recent samples plus element details. Starting a turn sends the reverse translation back to the page. Stopping waits for the final event or a short timeout so navigation cannot leave the turn waiting indefinitely."],
    ],
  ],
  'web/chat/main.ts': [
    "The sidebar renderer connects the microphone, the local server socket and the embedded page bridge to the user-visible conversation. The tour follows its collection of pointer and audio context, then the server events that draw the resolved targets back onto the page.",
    [
      ['Connect the page bridge', 861, 880, "The renderer creates a socket and adapts the preload's page bridge into a remote sample source. It keeps the latest targets and rests so the drawing call can render the chosen pointing algorithm on the embedded page."],
      ['Forward fresh cursor samples', 1571, 1586, "Sample batches cover the turn's pre-roll and use a watermark to avoid resending previously delivered points. Details are attached to the first useful point for an element, with a later refresh when React details become available. This retains source context without copying it to every sample."],
      ['Begin sampling and capture', 1605, 1667, "Pressing talk checks that the UI and media state allow a new request, then starts a turn and sends page and audio data through the chosen output. Live turns write to the WebSocket, and queued turns record the same shape for replay. The microphone's first-sample timestamp is sent separately so the server can align the recognized words."],
      ['Send the final page context', 1687, 1715, "Release waits for microphone startup and stops capture before requesting the page's final events. The renderer flushes any remaining cursor samples, sends page context before the release message and then either queues the completed recording or waits for a live response."],
      ['Render recognized pointing', 2568, 2595, "The renderer checks that incoming messages belong to its active turn, then renders partial and final transcription. Resolved targets update the sidebar's chips and are also sent back to the page overlay. The routing decision clears the provisional marker and updates the task state."],
    ],
  ],
  'web/audio/capture.ts': [
    "This module supplies the sidebar with microphone PCM frames and the client-clock timestamp of their first sample. The AudioWorklet handles resampling and framing, while this wrapper manages the Web Audio graph and capture ownership.",
    [
      ['Build the reusable graph', 19, 51, "The capture graph is created once from the shared microphone stream and audio context. The worklet's silence output is connected so the audio engine keeps pulling it. Warming the graph before recording lets it accumulate pre-roll for the first turn."],
      ['Start capture and time it', 62, 89, "Starting a capture resumes the audio context if necessary, stops any previous capture, and assigns an ID to distinguish messages for this recording. The first-sample frame reported by the worklet is converted into sidebar clock time using an audio clock snapshot and the input latency. Subsequent messages supply typed PCM frames to the caller."],
      ['Stop and release ownership', 91, 101, "Stopping is idempotent and removes the worklet listener as well as posting the stop message. If no first sample arrived, the timestamp promise rejects so a caller can leave its wait. The active slot is cleared only when the stopping capture still owns it."],
    ],
  ],
  'web/ws.ts': [
    "The sidebar uses this client for typed control messages and binary PCM on the same local WebSocket. Its clock estimate lets server timing marks be compared with events recorded in the renderer.",
    [
      ['Connect and classify frames', 23, 48, "On open the client sends a hello and begins periodic clock synchronization. Binary frames go to audio listeners and JSON messages go to control listeners, with pongs intercepted for synchronization. A dropped connection schedules a reconnect."],
      ['Send control and audio', 51, 76, "Control messages are serialized as JSON and PCM is sent directly as binary. Both paths check the socket state and expose separate listener registration for incoming events. A caller can also convert a server mark into the client clock when showing timings."],
      ['Estimate the clock offset', 78, 102, "A succession of ping samples records the client send and receive times around the server's timestamp. The helper chooses the lowest-round-trip sample, then the client sends its selected offset and RTT to the server. Matching each pong by ID keeps replies attached to the time of the correct request."],
    ],
  ],
};
const files = Object.fromEntries(Object.entries(lessons).map(([filePath,[overview,sections]]) => [filePath, {
  overview,
  sections: sections.map(([title,start,end,explanation])=>({title,lineRange:[start,end],explanation,tourOrder:anchors.get(filePath)})),
}]));
assert.deepEqual(Object.keys(files).sort(), [...anchors.keys()].sort());
for (const [filePath,entry] of Object.entries(files)) {
  const length = fs.readFileSync(filePath, 'utf8').trimEnd().split('\n').length;
  assert.ok(tour.some(step => step.order === anchors.get(filePath)));
  assert.ok(entry.sections.length >= 2 && entry.sections.length <= 6);
  let previousEnd = 0;
  for (const section of entry.sections) {
    const [start,end] = section.lineRange;
    assert.ok(Number.isInteger(start) && Number.isInteger(end) && start > previousEnd && start <= end && end <= length, `${filePath}: ${start}-${end}`);
    previousEnd = end;
  }
}
const output = '.ua/intermediate/code-lessons.detailed.1.json';
fs.writeFileSync(output, JSON.stringify({version:1,generatedAt:new Date().toISOString(),files}, null, 2)+'\n');
const {files: saved} = JSON.parse(fs.readFileSync(output, 'utf8'));
assert.deepEqual(saved,files);
console.log(`${Object.keys(saved).length} lessons, ${Object.values(saved).reduce((n,item)=>n+item.sections.length,0)} sections`);
