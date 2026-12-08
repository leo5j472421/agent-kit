/**
 * jev-skill-hint — let TypeSafe Jev pick which skills fit each prompt.
 *
 * Before every main-session prompt, the skill list omp already put in the system prompt is scored
 * against the user's request in one Jev call (one yes/no question per skill, shared state billed
 * once). Skills above the threshold are appended as a short visible hint so the main model reads
 * them instead of guessing. Any failure — no TypeSafe key, timeout, bad response — adds nothing.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

const MESSAGE_TYPE = "jev-skill-hint";
const DEFAULT_BASE_URL = "https://api.typesafe.ai";
const MODEL = "jev-latest";
const THRESHOLD = 0.5;
const MAX_HINTS = 3;
const MAX_QUESTIONS = 64;
const MAX_PROMPT_CHARS = 12_000; // stays well under Jev's ~33k-token state limit
const TIMEOUT_MS = 5_000;

interface Skill {
	name: string;
	description: string;
}

interface Hint {
	name: string;
	probability: number;
}

/** Skills as listed in omp's system prompt: `<skills>\n- name: description\n…</skills>`. */
function parseSkills(systemPrompt: string | string[]): Skill[] {
	const text = Array.isArray(systemPrompt) ? systemPrompt.join("\n") : systemPrompt;
	const block = /<skills>([\s\S]*?)<\/skills>/.exec(text)?.[1];
	if (!block) return [];
	const skills: Skill[] = [];
	for (const line of block.split("\n")) {
		const match = /^- ([^:\s]+):\s*(.*)$/.exec(line.trim());
		if (match) skills.push({ name: match[1], description: match[2].replace(/…$/, "") });
	}
	return skills.slice(0, MAX_QUESTIONS);
}

async function resolveApiKey(ctx: ExtensionContext): Promise<string | undefined> {
	const fromEnv = process.env.TYPESAFE_API_KEY?.trim();
	if (fromEnv) return fromEnv;
	// Covers `/login typesafe`; not part of the documented extension API, so probe it.
	const registry = ctx.modelRegistry as unknown as { getApiKeyForProvider?: (provider: string) => Promise<unknown> };
	const key = await registry.getApiKeyForProvider?.("typesafe");
	return typeof key === "string" && key.length > 0 ? key : undefined;
}

async function judgeSkills(ctx: ExtensionContext, apiKey: string, prompt: string, skills: Skill[], signal: AbortSignal): Promise<Hint[]> {
	const questions: Record<string, { type: "noul"; instructions: string }> = {};
	skills.forEach((skill, index) => {
		questions[`s${index}`] = {
			type: "noul",
			instructions:
				`Would a coding assistant handling this user request benefit from first reading the skill "${skill.name}"? ` +
				`The skill's description: ${skill.description}. Answer yes only if the request clearly matches when the skill says to use it.`,
		};
	});

	const baseUrl = (ctx.modelRegistry.getProviderBaseUrl?.("typesafe") ?? process.env.TYPESAFE_BASE_URL?.trim() ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
	const response = await fetch(`${baseUrl}/v1/systemone`, {
		method: "POST",
		headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
		body: JSON.stringify({
			model: MODEL,
			state: { user_request: prompt.slice(0, MAX_PROMPT_CHARS) },
			questions,
		}),
		signal,
	});
	if (!response.ok) throw new Error(`TypeSafe ${response.status}: ${(await response.text()).slice(0, 200)}`);

	const body: unknown = await response.json();
	const answers = typeof body === "object" && body !== null && "answers" in body ? body.answers : undefined;
	if (typeof answers !== "object" || answers === null) throw new Error("TypeSafe response has no answers");

	const hints: Hint[] = [];
	skills.forEach((skill, index) => {
		const answer: unknown = (answers as Record<string, unknown>)[`s${index}`];
		const probability = typeof answer === "object" && answer !== null && "noul" in answer ? answer.noul : undefined;
		if (typeof probability === "number" && probability >= THRESHOLD) hints.push({ name: skill.name, probability });
	});
	return hints.sort((a, b) => b.probability - a.probability).slice(0, MAX_HINTS);
}

export default function jevSkillHint(pi: ExtensionAPI): void {
	pi.on("before_agent_start", async (event, ctx) => {
		if (ctx.agent.kind !== "main") return;
		const prompt = event.prompt.trim();
		// Explicit skill requests and slash commands already name what they need.
		if (!prompt || prompt.startsWith("/") || prompt.includes("skill://") || prompt.includes("/skill:")) return;

		const skills = parseSkills(event.systemPrompt);
		if (skills.length === 0) return;

		try {
			const apiKey = await resolveApiKey(ctx);
			if (!apiKey) return;
			const started = Date.now();
			const hints = await judgeSkills(ctx, apiKey, prompt, skills, AbortSignal.timeout(TIMEOUT_MS));
			pi.logger.debug("jev-skill-hint: judged", { skills: skills.length, hints, ms: Date.now() - started });
			if (hints.length === 0) return;
			const list = hints.map(hint => `${hint.name} (${Math.round(hint.probability * 100)}%)`).join(", ");
			const uris = hints.map(hint => `skill://${hint.name}`).join(", ");
			return {
				message: {
					customType: MESSAGE_TYPE,
					content: `[Jev skill hint] Likely relevant skills: ${list}. If one applies, read it first (${uris}).`,
					display: true,
				},
			};
		} catch (error) {
			pi.logger.debug("jev-skill-hint: skipped", { error: String(error) });
			return;
		}
	});
}
