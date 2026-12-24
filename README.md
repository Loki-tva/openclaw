# CLI diagnostic tail: isolated Gateway proof for openclaw/openclaw#232002

Synthetic workload only. No model key, external inference or existing Gateway needed. Run in a disposable development environment with a clean home. These scripts are evidence, not part of the product diff.

## Reproduction

Place this directory alongside (not inside) an OpenClaw checkout named `openclaw`. Use Node 26.15.1, the locked workspace dependencies and a checkout containing both commits. From OpenClaw's root, in PowerShell, with this directory named `proof-232002`:

```powershell
git switch --detach 1422b373da9ab38314cdc265757832a1917d388c
$proof='../proof-232002'
git archive --format=tar --output="$proof/measure/base.tar" b35d9f601d5e602d4329f3c6af08bc15aeea3848 src/agents/cli-runner/execute-process.ts
tar -xf "$proof/measure/base.tar" -C "$proof/measure"
git hash-object "$proof/measure/src/agents/cli-runner/execute-process.ts" # 0c8b2711938d01a98886741342734bf5a8fc4102
Rename-Item "$proof/measure/results.ndjson" published.ndjson
node "$proof/measure/bench.mjs" 1500
node "$proof/measure/report.mjs"
Copy-Item "$proof/execute.real-child-tail-proof.test.ts" src/agents/cli-runner/ -ErrorAction Stop
$env:OPENCLAW_VITEST_RUNTIME='node'
node scripts/run-vitest.mjs src/agents/cli-runner/execute.real-child-tail-proof.test.ts --maxWorkers=1
```

Use a fresh proof checkout for each run. The archive is from Git, not an edited imitation of the old algorithm. The synchronous Node loader substitutes just that module in the baseline process. The only other runtime difference is the new ring module, not imported by base. Both variants use the same installed dependencies, TSX and counting hooks. The hook targets transpiled JS at these revisions, not arbitrary future versions. Do not publish the generated `gwproof/tmp-*` state directories or unredacted profiles; remove the temporary state after stopping both servers.

## Workload and measurements

Each process starts the production Gateway bound to loopback with a private disposable state directory. A WebSocket test client calls sessions.patch, agent, agent.wait, then checks chat.history for BURST_PROOF_OK. A registered fixture plugin supplies executeV2 records to the real executePluginOwnedProcess. No supervisor or parser mocks. Each request has its own session. Logging is off. Each of 1,500 records includes 153 Cyrillic characters; the final success marker makes 1,501 stdout callbacks. The workload is deterministic, not a live Claude latency test.

Windows x64, 16 logical CPUs, Node 26.15.1. Each process gets one discarded warm-up, then five serial AB pairs, then one separate profiled turn each. `measure/results.ndjson` is the raw numeric terminal output, including warmups and profiles. Count UTF-16 units submitted to Buffer.from in the suffix encoder or ring (not CPU cycles); `reads` counts calls to the new diagnostic text reader only. The baseline already has strings. Counts do not include unrelated parser work. `immediateMs` times a setImmediate scheduled at the start of the burst, `maxDelayMs` is the maximum of a 1 ms monitorEventLoopDelay histogram across agent + agent.wait, `p95DelayMs` its within-request p95. `cpuMs` is process CPU during the burst. Host utilization is from os.cpus deltas across the RPC. Profiles are V8 Inspector CPU samples at a requested 250 us interval during the burst, stripped to source basenames. The report prints inclusive sample counts. No samples were discarded from the measured pairs.

| Metric | Base median / p95 [min-max] | Candidate median / p95 [min-max] |
|---|---|---|
| Tail encoding units | 49,359,640 constant | 303,108 constant |
| Burst ms | 113.24 / 154.04 [96.96-154.04] | 17.84 / 46.10 [15.47-46.10] |
| Immediate wait ms | 115.88 / 157.36 [99.07-157.36] | 19.52 / 47.75 [17.07-47.75] |
| Max loop delay per turn ms | 117.90 / 163.45 [102.50-163.45] | 27.43 / 51.68 [18.99-51.68] |
| Within-turn p95 delay ms | 4.15 / 15.53 [3.27-15.53] | 3.89 / 4.79 [2.92-4.79] |
| Burst process CPU ms | 140 / 218 [108-218] | 16 / 47 [15-47] |
| Agent RPC ms | 598.98 / 4332.22 [551.86-4332.22] | 616.99 / 855.02 [452.80-855.02] |
| Host busy % | 23.29 / 28.09 [18.54-28.09] | 17.81 / 27.77 [7.84-27.77] |

Nearest-rank p95 is the maximum for n=5. The candidate improved all five peak delays but not every RPC duration; RPC median rose 3%. Background host load differed. No end-to-end speedup claim. Inclusive CPU samples: base truncateUtf8Suffix 120/190, candidate diagnostic-tail append 2/26. Both show executePluginOwnedProcess. The short profiles are supporting evidence only.

## Real child, separate from Gateway benchmark

Actual Node process, default supervisor, exit 17, synthetic 429 marker after the 1 MiB parser head. Redacted terminal result:

```text
CHILD_PROOF childPid=28800 parentPid=27104 exit=17 stderrBytes=1128649 markerBeyondParserHead=true tailBytes=65535 exactSuffix=true replacementChars=0 reason=rate_limit status=429
1 passed (1)
```
