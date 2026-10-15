/**
 * usage-status — show the active model's remaining subscription quota under the status line.
 *
 *   5h 剩99% ↻4h47m · 7d 剩63% ↻13h · Fable 7d 剩100% ↻13h
 *
 * Data comes from omp's own usage reports (`authStorage.usage.reports`), the same source as
 * `omp usage`. That accessor is internal and undocumented: if a future omp drops or reshapes it,
 * this extension clears its status line instead of failing.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

const STATUS_KEY = "usage-status";
const RENDER_INTERVAL_MS = 15_000; // countdown refresh + model-switch pickup
const FETCH_INTERVAL_MS = 5 * 60_000; // background refetch while idle
const MIN_REFETCH_MS = 60_000; // floor between fetches triggered by turns
const FETCH_TIMEOUT_MS = 20_000;
const WARN_REMAINING_PCT = 25;
const CRITICAL_REMAINING_PCT = 10;

// ---------------------------------------------------------------------------
// Usage report shape (subset of omp's normalized `UsageReport`)
// ---------------------------------------------------------------------------

interface UsageLimit {
	id: string;
	label?: string;
	scope: { windowId?: string; tier?: string; modelId?: string; shared?: boolean };
	amount: { usedFraction?: number; remainingFraction?: number };
	window?: { id?: string; durationMs?: number; resetsAt?: number };
	status?: string;
}

interface UsageReport {
	provider: string;
	fetchedAt?: number;
	limits: UsageLimit[];
	metadata?: { email?: unknown; accountId?: unknown; orgId?: unknown };
}

interface AccountIdentity {
	email?: string;
	accountId?: string;
	orgId?: string;
}

interface UsageHost {
	fetchReports(signal: AbortSignal): Promise<UsageReport[] | null>;
	identity(provider: string, sessionId: string): AccountIdentity | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function optionalString(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseLimit(value: unknown): UsageLimit | undefined {
	if (!isRecord(value) || typeof value.id !== "string") return undefined;
	const { scope, amount, window } = value;
	if (!isRecord(scope) || !isRecord(amount)) return undefined;
	return {
		id: value.id,
		label: optionalString(value.label),
		scope: {
			windowId: optionalString(scope.windowId),
			tier: optionalString(scope.tier),
			modelId: optionalString(scope.modelId),
			shared: scope.shared === true,
		},
		amount: {
			usedFraction: optionalNumber(amount.usedFraction),
			remainingFraction: optionalNumber(amount.remainingFraction),
		},
		window: isRecord(window)
			? {
					id: optionalString(window.id),
					durationMs: optionalNumber(window.durationMs),
					resetsAt: optionalNumber(window.resetsAt),
				}
			: undefined,
		status: optionalString(value.status),
	};
}

function parseReport(value: unknown): UsageReport | undefined {
	if (!isRecord(value) || typeof value.provider !== "string" || !Array.isArray(value.limits)) return undefined;
	const limits: UsageLimit[] = [];
	for (const raw of value.limits) {
		const limit = parseLimit(raw);
		if (limit) limits.push(limit);
	}
	return {
		provider: value.provider,
		fetchedAt: optionalNumber(value.fetchedAt),
		limits,
		metadata: isRecord(value.metadata) ? value.metadata : undefined,
	};
}

/** Resolve omp's internal usage accessors from the handler context; `undefined` when absent. */
function resolveUsageHost(ctx: ExtensionContext): UsageHost | undefined {
	const registry: unknown = ctx.modelRegistry;
	if (!isRecord(registry)) return undefined;
	const storage = registry.authStorage;
	if (!isRecord(storage) || !isRecord(storage.usage) || typeof storage.usage.reports !== "function") return undefined;
	const usage = storage.usage;
	const reports = storage.usage.reports;
	const oauth = isRecord(storage.oauth) ? storage.oauth : undefined;
	const getBaseUrl = registry.getProviderBaseUrl;

	return {
		async fetchReports(signal) {
			const result: unknown = await reports.call(usage, {
				baseUrlResolver: (provider: string): unknown =>
					typeof getBaseUrl === "function" ? getBaseUrl.call(registry, provider) : undefined,
				signal,
			});
			if (!Array.isArray(result)) return null;
			const parsed: UsageReport[] = [];
			for (const raw of result) {
				const report = parseReport(raw);
				if (report) parsed.push(report);
			}
			return parsed;
		},
		identity(provider, sessionId) {
			const identity = oauth?.identity;
			if (typeof identity !== "function") return undefined;
			const value: unknown = identity.call(oauth, provider, sessionId);
			if (!isRecord(value)) return undefined;
			return {
				email: optionalString(value.email),
				accountId: optionalString(value.accountId),
				orgId: optionalString(value.orgId),
			};
		},
	};
}

