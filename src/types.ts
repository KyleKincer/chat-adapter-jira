import type { Logger } from "chat";

/**
 * Decoded thread identifier for Jira threads.
 */
export interface JiraThreadId {
	/** Issue key (e.g., "PROJ-42") */
	issueKey: string;
}

/**
 * Raw message type wrapping a Jira comment with its context.
 */
export interface JiraRawMessage {
	/** The comment object */
	comment: JiraComment;
	/** Issue context */
	issue: JiraIssueRef;
	/** User who triggered the event (from webhook) */
	user?: JiraUser;
}

/**
 * ADF document node (Atlassian Document Format).
 */
export interface AdfDocument {
	version: 1;
	type: "doc";
	content: AdfNode[];
}

/**
 * ADF node — can be block or inline.
 */
export interface AdfNode {
	type: string;
	content?: AdfNode[];
	text?: string;
	marks?: AdfMark[];
	attrs?: Record<string, unknown>;
}

/**
 * ADF mark (bold, italic, link, etc.).
 */
export interface AdfMark {
	type: string;
	attrs?: Record<string, unknown>;
}

/**
 * Jira user object.
 */
export interface JiraUser {
	self?: string;
	accountId: string;
	displayName: string;
	emailAddress?: string;
	active?: boolean;
	avatarUrls?: Record<string, string>;
}

/**
 * Jira comment object (v3 API).
 */
export interface JiraComment {
	self?: string;
	id: string;
	author: JiraUser;
	body: AdfDocument;
	updateAuthor?: JiraUser;
	created: string;
	updated: string;
	jsdPublic?: boolean;
	visibility?: {
		type: string;
		value: string;
		identifier?: string;
	};
}

/**
 * Jira issue reference (subset of fields from webhook/API).
 */
export interface JiraIssueRef {
	id: string;
	key: string;
	self?: string;
	fields?: {
		summary?: string;
		status?: { name: string; id?: string };
		project?: { key: string; name: string; id?: string };
		issuetype?: { name: string; id?: string; subtask?: boolean };
		assignee?: JiraUser | null;
		reporter?: JiraUser | null;
		priority?: { name: string; id?: string };
		created?: string;
		updated?: string;
		description?: AdfDocument | null;
	};
}

/**
 * Jira project object.
 */
export interface JiraProject {
	self?: string;
	id: string;
	key: string;
	name: string;
	description?: string;
	lead?: JiraUser;
	issueTypes?: Array<{ id: string; name: string; subtask: boolean }>;
	style?: string;
}

/**
 * Webhook payload for comment_created / comment_updated events.
 */
export interface JiraCommentWebhookPayload {
	timestamp: number;
	webhookEvent: "comment_created" | "comment_updated" | "comment_deleted";
	user: JiraUser;
	issue: JiraIssueRef;
	comment: JiraComment;
}

/**
 * Jira search response (JQL).
 */
export interface JiraSearchResult {
	startAt: number;
	maxResults: number;
	total: number;
	issues: JiraIssueRef[];
}

/**
 * Jira comment list response.
 */
export interface JiraCommentList {
	startAt: number;
	maxResults: number;
	total: number;
	comments: JiraComment[];
}

/**
 * Adapter configuration.
 */
export interface JiraAdapterConfig {
	/**
	 * Jira Cloud site domain (e.g., "mycompany" for mycompany.atlassian.net).
	 * Falls back to JIRA_SITE env var.
	 */
	site?: string;

	/**
	 * Email address associated with the API token.
	 * Falls back to JIRA_EMAIL env var.
	 */
	email?: string;

	/**
	 * Jira API token.
	 * Falls back to JIRA_API_TOKEN env var.
	 */
	apiToken?: string;

	/**
	 * Webhook secret for HMAC-SHA256 verification.
	 * Falls back to JIRA_WEBHOOK_SECRET env var.
	 */
	webhookSecret?: string;

	/**
	 * Bot display name.
	 * Falls back to JIRA_BOT_NAME or BOT_USERNAME env var.
	 * Auto-detected via API if not set.
	 */
	botName?: string;

	/**
	 * Bot Atlassian account ID for self-echo detection.
	 * Falls back to JIRA_BOT_ACCOUNT_ID env var.
	 * Auto-detected via GET /myself if not set.
	 */
	botAccountId?: string;

	/** Logger instance. */
	logger?: Logger;
}
