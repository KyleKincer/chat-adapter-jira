import { describe, expect, it } from "vitest";
import { parseCommentWebhook, parseCommentResponse } from "../src/message-parser.js";
import type { JiraCommentWebhookPayload, JiraComment, AdfDocument } from "../src/types.js";
import commentCreatedFixture from "./fixtures/comment-created.json";

describe("parseCommentWebhook", () => {
	it("parses a comment_created payload into a Message", () => {
		const msg = parseCommentWebhook(
			commentCreatedFixture as unknown as JiraCommentWebhookPayload,
		);
		expect(msg.id).toBe("10100");
		expect(msg.threadId).toBe("jira:PROJ-42");
		expect(msg.text).toContain("root cause");
		expect(msg.text).toContain("session timeout");
		expect(msg.author.userId).toBe("557058:user-001");
		expect(msg.author.userName).toBe("Alice Smith");
		expect(msg.author.isMe).toBe(false);
	});

	it("sets isMe when bot account matches", () => {
		const msg = parseCommentWebhook(
			commentCreatedFixture as unknown as JiraCommentWebhookPayload,
			"557058:user-001",
		);
		expect(msg.author.isMe).toBe(true);
	});

	it("detects edited comments", () => {
		const payload = {
			...commentCreatedFixture,
			comment: {
				...commentCreatedFixture.comment,
				updated: "2026-04-10T13:00:00.000+0000",
			},
		};
		const msg = parseCommentWebhook(
			payload as unknown as JiraCommentWebhookPayload,
		);
		expect(msg.metadata.edited).toBe(true);
		expect(msg.metadata.editedAt).toBeDefined();
	});

	it("preserves raw data", () => {
		const msg = parseCommentWebhook(
			commentCreatedFixture as unknown as JiraCommentWebhookPayload,
		);
		expect(msg.raw.comment).toBeDefined();
		expect(msg.raw.issue).toBeDefined();
		expect(msg.raw.issue.key).toBe("PROJ-42");
	});

	it("generates formatted mdast content", () => {
		const msg = parseCommentWebhook(
			commentCreatedFixture as unknown as JiraCommentWebhookPayload,
		);
		expect(msg.formatted.type).toBe("root");
		expect(msg.formatted.children.length).toBeGreaterThan(0);
	});
});

describe("parseCommentResponse", () => {
	it("parses a comment API response into a Message", () => {
		const comment: JiraComment = {
			id: "200",
			author: {
				accountId: "557058:bot-001",
				displayName: "Bot",
			},
			body: {
				version: 1,
				type: "doc",
				content: [
					{
						type: "paragraph",
						content: [{ type: "text", text: "Bot reply" }],
					},
				],
			},
			created: "2026-04-10T14:00:00.000+0000",
			updated: "2026-04-10T14:00:00.000+0000",
		};

		const msg = parseCommentResponse(comment, "ENG-100", "557058:bot-001");
		expect(msg.id).toBe("200");
		expect(msg.threadId).toBe("jira:ENG-100");
		expect(msg.text).toBe("Bot reply");
		expect(msg.author.isMe).toBe(true);
		expect(msg.author.userName).toBe("Bot");
	});
});
