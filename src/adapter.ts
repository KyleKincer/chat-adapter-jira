import type {
	Adapter,
	AdapterPostableMessage,
	ChannelInfo,
	EmojiValue,
	FetchOptions,
	FetchResult,
	FormattedContent,
	ListThreadsOptions,
	ListThreadsResult,
	RawMessage,
	ThreadInfo,
	WebhookOptions,
} from "chat";
import { Message, parseMarkdown } from "chat";
import { mdastToAdf, textToAdf } from "./adf-converter.js";
import { cardToAdf } from "./cards.js";
import { NotImplementedError } from "./errors.js";
import { JiraFormatConverter } from "./format-converter.js";
import { JiraClient } from "./jira-client.js";
import {
	parseCommentResponse,
	parseCommentWebhook,
} from "./message-parser.js";
import {
	channelIdFromThreadId,
	decodeThreadId,
	encodeThreadId,
	projectKeyFromChannelId,
} from "./thread-id.js";
import type {
	AdfDocument,
	JiraAdapterConfig,
	JiraCommentWebhookPayload,
	JiraRawMessage,
	JiraThreadId,
} from "./types.js";
import { handleJiraWebhook } from "./webhook-handler.js";

interface ChatInstance {
	processMessage(
		adapter: Adapter,
		threadId: string,
		message: Message,
		options?: WebhookOptions,
	): void;
}

