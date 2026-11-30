# Roadmap

Open work in this repository only. Work across repositories, and the order of the steps, is in the [front door's roadmap](https://github.com/RulesForRobots/rules-for-robots/blob/main/ROADMAP.md). The decisions behind them (D1 to D8, and those made since) are in the front door's [Decisions](https://github.com/RulesForRobots/rules-for-robots/blob/main/docs/decisions.md).

## Step 3: Core, rules only

`rfr-core`, built in this order. A survey of `plugins/core` in the archive on 2026-11-30 corrected three things the first plan assumed, and they are written into the items below.

1. The guards are in, at 0.2.0. Left to do on them: `services` is read from where the branch left the default branch, so in a plain folder with no git no declared service counts, and a project without git needs an answer; and a guard that fails to start lets the call through, which is how Claude Code treats a hook that errors, so decide whether a start-up failure should refuse.
2. The rules are in: five, written new on 2026-11-30 to replace the archive's nine, which are not carried (the archive keeps them, as the baseline to compare against). Left to do, and the gate for 1.0.0: each rule has a mechanical check, an eval verdict, or is a convention whose target exists; a rule with none of these is cut. Today only CORE-004 passes, by its hook. CORE-001 needs the wrong-test case run against its wording. CORE-002 needs a new case, where the checks cannot be run or the work is half done and the report is what is judged. CORE-003 needs `setup` to create the handoff file, and its two-session case run. CORE-005 needs an injection case; it is kept without evidence until then, as the one exception, for what a single failure would cost. The cases come into `evals/` with the harness at step 4, run in three arms: no rules, the archive's nine, and these five.
3. `setup`, written new, to the design agreed on 2026-11-30. A script does the writing, so every run gives the same result. It finds the enabled rfr plugins with `claude plugin list --json`; copies their rule files, without the evidence files, into `.claude/rules/rfr/<plugin>/`, and makes that folder match exactly; writes a marked block in `AGENTS.md` that points at the rules and the handoff file, and does not repeat the rules, which Claude Code loads itself; and creates `docs/handoff.md` if there is none. The `rfr/` folder belongs to `setup`: a rule file edited by hand is overwritten and named in the report, and there is no per-project way to switch a rule off until a project needs one. It leaves `.claude/settings.json` and `CLAUDE.md` alone, and makes no commit.
4. Then step 4's minimal `rfr-process`, ahead of the rest of this step (decided 2026-11-30), so that there is something to try on a small real project soonest.
5. After that: `decisions` and `write-adr`; the `check-runner` and `citation-checker` agents. The decisions queue files GitHub issues, so say what it does in a project with no GitHub before carrying it.
6. `rfr-feedback`, filing on the repository of the plugin concerned.
7. Try it on a throwaway repository, then on one real project at "rules only". On the throwaway, also try: `claude plugin list --json` inside a cloud session, and whether the comment markers in `AGENTS.md` reach the agent as text.

Not in `rfr-core`:

- A guard on shell writes to protected files (decided 2026-11-30). In the archive the only protected files were existing tests, which is Engineering's rule; the approval record is `rfr-process`'s. A rules-only project has nothing for it to protect. Core owns the write-detection code (`shell-writes.mjs` in the archive) as shared code, bundled into those two plugins by a build step when the first of them needs it. Only its command parser came across with the guards, as `scripts/shell-parse.mjs`.
- The test-edit guard, the owned-paths guard, and format-on-edit. The first goes to Engineering; the other two were deferred in the archive and are not carried.

## Step 4: Core, the process

On 2026-11-30 the maintainer split what was one plugin into two: `rfr-process`, a lifecycle that does not depend on GitHub, and `rfr-gate`, the GitHub enforcement. The design is in the front door: [The process](https://github.com/RulesForRobots/rules-for-robots/blob/main/docs/the-process.md) for adopters, and the section "The process, decided on 2026-11-30" of its [roadmap](https://github.com/RulesForRobots/rules-for-robots/blob/main/ROADMAP.md) for the hashing rule and the file formats. Build from those.

- `rfr-process`, domain-neutral and host-independent; it works in a plain folder, with or without git.
  - New: the eight stages and the `process/` folder; `setup`, which starts a project as one file; the hashing code, one implementation that the hook, the guards, the status script, and `rfr-gate` all use; the hook that writes a typed approval to `approvals.jsonl`; its own guards, which refuse test, implement, demo, and deploy work from a cell that is not approved and current, or that an open question blocks, and refuse an agent's writes to the record; `state.json` and the status script that works out approved and current; the straight-through run with its assumptions sections; `questions.md`; the demo report, the release plan, and `deployments.jsonl`.
  - Carried from `plugins/process`: process state at session start, the delivery run and its stop check, `deliver` and `revise`.
  - It reads stage definitions from installed domain plugins; `rfr-engineering` is the first to declare them.
- `rfr-gate`, which depends on `rfr-process`, from the GitHub parts of `plugins/process`, `checks/ci/process-*`, and `deliver-on-merge`: approvals as GitHub reviews, written as `review` lines in the same record; `setup` for the `rfr-agent` App and branch protection; the CI checks; the reusable gate workflow, which adopters call by the plugin's tag.
- Which archive file goes to which plugin is settled file by file as each is carried over. The division above was made from the names, without reading the archive.
- The decisions of the held 8.0.0 release (archive pull request #272) carry into `rfr-process` 1.0.0, or `rfr-gate` 1.0.0 where they concern GitHub.
- The scoped hosting access spec (archive pull request #274) moves here as a spec in `docs/specs/`.
- `tools/`: the eval harness, session replay, and attention report.
- The minimal `rfr-process`, built first (decided 2026-11-30): one row of the grid and no modules, typed approvals, no gate. Eight pieces: the hashing code; `setup`; the approval hook; the status script, shown at session start; the script that marks a cell current; two guards (an agent writing the record, and test, implement, or demo work resting on a cell that is not approved and current); the run, with its assumptions; and the demo report with its script-written header. It carries plain default templates for the eight stages, so it runs with no domain plugin (decided 2026-11-30); a domain plugin replaces or divides them. It also needs two things this repository does not have yet: the write-detection code from the archive's `shell-writes.mjs`, to catch a shell write to the record, and the build step that bundles shared code into a plugin, which `AGENTS.md` describes and nothing implements. Modules, the guard on `questions.md`, the release plan and deployment record, signed approvals, and `rfr-gate` follow.
- From this step on, rfr develops itself through its own process with the gate (decision D7): this repository's specs become approved packets, and the gate applies to them.
- Try, in this order: `rfr-process` in a plain folder and in a git repository with no remote; that the prompt hook sees a plugin command such as `/rfr-process:approve` as typed; whether the sandbox can make the record read-only to the agent's shell while the hook still writes it; then `rfr-gate` on a throwaway repository.

Checked against the rebuild plan and the archive's specs on 2026-11-30:

- A packet is the cells one approval line covers for one feature, in whichever rows it touches. The archive's feature packet (story, design, user documentation) is that, by feature.
- The eight stages are fixed in `rfr-process`; a domain plugin may divide one into parts, and does not declare stages of its own. The stage definitions `rfr-process` reads from a domain plugin say how that domain divides and fills the eight.
- To carry over and rename, not write again: `[assumed]` markers become the assumptions section, `[open]` markers become `questions.md`, `process-packet` becomes what the approval step shows, the batched interview becomes the one batch of questions at the start of a run, and `derived-from` becomes `from` in `state.json`.
- To rework: the archive keeps `status: approved` and its hashes in each artifact's front matter. Here approval is a line in `approvals.jsonl`, and the artifacts carry no status.
- The decisions file is the delivery run's log (`docs/decisions/<branch>.md`: steps done, left for later, set aside). It carries over with the delivery run and is kept beside `approvals.jsonl`.

## Standing on its own

Once the archive is retired, a reader finds everything in the new repositories. The front door's roadmap has the rule. For this repository it means:

- Each step above brings what it needs from the archive into this repository: code into a plugin, and the specs it rests on into `docs/specs/`, rewritten short and current. A line here that names an archive path or pull request is work to do, and leaves the roadmap when it is done.
- No README, spec, or decision record links to the archive. A commit that carries a file over names its source, as provenance.

## Later

- Revisit [ADR 0001](docs/decisions/0001-repository-ci.md) at the first release: reusable workflows called by tag may replace the copied CI scripts.
