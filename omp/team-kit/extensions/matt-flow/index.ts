/**
 * matt-flow — drives Matt Pocock's skill flow (mattpocock/skills v1.3):
 *
 *   grill-with-docs → to-spec → to-tickets → implement-spec → pr → retro
 *
 * - `/flow` picks a stage and drafts its `/skill:` command in the editor; nothing is submitted.
 * - Tracks the stage from `/skill:<name>` prompts and shows it below the status line.
 * - Blocks `gh pr create` / `glab mr create` whose body lacks the pr skill's Evidence and
 *   Merge Danger sections, so the agent rewrites it with `skill://pr`.
 * - After a PR is opened, or a long session, suggests `/skill:retro` once. It never runs it:
 *   retro proposals need human review.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { FLOW_ENTRY, type FlowState, nextStage, readFlowState, SKILL_STAGE, STAGES } from "./stages.ts";

const STATUS_KEY = "matt-flow";
const PR_CREATE = /\b(?:gh\s+pr\s+create|glab\s+mr\s+create)\b/;
const BODY_FILE = /(?:--body-file|-F)[=\s]+("[^"]+"|'[^']+'|\S+)/;
const REQUIRED_SECTIONS = [/##\s*Evidence/i, /##\s*Merge Danger/i];
/** Tool calls in one session before retro is worth suggesting without a PR. */
const LONG_SESSION_TOOL_CALLS = 80;

/** Command text plus any `--body-file` contents; "" when the body file cannot be read. */
function prBodyText(command: string, cwd: string): string {
	const file = BODY_FILE.exec(command)?.[1]?.replace(/^["']|["']$/g, "");
	if (file === undefined || file === "-") return command;
	try {
		return `${command}\n${fs.readFileSync(path.resolve(cwd, file), "utf8")}`;
	} catch {
		return "";
	}
}

export default function mattFlow(pi: ExtensionAPI): void {
	let state: FlowState = {};
	let toolCalls = 0;

	function render(ctx: ExtensionContext): void {
		if (ctx.agent.kind !== "main") return;
		const current = STAGES.find(stage => stage.id === state.stage);
		if (!current) {
			ctx.ui.setStatus(STATUS_KEY, undefined);
			return;
		}
		const theme = ctx.ui.theme;
		const next = nextStage(current.id);
		const tail = next ? ` → ${theme.fg("accent", `/skill:${next.skill}`)}` : "";
		ctx.ui.setStatus(STATUS_KEY, `${theme.fg("dim", "flow:")} ${current.label} ✓${tail}`);
	}

	function save(ctx: ExtensionContext, patch: FlowState): void {
		state = { ...state, ...patch };
		pi.appendEntry(FLOW_ENTRY, state);
		render(ctx);
	}

	function suggestRetro(ctx: ExtensionContext, why: string): void {
		if (state.retroSuggested || state.stage === "retro") return;
		save(ctx, { retroSuggested: true });
		ctx.ui.notify(`${why}：可以跑 /skill:retro 復盤這個 session（提案要自己審過再採用）`, "info");
	}

	const restore = async (_event: unknown, ctx: ExtensionContext): Promise<void> => {
		state = readFlowState(ctx);
		toolCalls = 0;
		render(ctx);
	};
	pi.on("session_start", restore);
	pi.on("session_switch", restore);
	pi.on("session_branch", restore);
	pi.on("session_tree", restore);

	pi.on("input", async (event, ctx) => {
		if (ctx.agent.kind !== "main" || typeof event.text !== "string") return;
		let reached: string | undefined;
		for (const match of event.text.matchAll(/(?:^|\s)\/skill:(?:[\w-]+\/)?([\w-]+)/g)) {
			reached = SKILL_STAGE[match[1] ?? ""] ?? reached;
		}
		if (reached && reached !== state.stage) save(ctx, { stage: reached });
	});

	pi.on("tool_call", async (event, ctx) => {
		const command = event.input.command;
		if (event.toolName !== "bash" || typeof command !== "string" || !PR_CREATE.test(command)) return;
		const body = prBodyText(command, ctx.cwd);
		if (REQUIRED_SECTIONS.every(section => section.test(body))) return;
		return {
			block: true,
			reason:
				"matt-flow: PR body must follow the pr skill. Read skill://pr, then pass a body (--body or --body-file) " +
				"with `## Summary` (smallest visual), `## Evidence` (before/after test output or screenshots you actually " +
				"produced) and `## Merge Danger` (one-way/two-way door + blast radius). --fill and empty bodies are not accepted.",
		};
	});

	pi.on("tool_result", async (event, ctx) => {
		if (ctx.agent.kind !== "main") return;
		toolCalls++;
		const command = event.input?.command;
		if (event.toolName === "bash" && !event.isError && typeof command === "string" && PR_CREATE.test(command)) {
			save(ctx, { stage: "pr" });
			suggestRetro(ctx, "PR 已開");
		}
	});

	pi.on("agent_end", async (_event, ctx) => {
		if (ctx.agent.kind === "main" && toolCalls >= LONG_SESSION_TOOL_CALLS) suggestRetro(ctx, `這個 session 已跑 ${toolCalls} 次工具`);
	});

	pi.registerCommand("flow", {
		description: "Matt Pocock skill flow: pick a stage and draft its /skill command (/flow <stage> [args])",
		handler: async (args, ctx) => {
			const [word = "", ...rest] = String(args ?? "").trim().split(/\s+/);
			let stage = STAGES.find(item => item.id === word || item.skill === word);
			const extra = stage ? rest.join(" ") : String(args ?? "").trim();
			if (!stage) {
				const next = nextStage(state.stage);
				const options = STAGES.map(item => {
					const mark = item.id === state.stage ? "✓" : item === next ? "→" : " ";
					return `${mark} ${item.id.padEnd(8)} /skill:${item.skill}  ${item.label}`;
				});
				const picked = await ctx.ui.select("Matt flow：選一個階段（會把指令放進輸入框）", options);
				stage = picked === undefined ? undefined : STAGES[options.indexOf(picked)];
				if (!stage) return;
			}
			ctx.ui.setEditorText(`/skill:${stage.skill}${extra ? ` ${extra}` : " "}`);
		},
	});
}
