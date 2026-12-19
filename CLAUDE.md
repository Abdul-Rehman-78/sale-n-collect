@AGENTS.md

## Sub-agent model rules

These rules apply whenever sub-agents are spawned in this project (Agent tool, Workflow swarms, or any parallel agent run). Set `model` (and `effort`) explicitly on each spawn.

1. **Exploration agents → Haiku 5.5, high effort.** Any sub-agent whose job is exploring or mapping the codebase, tracing a flow or a feature's functionality, or gathering context for a plan (e.g. `Explore`, or `general-purpose` used for read-only research) runs on `model: "haiku"` with `effort: "high"`.
2. **Swarms → pick the model by task complexity.** When running a swarm of agents (multiple agents in parallel or via a Workflow), choose per agent, Sonnet or Haiku only:
   - Moderately complex tasks (multi-file reasoning, non-trivial edits, review or verification that needs judgment): `model: "sonnet"` (Sonnet 5.5) with `effort: "medium"`.
   - Simpler tasks (lookups, mechanical or repetitive changes, listing, summarizing, straightforward checks): `model: "haiku"` (Haiku 5.5) with `effort: "high"`, for cost efficiency.
   - Default to Haiku when in doubt; use Sonnet only where the task needs the extra reasoning.
3. These rules do not cover the main session's own model. Only spawn sub-agents when the task needs them or the user asks.
