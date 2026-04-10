import { handleJiraError } from "./errors.js";
import type {
	AdfDocument,
	JiraComment,
	JiraCommentList,
	JiraIssueRef,
	JiraProject,
	JiraSearchResult,
	JiraUser,
} from "./types.js";

/**
 * Thin wrapper around Jira Cloud REST API v3.
 * Uses basic auth (email + API token).
 */
export class JiraClient {
	private readonly apiBase: string;
	private readonly authHeader: string;

	constructor(site: string, email: string, apiToken: string) {
		this.apiBase = `https://${site}.atlassian.net/rest/api/3`;
		this.authHeader = `Basic ${Buffer.from(`${email}:${apiToken}`).toString("base64")}`;
	}

	private async request<T>(
		method: string,
		path: string,
		body?: unknown,
	): Promise<T> {
		const url = `${this.apiBase}${path}`;

		const response = await fetch(url, {
			method,
			headers: {
				Authorization: this.authHeader,
				"Content-Type": "application/json",
				Accept: "application/json",
			},
			body: body !== undefined ? JSON.stringify(body) : undefined,
		});

		if (!response.ok) {
			const errorBody = await response.json().catch(() => null);
			const statusCode = response.status;
			const message =
				(errorBody as Record<string, string>)?.message ||
				(Array.isArray(
					(errorBody as Record<string, unknown>)?.errorMessages,
				)
					? (
							(errorBody as Record<string, string[]>)
								.errorMessages
						).join(", ")
					: null) ||
				response.statusText;
			const retryAfter = response.headers.get("Retry-After");

			handleJiraError(
				{
					statusCode,
					message,
					...(retryAfter
						? { retryAfter: Number(retryAfter) }
						: {}),
				},
				`${method} ${path}`,
			);
		}

		if (response.status === 204) {
			return undefined as unknown as T;
		}

		const text = await response.text();
		if (!text) {
			return undefined as unknown as T;
		}

		return JSON.parse(text) as T;
	}

	// --- Current User ---

	async getCurrentUser(): Promise<JiraUser> {
		return this.request<JiraUser>("GET", "/myself");
	}

	// --- Comments ---

	async listComments(
		issueKey: string,
		options?: {
			startAt?: number;
			maxResults?: number;
			orderBy?: string;
		},
	): Promise<JiraCommentList> {
		const startAt = options?.startAt ?? 0;
		const maxResults = options?.maxResults ?? 50;
		const orderBy = options?.orderBy ?? "+created";
		return this.request(
			"GET",
			`/issue/${encodeURIComponent(issueKey)}/comment?startAt=${startAt}&maxResults=${maxResults}&orderBy=${encodeURIComponent(orderBy)}`,
		);
	}

	async getComment(
		issueKey: string,
		commentId: string,
	): Promise<JiraComment> {
		return this.request(
			"GET",
			`/issue/${encodeURIComponent(issueKey)}/comment/${commentId}`,
		);
	}

	async addComment(
		issueKey: string,
		body: AdfDocument,
	): Promise<JiraComment> {
		return this.request(
			"POST",
			`/issue/${encodeURIComponent(issueKey)}/comment`,
			{ body },
		);
	}

	async updateComment(
		issueKey: string,
		commentId: string,
		body: AdfDocument,
	): Promise<JiraComment> {
		return this.request(
			"PUT",
			`/issue/${encodeURIComponent(issueKey)}/comment/${commentId}`,
			{ body },
		);
	}

	async deleteComment(
		issueKey: string,
		commentId: string,
	): Promise<void> {
		return this.request(
			"DELETE",
			`/issue/${encodeURIComponent(issueKey)}/comment/${commentId}`,
		);
	}

	// --- Issues ---

	async getIssue(
		issueKey: string,
		fields?: string[],
	): Promise<JiraIssueRef> {
		const fieldsParam = fields
			? `?fields=${fields.join(",")}`
			: "?fields=summary,status,project,issuetype,assignee,reporter,priority,created,updated";
		return this.request(
			"GET",
			`/issue/${encodeURIComponent(issueKey)}${fieldsParam}`,
		);
	}

	// --- Search (JQL) ---

	async search(
		jql: string,
		options?: {
			startAt?: number;
			maxResults?: number;
			fields?: string[];
		},
	): Promise<JiraSearchResult> {
		const fields = options?.fields ?? [
			"summary",
			"status",
			"issuetype",
			"assignee",
			"created",
			"updated",
		];
		const startAt = options?.startAt ?? 0;
		const maxResults = options?.maxResults ?? 50;
		return this.request(
			"GET",
			`/search/jql?jql=${encodeURIComponent(jql)}&startAt=${startAt}&maxResults=${maxResults}&fields=${fields.join(",")}`,
		);
	}

	// --- Projects ---

	async getProject(projectKey: string): Promise<JiraProject> {
		return this.request(
			"GET",
			`/project/${encodeURIComponent(projectKey)}`,
		);
	}
}
