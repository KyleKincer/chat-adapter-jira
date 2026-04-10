import { Message } from "chat";
import { adfToMdast, adfToPlainText } from "./adf-converter.js";
import { encodeThreadId } from "./thread-id.js";
import type {
	JiraComment,
	JiraCommentWebhookPayload,
	JiraRawMessage,
} from "./types.js";

/**
 * Parse a Jira comment webhook payload into a Chat SDK Message.
 */
export function parseCommentWebhook(
	payload: JiraCommentWebhookPayload,
	botAccountId?: string,
): Message<JiraRawMessage> {
	const { comment, issue, user } = payload;

	const threadId = encodeThreadId({ issueKey: issue.key });

	const raw: JiraRawMessage = { comment, issue, user };

	const text = adfToPlainText(comment.body);
	const formatted = adfToMdast(comment.body);

	return new Message<JiraRawMessage>({
		id: comment.id,
		threadId,
		text,
		formatted,
		raw,
		author: {
			userId: comment.author.accountId,
			userName: comment.author.displayName,
			fullName: comment.author.displayName,
			isBot: false,
			isMe: botAccountId
				? comment.author.accountId === botAccountId
				: false,
		},
		metadata: {
			dateSent: new Date(comment.created),
			edited: comment.created !== comment.updated,
			...(comment.created !== comment.updated
				? { editedAt: new Date(comment.updated) }
				: {}),
		},
		attachments: [],
	});
}

/**
 * Parse a Jira comment API response into a Chat SDK Message.
 * Used for fetchMessages (comment objects from the Comments API).
 */
export function parseCommentResponse(
	comment: JiraComment,
	issueKey: string,
	botAccountId?: string,
): Message<JiraRawMessage> {
	const threadId = encodeThreadId({ issueKey });

	const raw: JiraRawMessage = {
		comment,
		issue: { id: "", key: issueKey },
	};

	const text = adfToPlainText(comment.body);
	const formatted = adfToMdast(comment.body);

	return new Message<JiraRawMessage>({
		id: comment.id,
		threadId,
		text,
		formatted,
		raw,
		author: {
			userId: comment.author.accountId,
			userName: comment.author.displayName,
			fullName: comment.author.displayName,
			isBot: false,
			isMe: botAccountId
				? comment.author.accountId === botAccountId
				: false,
		},
		metadata: {
			dateSent: new Date(comment.created),
			edited: comment.created !== comment.updated,
			...(comment.created !== comment.updated
				? { editedAt: new Date(comment.updated) }
				: {}),
		},
		attachments: [],
	});
}
