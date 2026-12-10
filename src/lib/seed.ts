// Demo notes so the galaxy has something to show on first launch.
// Delete them anytime from the settings menu.
export const SEED: { title: string; body: string }[] = [
  // ── security / OT
  { title: 'Modbus has no authentication', body: 'Modbus/TCP trusts anyone who can reach port 502. Any client can read coils, write holding registers, even force outputs. Defense is purely network: segment, allowlist masters, and watch for function code 5/6/15/16 from unexpected IPs.' },
  { title: 'Purdue model, quickly', body: 'Level 0 field devices, level 1 PLCs, level 2 HMI/SCADA, level 3 site operations, 3.5 the industrial DMZ, levels 4-5 enterprise IT. Most real breaches pivot from level 4 into 3 through a jump host or a historian that talks to both sides.' },
  { title: 'Fuzzing a PLC protocol stack', body: 'Start by capturing legit traffic, then mutate field lengths and function codes. Watch the device with a heartbeat probe: a PLC that silently stops answering is a finding. Boofuzz works well; restart the target via a smart plug to automate recovery.' },
  { title: 'Content Security Policy that actually helps', body: "Nonce-based script-src with 'strict-dynamic', object-src 'none', base-uri 'none'. Allowlists of domains are mostly bypassable via JSONP endpoints on CDNs. Report-only mode first, read the reports for a week, then enforce." },
  { title: 'Threat modeling with STRIDE', body: 'Draw the data flow diagram first, mark trust boundaries, then walk each element: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege. The diagram is 80% of the value.' },
  { title: 'Homoglyph domains', body: 'Cyrillic а vs Latin a, or rn vs m. IDNs render as punycode (xn--) in some browsers only when scripts mix. A checker can normalize with Unicode confusables tables (UTS #39) and compare skeletons against a list of brands.' },
  { title: 'CTF: things to try on a web box', body: 'robots.txt, .git exposed, default creds, JWT alg none or weak HMAC secret, SSTI with {{7*7}}, path traversal with encoded slashes, and always read the JS bundle for hidden API routes.' },

  // ── ML / AI
  { title: 'Attention is a soft lookup table', body: 'Queries ask, keys advertise, values answer. Softmax(QK^T / sqrt(d)) gives weights over positions; the output is a weighted mix of values. Multi-head lets the model run several lookups in parallel subspaces.' },
  { title: 'Why embeddings work for search', body: 'A sentence encoder maps meaning to a point on a hypersphere. Cosine similarity becomes "how related are these ideas". Normalized vectors mean the dot product is the cosine, which makes brute-force search trivially fast for a few thousand items.' },
  { title: 'RAG in one paragraph', body: 'Chunk documents, embed chunks, retrieve the top-k nearest to the question, paste them into the prompt with citations, ask the model to answer only from them. Most quality problems are retrieval problems, not generation problems.' },
  { title: 'Quantization: q4 vs q8 vs fp16', body: 'Weights stored in 4 bits with per-block scales shrink a model ~4x vs fp16. Small models suffer more from q4 than large ones. Activations usually stay in fp16 on GPU. For on-device LLMs, q4f16 is the sweet spot.' },
  { title: 'LoRA fine-tuning', body: 'Freeze the base weights, learn a low-rank update BA added to selected projection matrices. Rank 8-16 is often enough. Tiny adapters, cheap to train, and you can swap them at inference time.' },
  { title: 'UMAP vs t-SNE', body: 'Both preserve local neighborhoods. UMAP keeps more global structure, is faster, and can project new points. minDist controls how tightly clusters pack; nNeighbors trades local detail for global shape.' },
  { title: 'BERT for cyberbullying detection', body: 'Fine-tuned a BERT classifier on social media comments. Class imbalance was the main problem: weighted loss plus oversampling helped more than any architecture change. Sarcasm remains the failure mode.' },

  // ── systems
  { title: 'Raft in plain words', body: 'One leader per term. Followers time out and become candidates if they stop hearing heartbeats. Leader appends entries, replicates, and commits once a majority acknowledges. Election safety comes from voting at most once per term.' },
  { title: 'CAP is about partitions', body: 'When the network splits you choose: refuse requests (consistency) or serve possibly stale data (availability). Without a partition you can have both. PACELC adds: else, latency vs consistency.' },
  { title: 'Containers are just namespaces + cgroups', body: 'PID, mount, network, UTS, IPC, user namespaces isolate what a process sees; cgroups limit what it can use. Add an overlay filesystem and seccomp and you have most of Docker.' },
  { title: 'Rust ownership mental model', body: 'Every value has one owner. You can lend it out many times immutably or once mutably, never both. Lifetimes are the compiler proving loans end before the owner drops the value.' },
  { title: 'eBPF for observability', body: 'Small verified programs attached to kernel hooks: kprobes, tracepoints, XDP. Perfect for per-syscall latency histograms without recompiling anything. bpftrace one-liners are the fastest way in.' },
  { title: 'B-trees vs LSM trees', body: 'B-trees update in place: great reads, write amplification on random writes. LSM trees buffer writes in memory and flush sorted runs, compacting later: great writes, reads may touch several levels. Bloom filters save LSM reads.' },
  { title: 'Fortran still runs the climate', body: 'Most climate and weather models are Fortran with MPI. Array semantics and decades of tuned numerics keep it alive. ML emulators like ClimaX try to learn the physics instead of simulating it.' },

  // ── embedded / IoT
  { title: 'ESP32 deep sleep budget', body: 'Deep sleep draws ~10 µA; Wi-Fi connect spikes to ~250 mA for a second or two. For a battery sensor, wake, read, send over ESP-NOW instead of Wi-Fi, sleep. Months on a 18650 instead of days.' },
  { title: 'Pico PIO state machines', body: 'Eight tiny state machines that bit-bang protocols with cycle accuracy: WS2812 LEDs, extra UARTs, even VGA. Programs are at most 32 instructions; side-set pins save precious instructions.' },
  { title: 'Capacitive soil moisture sensor', body: 'Resistive probes corrode within weeks. Capacitive ones last, but need calibration: record raw ADC in air and in water, map linearly. Seal the electronics on top with nail polish or it will die in the first rain.' },
  { title: 'MQTT topic design', body: 'site/room/device/measurement, never put values in topic names. Use retained messages for state, QoS 1 for commands. Last will tells everyone when a device drops off.' },
  { title: 'Edge inference on a microcontroller', body: 'TensorFlow Lite Micro runs int8 models under 100 KB. A tiny CNN on spectrograms can detect a pump fault from vibration. Most effort goes into collecting labeled data, not the model.' },

  // ── Munich life / language
  { title: 'Biergarten rules', body: 'In a traditional Biergarten you may bring your own food, but never your own drinks. Self-service area vs table service area matters. Chestnut trees were planted to shade the beer cellars underneath.' },
  { title: 'Eisbach wave', body: 'Surfers ride a standing wave in the Englischer Garten year round, even in winter in wetsuits. Only for experienced surfers; the riverbed has concrete blocks. Best viewed from the bridge at Prinzregentenstraße.' },
  { title: 'German: separable verbs', body: 'anrufen → Ich rufe dich morgen an. The prefix jumps to the end of the clause. In subordinate clauses it glues back: …, weil ich dich morgen anrufe. Stress is on the prefix for separable ones.' },
  { title: 'Bureaucracy survival kit', body: 'Bring every document twice, printed. Book appointments the moment slots open, often early morning. Keep a folder with Meldebescheinigung, passport copies, contract, insurance proof. Polite emails in German get answered faster.' },
  { title: 'Weekend trips from Munich', body: 'Tegernsee by BOB train, Garmisch for Zugspitze, Salzburg is under two hours, Lake Königssee for the echo trumpet. The Bayern-Ticket covers regional trains for a group for a day.' },
  { title: 'Learning German with comprehensible input', body: 'Easy German videos, then podcasts at 0.9x, then series with German subtitles. Anki only for words you met in context. Speaking improves fastest by narrating your day out loud.' },

  // ── making / ideas
  { title: 'Side project: semantic notes galaxy', body: 'Notes as stars, embeddings decide where they sit, clusters become constellations. Ask questions and the relevant stars light up. Everything runs locally in the browser on WebGPU.' },
  { title: 'Godot: signals over polling', body: 'Emit a signal when something happens instead of checking every frame. Keeps scenes decoupled. Autoload singletons for global events, but sparingly or everything talks to everything.' },
  { title: 'Procedural planets with noise', body: 'Layer fractal Perlin noise on a sphere for height, color by height and latitude for biomes. Domain warping makes coastlines look natural. A thin fresnel rim fakes an atmosphere.' },
  { title: 'Game idea: signal tower', body: 'You rebuild a radio network across a frozen map. Each tower reveals fog and enemies hear the broadcasts. Resource is bandwidth, not gold. Short runs, roguelite meta.' },
  { title: 'Music player with album color theming', body: 'Extract a palette from the album cover with k-means on pixels, pick the most saturated as accent and a dark muted one for background. Cross-fade the whole UI when tracks change.' },
  { title: 'Menemen, properly', body: 'Peppers first until soft, then grated tomatoes, cook down until jammy. Eggs go in last and barely stirred. Onions are the eternal debate. Eat with fresh bread straight from the pan.' },
  { title: 'Photography: shoot the blue hour', body: 'The 20-30 minutes after sunset give even light and deep blue skies with warm city lights. Tripod, low ISO, 2-8 second exposures. Barcelona rooftops and Munich Odeonsplatz both work beautifully.' },
]
