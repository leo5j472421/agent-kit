/**
 * Matt Pocock's skill flow (mattpocock/skills v1.3), shared by matt-flow and next-steps.
 * Stage state is persisted as a session custom entry so any extension can read it from the branch.
 */
import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";

export const FLOW_ENTRY = "leo.matt-flow.state";

export interface Stage {
	id: string;
	skill: string;
	label: string;
}

/** In flow order. `implement` and `implement-spec` are alternatives for the same stage. */
export const STAGES: Stage[] = [
	{ id: "grill", skill: "grill-with-docs", label: "釐清需求" },
	{ id: "spec", skill: "to-spec", label: "寫成 spec" },
	{ id: "tickets", skill: "to-tickets", label: "拆 tickets" },
	{ id: "build", skill: "implement-spec", label: "並行實作" },
	{ id: "pr", skill: "pr", label: "附證據的 PR" },
	{ id: "retro", skill: "retro", label: "復盤" },
];

export const SKILL_STAGE: Record<string, string> = {
	"grill-me": "grill",
	"grill-with-docs": "grill",
	"to-spec": "spec",
	"to-tickets": "tickets",
	implement: "build",
	"implement-spec": "build",
	"code-review": "build",
	pr: "pr",
	retro: "retro",
};

export interface FlowState {
	/** Last stage reached, or undefined before the flow starts. */
	stage?: string;
	retroSuggested?: boolean;
}

/** Stage after `id`; the first stage when the flow has not started; undefined after retro. */
export function nextStage(id: string | undefined): Stage | undefined {
	if (id === undefined) return STAGES[0];
	const index = STAGES.findIndex(stage => stage.id === id);
	return index === -1 ? undefined : STAGES[index + 1];
}

/** Latest persisted flow state on the current branch. */
export function readFlowState(ctx: ExtensionContext): FlowState {
	let state: FlowState = {};
	for (const entry of ctx.sessionManager.getBranch() as unknown as Array<Record<string, unknown>>) {
		if (entry.type === "custom" && entry.customType === FLOW_ENTRY && typeof entry.data === "object" && entry.data !== null) {
			state = entry.data as FlowState;
		}
	}
	return state;
}
