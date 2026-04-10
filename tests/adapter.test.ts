import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { JiraAdapter, createJiraAdapter } from "../src/adapter.js";
import commentCreatedFixture from "./fixtures/comment-created.json";

const SECRET = "test-secret";

function sign(body: string): string {
	return `sha256=${createHmac("sha256", SECRET).update(body, "utf-8").digest("hex")}`;
}

describe("JiraAdapter", () => {
	describe("constructor", () => {
		it("creates adapter with config", () => {
			const adapter = new JiraAdapter({
				site: "mysite",
				email: "bot@example.com",
				apiToken: "token",
				botName: "TestBot",
			});
			expect(adapter.name).toBe("jira");
			expect(adapter.userName).toBe("TestBot");
			expect(adapter.persistMessageHistory).toBe(false);
		});

		it("defaults name to Bot", () => {
			const orig1 = process.env.JIRA_BOT_NAME;
			const orig2 = process.env.BOT_USERNAME;
			delete process.env.JIRA_BOT_NAME;
			delete process.env.BOT_USERNAME;

			const adapter = new JiraAdapter({});
			expect(adapter.userName).toBe("Bot");

			if (orig1) process.env.JIRA_BOT_NAME = orig1;
			if (orig2) process.env.BOT_USERNAME = orig2;
		});
	});

	describe("createJiraAdapter", () => {
		it("returns an adapter instance", () => {
			const adapter = createJiraAdapter({ site: "s", email: "e", apiToken: "t" });
			expect(adapter).toBeInstanceOf(JiraAdapter);
		});
	});

	describe("thread ID delegation", () => {
		const adapter = new JiraAdapter({ site: "s", email: "e", apiToken: "t" });

		it("encodes and decodes", () => {
			const data = { issueKey: "PROJ-42" };
			const encoded = adapter.encodeThreadId(data);
			expect(adapter.decodeThreadId(encoded)).toEqual(data);
		});

		it("derives channel ID", () => {
			expect(adapter.channelIdFromThreadId("jira:PROJ-42")).toBe("jira:PROJ");
		});
	});

	describe("renderFormatted", () => {
		it("converts mdast to markdown", () => {
			const adapter = new JiraAdapter({ site: "s", email: "e", apiToken: "t" });
			const content = {
				type: "root" as const,
				children: [
					{
						type: "paragraph" as const,
						children: [{ type: "text" as const, value: "Hello" }],
					},
				],
			};
			expect(adapter.renderFormatted(content)).toBe("Hello");
		});
	});

	describe("not-implemented methods", () => {
		const adapter = new JiraAdapter({ site: "s", email: "e", apiToken: "t" });

		it("addReaction throws", () => {
			expect(() => adapter.addReaction("t", "m", "thumbsup")).toThrow("not supported");
		});

		it("removeReaction throws", () => {
			expect(() => adapter.removeReaction("t", "m", "thumbsup")).toThrow("not supported");
		});

		it("startTyping throws", () => {
			expect(() => adapter.startTyping("t")).toThrow("not supported");
		});
	});

	describe("handleWebhook", () => {
		it("accepts valid comment_created webhook", async () => {
			const adapter = new JiraAdapter({
				site: "s",
				email: "e",
				apiToken: "t",
				webhookSecret: SECRET,
			});

			const body = JSON.stringify(commentCreatedFixture);
			const req = new Request("https://example.com/webhook", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Hub-Signature": sign(body),
				},
				body,
			});

			const response = await adapter.handleWebhook(req);
			expect(response.status).toBe(200);
		});

		it("rejects invalid signature", async () => {
			const adapter = new JiraAdapter({
				site: "s",
				email: "e",
				apiToken: "t",
				webhookSecret: SECRET,
			});

			const body = JSON.stringify(commentCreatedFixture);
			const req = new Request("https://example.com/webhook", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Hub-Signature": "sha256=wrong",
				},
				body,
			});

			const response = await adapter.handleWebhook(req);
			expect(response.status).toBe(401);
		});

		it("skips self-echo", async () => {
			const adapter = new JiraAdapter({
				site: "s",
				email: "e",
				apiToken: "t",
				webhookSecret: SECRET,
				botAccountId: "557058:user-001", // same as fixture user
			});

			const body = JSON.stringify(commentCreatedFixture);
			const req = new Request("https://example.com/webhook", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Hub-Signature": sign(body),
				},
				body,
			});

			const response = await adapter.handleWebhook(req);
			expect(response.status).toBe(200);
			// Should have returned without processing
		});
	});

	describe("initialize", () => {
		it("throws when credentials are missing", async () => {
			const adapter = new JiraAdapter({});
			const mockChat = { processMessage: vi.fn() };

			const origSite = process.env.JIRA_SITE;
			const origEmail = process.env.JIRA_EMAIL;
			const origToken = process.env.JIRA_API_TOKEN;
			delete process.env.JIRA_SITE;
			delete process.env.JIRA_EMAIL;
			delete process.env.JIRA_API_TOKEN;

			await expect(adapter.initialize(mockChat)).rejects.toThrow(
				"Missing required credentials",
			);

			if (origSite) process.env.JIRA_SITE = origSite;
			if (origEmail) process.env.JIRA_EMAIL = origEmail;
			if (origToken) process.env.JIRA_API_TOKEN = origToken;
		});
	});

	describe("operations without initialization", () => {
		const adapter = new JiraAdapter({ site: "s", email: "e", apiToken: "t" });

		it("postMessage throws", async () => {
			await expect(adapter.postMessage("jira:PROJ-1", "hi")).rejects.toThrow("not initialized");
		});

		it("editMessage throws", async () => {
			await expect(adapter.editMessage("jira:PROJ-1", "1", "hi")).rejects.toThrow("not initialized");
		});

		it("deleteMessage throws", async () => {
			await expect(adapter.deleteMessage("jira:PROJ-1", "1")).rejects.toThrow("not initialized");
		});

		it("fetchMessages throws", async () => {
			await expect(adapter.fetchMessages("jira:PROJ-1")).rejects.toThrow("not initialized");
		});

		it("fetchThread throws", async () => {
			await expect(adapter.fetchThread("jira:PROJ-1")).rejects.toThrow("not initialized");
		});
	});
});