export class JiraAdapter
	implements Adapter<JiraThreadId, JiraRawMessage>
{
	readonly name = "jira";
	readonly userName: string;
	readonly persistMessageHistory = false;

	private _botAccountId: string | undefined;
	private chat: ChatInstance | null = null;
	readonly config: JiraAdapterConfig;
	private readonly formatConverter = new JiraFormatConverter();
	private client: JiraClient | null = null;

	get botUserId(): string | undefined {
		return this._botAccountId;
	}

	constructor(config: JiraAdapterConfig) {
		this.config = config;
		this.userName =
			config.botName ||
			process.env.JIRA_BOT_NAME ||
			process.env.BOT_USERNAME ||
			"Bot";
		this._botAccountId =
			config.botAccountId || process.env.JIRA_BOT_ACCOUNT_ID;
	}

	// --- Lifecycle ---

	async initialize(chat: ChatInstance): Promise<void> {
		this.chat = chat;

		const site = this.config.site || process.env.JIRA_SITE;
		const email = this.config.email || process.env.JIRA_EMAIL;
		const apiToken =
			this.config.apiToken || process.env.JIRA_API_TOKEN;

		if (!site || !email || !apiToken) {
			throw new Error(
				"Missing required credentials: site, email, and apiToken must be provided via config or environment variables",
			);
		}

		this.client = new JiraClient(site, email, apiToken);

		// Resolve bot account ID if not configured
		if (!this._botAccountId) {
			try {
				const user = await this.client.getCurrentUser();
				this._botAccountId = user.accountId;
				this.config.logger?.info(
					`Resolved bot user: ${user.displayName} (${user.accountId})`,
				);
			} catch (error) {
				this.config.logger?.warn(
					"Failed to resolve bot account ID — self-echo detection may not work",
					error,
				);
			}
		}
	}

	async disconnect(): Promise<void> {
		// No persistent connections to clean up
	}

	// --- Thread ID ---

	encodeThreadId(platformData: JiraThreadId): string {
		return encodeThreadId(platformData);
	}

	decodeThreadId(threadId: string): JiraThreadId {
		return decodeThreadId(threadId);
	}

	channelIdFromThreadId(threadId: string): string {
		return channelIdFromThreadId(threadId);
	}

	// --- Webhook ---

	async handleWebhook(
		request: Request,
		options?: WebhookOptions,
	): Promise<Response> {
		const secret =
			this.config.webhookSecret ||
			process.env.JIRA_WEBHOOK_SECRET ||
			"";

		const result = await handleJiraWebhook(request, secret);

		if (result.type === "comment_created" && result.payload) {
			const payload = result.payload;

			// Self-echo detection
			if (
				this._botAccountId &&
				payload.comment.author.accountId === this._botAccountId
			) {
				return result.response;
			}

			const processingPromise = this.processComment(
				payload,
				options,
			);
			if (options?.waitUntil) {
				options.waitUntil(processingPromise);
			} else {
				processingPromise.catch((error) => {
					this.config.logger?.error(
						"Comment processing failed",
						error,
					);
				});
			}
		}

		return result.response;
	}

	private async processComment(
		payload: JiraCommentWebhookPayload,
		options?: WebhookOptions,
	): Promise<void> {
		if (!this.chat) return;

		const message = parseCommentWebhook(
			payload,
			this._botAccountId,
		);
		this.chat.processMessage(
			this,
			message.threadId,
			message,
			options,
		);
	}

	// --- Message Parsing ---

	parseMessage(raw: JiraRawMessage): Message<JiraRawMessage> {
		return parseCommentResponse(
			raw.comment,
			raw.issue.key,
			this._botAccountId,
		);
	}

	// --- Messaging ---

	async postMessage(
		threadId: string,
		message: AdapterPostableMessage,
	): Promise<RawMessage<JiraRawMessage>> {
		if (!this.client) throw new Error("Adapter not initialized");

		const decoded = decodeThreadId(threadId);
		const adf = this.renderPostableToAdf(message);

		const comment = await this.client.addComment(
			decoded.issueKey,
			adf,
		);

		return {
			id: comment.id,
			threadId,
			raw: { comment, issue: { id: "", key: decoded.issueKey } },
		};
	}

	async editMessage(
		threadId: string,
		messageId: string,
		message: AdapterPostableMessage,
	): Promise<RawMessage<JiraRawMessage>> {
		if (!this.client) throw new Error("Adapter not initialized");

		const decoded = decodeThreadId(threadId);
		const adf = this.renderPostableToAdf(message);

		const comment = await this.client.updateComment(
			decoded.issueKey,
			messageId,
			adf,
		);

		return {
			id: comment.id,
			threadId,
			raw: { comment, issue: { id: "", key: decoded.issueKey } },
		};
	}

	async deleteMessage(
		threadId: string,
		messageId: string,
	): Promise<void> {
		if (!this.client) throw new Error("Adapter not initialized");

		const decoded = decodeThreadId(threadId);
		await this.client.deleteComment(decoded.issueKey, messageId);
	}

	// --- Reactions (not supported — no public API) ---

	addReaction(
		_threadId: string,
		_messageId: string,
		_emoji: EmojiValue | string,
	): Promise<void> {
		throw new NotImplementedError("addReaction");
	}

	removeReaction(
		_threadId: string,
		_messageId: string,
		_emoji: EmojiValue | string,
	): Promise<void> {
		throw new NotImplementedError("removeReaction");
	}

	// --- Typing (not applicable) ---

	startTyping(
		_threadId: string,
		_status?: string,
	): Promise<void> {
		throw new NotImplementedError("startTyping");
	}

	// --- History ---

	async fetchMessages(
		threadId: string,
		options?: FetchOptions,
	): Promise<FetchResult<JiraRawMessage>> {
		if (!this.client) throw new Error("Adapter not initialized");

		const decoded = decodeThreadId(threadId);
		const limit = options?.limit ?? 50;
		const startAt = options?.cursor
			? Number.parseInt(options.cursor, 10)
			: 0;

		const result = await this.client.listComments(
			decoded.issueKey,
			{ startAt, maxResults: limit, orderBy: "+created" },
		);

		const messages = result.comments.map((c) =>
			parseCommentResponse(c, decoded.issueKey, this._botAccountId),
		);

		const nextStart = result.startAt + result.comments.length;
		const nextCursor =
			nextStart < result.total ? String(nextStart) : undefined;

		return { messages, nextCursor };
	}

	async fetchThread(threadId: string): Promise<ThreadInfo> {
		if (!this.client) throw new Error("Adapter not initialized");

		const decoded = decodeThreadId(threadId);
		const issue = await this.client.getIssue(decoded.issueKey);

		return {
			id: threadId,
			channelId: channelIdFromThreadId(threadId),
			metadata: {
				issueKey: decoded.issueKey,
				summary: issue.fields?.summary,
				status: issue.fields?.status?.name,
				issueType: issue.fields?.issuetype?.name,
				assignee: issue.fields?.assignee?.displayName,
				reporter: issue.fields?.reporter?.displayName,
				priority: issue.fields?.priority?.name,
				projectKey: issue.fields?.project?.key,
				projectName: issue.fields?.project?.name,
			},
		};
	}

	async listThreads(
		channelId: string,
		options?: ListThreadsOptions,
	): Promise<ListThreadsResult<JiraRawMessage>> {
		if (!this.client) throw new Error("Adapter not initialized");

		const projectKey = projectKeyFromChannelId(channelId);
		const limit = options?.limit ?? 20;
		const startAt = options?.cursor
			? Number.parseInt(options.cursor, 10)
			: 0;

		const result = await this.client.search(
			`project = "${projectKey}" ORDER BY updated DESC`,
			{ startAt, maxResults: limit },
		);

		const threads = result.issues.map((issue) => {
			const threadId = encodeThreadId({ issueKey: issue.key });
			const summary =
				issue.fields?.summary || issue.key;

			const rootMessage = new Message<JiraRawMessage>({
				id: `issue-${issue.key}`,
				threadId,
				text: summary,
				formatted: parseMarkdown(summary),
				raw: {
					comment: {
						id: "0",
						author: {
							accountId: "",
							displayName: "",
						},
						body: textToAdf(summary),
						created:
							issue.fields?.created || "",
						updated:
							issue.fields?.updated || "",
					},
					issue,
				},
				author: {
					userId: "",
					userName: "",
					fullName: "",
					isBot: false,
					isMe: false,
				},
				metadata: {
					dateSent: new Date(
						issue.fields?.created || Date.now(),
					),
					edited: false,
				},
				attachments: [],
			});

			return { id: threadId, threadId, rootMessage };
		});

		const nextStart = result.startAt + result.issues.length;
		const nextCursor =
			nextStart < result.total ? String(nextStart) : undefined;

		return { threads, nextCursor };
	}

	// --- Channel ---

	async fetchChannelInfo(channelId: string): Promise<ChannelInfo> {
		if (!this.client) throw new Error("Adapter not initialized");

		const projectKey = projectKeyFromChannelId(channelId);
		const project = await this.client.getProject(projectKey);

		return {
			id: channelId,
			name: project.name,
			metadata: {
				key: project.key,
				description: project.description,
				lead: project.lead?.displayName,
				issueTypes: project.issueTypes?.map((t) => t.name),
			},
		};
	}

	// --- Formatting ---

	renderFormatted(content: FormattedContent): string {
		return this.formatConverter.fromAst(content);
	}

	// --- Helpers ---

	private renderPostableToAdf(
		message: AdapterPostableMessage,
	): AdfDocument {
		if (typeof message === "string") {
			return textToAdf(message);
		}

		// CardElement directly
		if (
			"type" in message &&
			"children" in message &&
			!("card" in message) &&
			!("raw" in message) &&
			!("markdown" in message) &&
			!("ast" in message)
		) {
			return cardToAdf(
				message as unknown as Parameters<typeof cardToAdf>[0],
			);
		}

		if ("raw" in message && typeof message.raw === "string") {
			return textToAdf(message.raw);
		}

		if (
			"markdown" in message &&
			typeof message.markdown === "string"
		) {
			const ast = parseMarkdown(message.markdown);
			return mdastToAdf(ast);
		}

		if ("ast" in message && message.ast) {
			return mdastToAdf(message.ast as FormattedContent);
		}

		if ("card" in message && message.card) {
			return cardToAdf(
				message.card as unknown as Parameters<typeof cardToAdf>[0],
			);
		}

		return textToAdf("");
	}
}

/**
 * Create a new Jira adapter instance.
 */
export function createJiraAdapter(
	config: JiraAdapterConfig = {},
): JiraAdapter {
	return new JiraAdapter(config);
}
