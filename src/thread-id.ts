import { ValidationError } from "@chat-adapter/shared";
import type { JiraThreadId } from "./types.js";

const PREFIX = "jira";

// jira:{ISSUEKEY} — e.g., jira:PROJ-42
const THREAD_RE = /^([A-Z][A-Z0-9_]+-\d+)$/;

/**
 * Encode platform-specific thread data into a Chat SDK thread ID string.
 */
export function encodeThreadId(data: JiraThreadId): string {
	return `${PREFIX}:${data.issueKey}`;
}

/**
 * Decode a Chat SDK thread ID string back to platform-specific data.
 */
export function decodeThreadId(threadId: string): JiraThreadId {
	if (!threadId.startsWith(`${PREFIX}:`)) {
		throw new ValidationError(
			PREFIX,
			`Invalid Jira thread ID: ${threadId}`,
		);
	}
	const rest = threadId.slice(PREFIX.length + 1);
	if (!THREAD_RE.test(rest)) {
		throw new ValidationError(
			PREFIX,
			`Invalid Jira thread ID: ${threadId}`,
		);
	}
	return { issueKey: rest };
}

/**
 * Derive the channel ID (project) from a thread ID.
 */
export function channelIdFromThreadId(threadId: string): string {
	const { issueKey } = decodeThreadId(threadId);
	const projectKey = issueKey.split("-").slice(0, -1).join("-");
	return `${PREFIX}:${projectKey}`;
}

/**
 * Extract the project key from a channel ID.
 */
export function projectKeyFromChannelId(channelId: string): string {
	if (!channelId.startsWith(`${PREFIX}:`)) {
		throw new ValidationError(
			PREFIX,
			`Invalid Jira channel ID: ${channelId}`,
		);
	}
	return channelId.slice(PREFIX.length + 1);
}
