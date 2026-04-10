import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleJiraWebhook } from "../src/webhook-handler.js";
import commentCreatedFixture from "./fixtures/comment-created.json";

const SECRET = "test-webhook-secret";

function sign(body: string, secret: string): string {
	const hmac = createHmac("sha256", secret).update(body, "utf-8").digest("hex");
	return `sha256=${hmac}`;
}

function makeRequest(payload: unknown, secret = SECRET): Request {
	const body = JSON.stringify(payload);
	return new Request("https://example.com/webhook", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-Hub-Signature": sign(body, secret),
		},
		body,
	});
}

describe("handleJiraWebhook", () => {
	it("accepts valid HMAC signature for comment_created", async () => {
		const req = makeRequest(commentCreatedFixture);
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("comment_created");
		expect(result.response.status).toBe(200);
		expect(result.payload).toBeDefined();
		expect(result.payload!.comment.id).toBe("10100");
	});

	it("rejects invalid HMAC signature", async () => {
		const body = JSON.stringify(commentCreatedFixture);
		const req = new Request("https://example.com/webhook", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-Hub-Signature": "sha256=invalid",
			},
			body,
		});
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("ignored");
		expect(result.response.status).toBe(401);
	});

	it("rejects missing signature", async () => {
		const body = JSON.stringify(commentCreatedFixture);
		const req = new Request("https://example.com/webhook", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body,
		});
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("ignored");
		expect(result.response.status).toBe(401);
	});

	it("routes comment_updated events", async () => {
		const payload = { ...commentCreatedFixture, webhookEvent: "comment_updated" };
		const req = makeRequest(payload);
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("comment_updated");
		expect(result.response.status).toBe(200);
	});

	it("routes comment_deleted events", async () => {
		const payload = { ...commentCreatedFixture, webhookEvent: "comment_deleted" };
		const req = makeRequest(payload);
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("comment_deleted");
		expect(result.response.status).toBe(200);
	});

	it("ignores unknown events", async () => {
		const payload = { ...commentCreatedFixture, webhookEvent: "issue_created" };
		const req = makeRequest(payload);
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("ignored");
		expect(result.response.status).toBe(200);
	});

	it("returns 400 for invalid JSON", async () => {
		const body = "not json";
		const sig = sign(body, SECRET);
		const req = new Request("https://example.com/webhook", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-Hub-Signature": sig,
			},
			body,
		});
		const result = await handleJiraWebhook(req, SECRET);
		expect(result.type).toBe("ignored");
		expect(result.response.status).toBe(400);
	});
});
