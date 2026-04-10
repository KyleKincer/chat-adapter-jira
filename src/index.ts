// chat-adapter-jira
// Jira Cloud adapter for Vercel Chat SDK — issue comments as chat threads

export { JiraAdapter, createJiraAdapter } from "./adapter.js";
export { JiraFormatConverter } from "./format-converter.js";
export { JiraClient } from "./jira-client.js";
export {
	adfToMdast,
	adfToPlainText,
	mdastToAdf,
	textToAdf,
} from "./adf-converter.js";
export { cardToAdf, cardToFallbackText } from "./cards.js";
export {
	encodeThreadId,
	decodeThreadId,
	channelIdFromThreadId,
	projectKeyFromChannelId,
} from "./thread-id.js";
export {
	handleJiraWebhook,
} from "./webhook-handler.js";
export type { WebhookResult } from "./webhook-handler.js";
export {
	parseCommentWebhook,
	parseCommentResponse,
} from "./message-parser.js";
export { handleJiraError, NotImplementedError } from "./errors.js";
export type {
	JiraAdapterConfig,
	JiraThreadId,
	JiraRawMessage,
	JiraComment,
	JiraUser,
	JiraIssueRef,
	JiraProject,
	JiraCommentWebhookPayload,
	JiraSearchResult,
	JiraCommentList,
	AdfDocument,
	AdfNode,
	AdfMark,
} from "./types.js";
