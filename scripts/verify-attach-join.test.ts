import { expect, it } from "bun:test";
import { runs } from "../.claude/skills/verify-attach-join/check.ts";
import { explore } from "../.claude/skills/verify-attach-join/explore.ts";
import { mutations, registryFile, variant, type Mutation } from "../.claude/skills/verify-attach-join/mutants.ts";
import { read } from "./source-scan.ts";
import { checkPins, slices } from "./verify-attach-join.ts";

it("keeps the attach/join explorer pinned to the registry, PTY and stream contracts", checkPins);

for (const name of Object.keys(mutations) as Mutation[]) {
  it(`detects ${name} in the pinned source`, () => {
    const [file] = mutations[name];
    const code = read(file);
    expect(slices(file, variant(file, code, name))).not.toEqual(slices(file, code));
  });
}
for (const run of runs.filter(run => run.mutation)) {
  it(`observes ${run.expected} breaking on the executing ${run.name} copy`, async () => {
    const result = await explore(run.cases, run.mutation);
    expect(result.rule).toBe(run.expected);
  });
}
it("detects a new suspension between membership and replay, but ignores unrelated routes and comments", () => {
  const code = read(registryFile);
  const add = "attachment.clients.add(client);";
  const pinned = slices(registryFile, code);
  expect(slices(registryFile, code.replace(add, `${add}\nawait terminalAttach();`))).not.toEqual(pinned);
  expect(slices(registryFile, code.replace(add, `${add} // no suspension`)
    .replace("DETACHED_CONVERSATION_WATCHES = 32", "DETACHED_CONVERSATION_WATCHES = 8"))).toEqual(pinned);
});
