import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../test/helpers/temp-dir.js";
import { withTestRunAdmission } from "../admitted-run-context.test-support.js";
import { buildPreparedCliRunContext } from "../cli-runner.test-helpers.js";
import { executePreparedCliRun } from "./execute.js";
import { cliBackendLog, CLI_BACKEND_LOG_OUTPUT_ENV } from "./log.js";

const dirs = useAutoCleanupTempDirTracker(afterEach);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("classifies a real child's failure using only the UTF-8-safe stderr tail", async () => {
  const root = await fs.realpath(dirs.make("oc-real-child-tail-"));
  const script = path.join(root, "emit.cjs");
  // Put the only rate-limit marker beyond the independent 1 MiB parser head.
  const message = "429 Too Many Requests: rate limit exceeded";
  const line = "\n" + JSON.stringify({ type: "error", message });
  const marker = line.length % 2 === 1 ? line : "!" + line;
  const total = 1024 * 1024 + 2 * 40000 + marker.length;
  await fs.writeFile(
    script,
    [
      'process.on("exit", code => require("node:fs").writeFileSync("child.json", JSON.stringify({pid: process.pid, code})));',
      "process.stdin.resume();",
      `process.stderr.write("x".repeat(1024 * 1024) + "я".repeat(40000) + ${JSON.stringify(marker)});`,
      "process.exitCode = 17;",
    ].join("\n"),
  );
  vi.stubEnv(CLI_BACKEND_LOG_OUTPUT_ENV, "1");
  const info = vi.spyOn(cliBackendLog, "info").mockImplementation(() => {});
  const ctx = buildPreparedCliRunContext({
    runId: "child-stderr-proof",
    config: { plugins: { enabled: false } },
    workspaceDir: root,
    timeoutMs: 30000,
    backend: {
      command: process.execPath,
      args: [script],
      input: "stdin",
      output: "text",
      modelArg: undefined,
      sessionArgs: undefined,
      sessionMode: "none",
      systemPromptFileArg: undefined,
      serialize: false,
    },
  });
  ctx.backendResolved.bundleMcp = false;
  expect(ctx.executionTarget.kind).toBe("process");
  const outcome = await withTestRunAdmission(ctx.params, async (admitted) => {
    ctx.params.admittedRunContext = admitted;
    return executePreparedCliRun(ctx);
  }).catch((error: unknown) => error);
  const { pid, code } = JSON.parse(await fs.readFile(path.join(root, "child.json"), "utf8"));
  expect(code).toBe(17);
  expect(pid).toBeGreaterThan(0);
  expect(pid).not.toBe(process.pid);
  const label = "cli stderr:\n";
  const lines = info.mock.calls.map(([s]) => s).filter((s) => s.startsWith(label));
  expect(lines).toHaveLength(1);
  const tail = lines[0]!.slice(label.length);
  const expected = "я".repeat((65535 - marker.length) / 2) + marker;
  expect(Buffer.byteLength(tail)).toBe(65535);
  expect(tail === expected).toBe(true);
  expect(outcome).toBeInstanceOf(Error);
  const failure = outcome as Error & { reason?: string; status?: number };
  expect(failure.reason).toBe("rate_limit");
  expect(failure.status).toBe(429);
  expect(failure.message.slice(0, 80)).toBe(message);
  console.log(
    `CHILD_PROOF childPid=${pid} parentPid=${process.pid} exit=${code} stderrBytes=${total} markerBeyondParserHead=true tailBytes=${Buffer.byteLength(tail)} exactSuffix=true replacementChars=${tail.split("�").length - 1} reason=${failure.reason} status=${failure.status}`,
  );
}, 60000);