// ---------------------------------------------------------------------------
// Picking the limits that govern the active model
// ---------------------------------------------------------------------------

/** Report for the session's active account; the only report when the provider has one account. */
function pickReport(reports: UsageReport[], provider: string, identity: AccountIdentity | undefined): UsageReport | undefined {
	const candidates = reports.filter(report => report.provider === provider);
	if (candidates.length <= 1 || !identity) return candidates[0];
	return candidates.find(report => {
		const meta = report.metadata ?? {};
		if (identity.accountId && meta.accountId === identity.accountId) return true;
		if (identity.email && meta.email === identity.email) {
			return !identity.orgId || meta.orgId === undefined || meta.orgId === identity.orgId;
		}
		return false;
	});
}

/**
 * Limits that count against `modelId`. Mirrors omp's per-provider scoping:
 * - anthropic: shared windows plus the tier window of the model family (opus/sonnet/fable/mythos)
 * - openai-codex: Spark models draw from the `spark` pool only; every other model uses primary/secondary
 * - others: unscoped limits plus limits scoped to this model id or a tier named in it
 */
function limitsForModel(report: UsageReport, modelId: string): UsageLimit[] {
	const tokens = new Set(modelId.toLowerCase().split(/[-_.:/\s]+/).filter(Boolean));
	switch (report.provider) {
		case "anthropic":
			return report.limits.filter(limit => limit.scope.shared || (limit.scope.tier !== undefined && tokens.has(limit.scope.tier.toLowerCase())));
		case "openai-codex": {
			const spark = tokens.has("spark");
			return report.limits.filter(limit => {
				if (limit.id === "openai-codex:primary" || limit.id === "openai-codex:secondary") return !spark;
				return spark && limit.id.split(":")[1] === "spark";
			});
		}
		default:
			return report.limits.filter(limit => {
				if (limit.scope.modelId !== undefined && limit.scope.modelId !== modelId) return false;
				return limit.scope.tier === undefined || tokens.has(limit.scope.tier.toLowerCase());
			});
	}
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function windowLabel(limit: UsageLimit, provider: string): string {
	const window = limit.scope.windowId ?? limit.window?.id ?? limit.label ?? limit.id;
	const tag = limit.scope.tier ?? (provider === "openai-codex" && limit.id.split(":")[1] === "spark" ? "spark" : undefined);
	return tag ? `${tag.charAt(0).toUpperCase()}${tag.slice(1)} ${window}` : window;
}

function formatDuration(ms: number): string {
	const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
	const days = Math.floor(totalMinutes / 1440);
	const hours = Math.floor((totalMinutes % 1440) / 60);
	const minutes = totalMinutes % 60;
	if (days > 0) return hours > 0 ? `${days}d${hours}h` : `${days}d`;
	if (hours > 0) return minutes > 0 ? `${hours}h${minutes}m` : `${hours}h`;
	return `${minutes}m`;
}

/** Remaining percentage, floored so a barely-touched window never reads 100%. */
function remainingPct(limit: UsageLimit): number | undefined {
	if (limit.status === "exhausted") return 0;
	const remaining = limit.amount.remainingFraction ?? (limit.amount.usedFraction !== undefined ? 1 - limit.amount.usedFraction : undefined);
	if (remaining === undefined) return undefined;
	return Math.floor(Math.min(Math.max(remaining, 0), 1) * 100);
}

interface Rendered {
	text: string;
	/** Earliest reset already in the past: the cached report is stale. */
	stale: boolean;
}

function render(limits: UsageLimit[], provider: string, ctx: ExtensionContext, now: number): Rendered | undefined {
	const theme = ctx.ui.theme;
	const ordered = [...limits].sort((a, b) => {
		const tierDelta = Number(a.scope.tier !== undefined) - Number(b.scope.tier !== undefined);
		if (tierDelta !== 0) return tierDelta;
		return (a.window?.durationMs ?? Number.MAX_SAFE_INTEGER) - (b.window?.durationMs ?? Number.MAX_SAFE_INTEGER);
	});

	let stale = false;
	const parts: string[] = [];
	for (const limit of ordered) {
		const resetsAt = limit.window?.resetsAt;
		const elapsed = resetsAt !== undefined && resetsAt <= now;
		if (elapsed) stale = true;
		// A window whose reset has passed is full again until the next fetch says otherwise.
		const pct = elapsed ? 100 : remainingPct(limit);
		if (pct === undefined) continue;
		const countdown = !elapsed && resetsAt !== undefined ? ` ↻${formatDuration(resetsAt - now)}` : "";
		const part = `${windowLabel(limit, provider)} 剩${pct}%${countdown}`;
		if (pct < CRITICAL_REMAINING_PCT) parts.push(theme.fg("error", part));
		else if (pct < WARN_REMAINING_PCT) parts.push(theme.fg("warning", part));
		else parts.push(part);
	}
	if (parts.length === 0) return undefined;
	return { text: parts.join(" · "), stale };
}

// ---------------------------------------------------------------------------
// Extension
// ---------------------------------------------------------------------------

export default function usageStatus(pi: ExtensionAPI): void {
	let reports: UsageReport[] | null = null;
	let lastFetchAt = 0;
	let inflight: Promise<void> | null = null;

	const enabled = (ctx: ExtensionContext): boolean => ctx.hasUI && ctx.agent.kind === "main";

	function update(ctx: ExtensionContext): void {
		const model = ctx.model;
		const host = resolveUsageHost(ctx);
		if (!model || !host || !reports) {
			ctx.ui.setStatus(STATUS_KEY, undefined);
			return;
		}
		const now = Date.now();
		const report = pickReport(reports, model.provider, host.identity(model.provider, ctx.sessionManager.getSessionId()));
		const rendered = report ? render(limitsForModel(report, model.id), report.provider, ctx, now) : undefined;
		ctx.ui.setStatus(STATUS_KEY, rendered?.text);
		if (rendered?.stale && now - lastFetchAt >= MIN_REFETCH_MS) void refresh(ctx);
	}

	function refresh(ctx: ExtensionContext): Promise<void> {
		if (inflight) return inflight;
		const host = resolveUsageHost(ctx);
		if (!host) {
			update(ctx);
			return Promise.resolve();
		}
		lastFetchAt = Date.now();
		inflight = (async () => {
			try {
				const fetched = await host.fetchReports(AbortSignal.timeout(FETCH_TIMEOUT_MS));
				if (fetched) reports = fetched;
			} catch (error) {
				// Keep the last good reports; the next interval retries.
				pi.logger.debug("usage-status: fetch failed", { error: String(error) });
			} finally {
				inflight = null;
			}
			update(ctx);
		})();
		return inflight;
	}

	pi.on("session_start", async (_event, ctx) => {
		if (!enabled(ctx)) return;
		update(ctx);
		ctx.setInterval(() => update(ctx), RENDER_INTERVAL_MS);
		ctx.setInterval(() => refresh(ctx), FETCH_INTERVAL_MS);
		void refresh(ctx);
	});

	pi.on("agent_end", async (_event, ctx) => {
		if (!enabled(ctx)) return;
		if (Date.now() - lastFetchAt >= MIN_REFETCH_MS) void refresh(ctx);
		else update(ctx);
	});

	pi.on("turn_start", async (_event, ctx) => {
		if (enabled(ctx)) update(ctx);
	});
}
