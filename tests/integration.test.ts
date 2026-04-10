/**
 * Integration tests against a real Jira Cloud instance.
 *
 * Exercises the full API path: authenticate, post/edit/delete comments,
 * fetch history, issue metadata, project info, and JQL search.
 *
 * Requires .env.test with valid credentials. Skipped if credentials are missing.
 * Run with: pnpm test:integration
 */
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { JiraClient } from "../src/jira-client.js";
import { adfToPlainText, adfToMdast, mdastToAdf, textToAdf } from "../src/adf-converter.js";
import { parseCommentResponse } from "../src/message-parser.js";
import { encodeThreadId, decodeThreadId, channelIdFromThreadId } from "../src/thread-id.js";
import type { AdfDocument, JiraComment } from "../src/types.js";

config({ path: ".env.test" });

const site = process.env.JIRA_SITE;
const email = process.env.JIRA_EMAIL;
const apiToken = process.env.JIRA_API_TOKEN;
const botAccountId = process.env.JIRA_BOT_ACCOUNT_ID;
const testProject = process.env.JIRA_TEST_PROJECT;
const testIssueKey = process.env.JIRA_TEST_ISSUE_KEY;

const canRun = site && email && apiToken && testProject && testIssueKey;

describe.skipIf(!canRun)("Integration: Jira Cloud API", () => {
	let client: JiraClient;
	const createdCommentIds: string[] = [];

	beforeAll(() => {
		client = new JiraClient(site!, email!, apiToken!);
	});

	// --- Authentication ---

	it("authenticates and resolves current user", async () => {
		const user = await client.getCurrentUser();
		expect(user.accountId).toBeTruthy();
		expect(user.displayName).toBeTruthy();
	});

	// --- Project Info ---

	it("fetches project info", async () => {
		const project = await client.getProject(testProject!);
		expect(project.key).toBe(testProject!);
		expect(project.name).toBeTruthy();
	});

	// --- Issue Info ---

	it("fetches issue metadata", async () => {
		const issue = await client.getIssue(testIssueKey!);
		expect(issue.key).toBe(testIssueKey!);
		expect(issue.fields?.summary).toBe("chat-adapter-jira integration test");
		expect(issue.fields?.project?.key).toBe(testProject!);
	});

	// --- Comments CRUD ---

	let commentId: string;

	it("creates a comment with ADF body", async () => {
		const adf = textToAdf(`Integration test comment: ${Date.now()}`);
		const comment = await client.addComment(testIssueKey!, adf);
		commentId = comment.id;
		createdCommentIds.push(commentId);

		expect(comment.id).toBeTruthy();
		expect(comment.author.accountId).toBe(botAccountId);
		const text = adfToPlainText(comment.body);
		expect(text).toContain("Integration test comment");
	});

	it("creates a comment with rich ADF (bold, code, link)", async () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "text", text: "This is " },
						{ type: "text", text: "bold", marks: [{ type: "strong" }] },
						{ type: "text", text: " and " },
						{ type: "text", text: "code", marks: [{ type: "code" }] },
						{ type: "text", text: " with a " },
						{
							type: "text",
							text: "link",
							marks: [{ type: "link", attrs: { href: "https://example.com" } }],
						},
					],
				},
			],
		};
		const comment = await client.addComment(testIssueKey!, adf);
		createdCommentIds.push(comment.id);

		const text = adfToPlainText(comment.body);
		expect(text).toContain("bold");
		expect(text).toContain("code");
		expect(text).toContain("link");
	});

	it("edits the comment", async () => {
		const newAdf = textToAdf(`Edited comment: ${Date.now()}`);
		const updated = await client.updateComment(testIssueKey!, commentId, newAdf);

		const text = adfToPlainText(updated.body);
		expect(text).toContain("Edited comment");
		expect(updated.id).toBe(commentId);
	});

	// --- Fetch Comments ---

	it("lists comments on the issue", async () => {
		const result = await client.listComments(testIssueKey!, {
			orderBy: "+created",
		});
		expect(result.comments.length).toBeGreaterThanOrEqual(1);

		const found = result.comments.find((c) => c.id === commentId);
		expect(found).toBeTruthy();
	});

	it("fetches a single comment", async () => {
		const comment = await client.getComment(testIssueKey!, commentId);
		expect(comment.id).toBe(commentId);
		expect(comment.author.accountId).toBeTruthy();
	});

	// --- Parse Comment into Message ---

	it("parses a comment into a Chat SDK Message", async () => {
		const comment = await client.getComment(testIssueKey!, commentId);
		const msg = parseCommentResponse(comment, testIssueKey!, botAccountId);

		expect(msg.id).toBe(commentId);
		expect(msg.threadId).toBe(`jira:${testIssueKey!}`);
		expect(msg.text).toContain("Edited comment");
		expect(msg.author.isMe).toBe(true);
		expect(msg.formatted.type).toBe("root");
	});

	// --- ADF Round-trip ---

	it("round-trips markdown through mdast → ADF → mdast", () => {
		const originalAst = {
			type: "root" as const,
			children: [
				{
					type: "paragraph" as const,
					children: [
						{ type: "text" as const, value: "Hello " },
						{
							type: "strong" as const,
							children: [{ type: "text" as const, value: "world" }],
						},
					],
				},
			],
		};

		const adf = mdastToAdf(originalAst);
		expect(adf.type).toBe("doc");

		const backToMdast = adfToMdast(adf);
		expect(backToMdast.children[0]!.type).toBe("paragraph");
	});

	// --- Thread ID with real data ---

	it("encodes and decodes thread ID with real issue key", () => {
		const threadId = encodeThreadId({ issueKey: testIssueKey! });
		expect(threadId).toBe(`jira:${testIssueKey!}`);

		const decoded = decodeThreadId(threadId);
		expect(decoded.issueKey).toBe(testIssueKey!);

		const channel = channelIdFromThreadId(threadId);
		expect(channel).toBe(`jira:${testProject!}`);
	});

	// --- JQL Search ---

	it("searches issues via JQL", async () => {
		const result = await client.search(
			`project = "${testProject!}" ORDER BY created DESC`,
			{ maxResults: 5 },
		);
		expect(result.issues.length).toBeGreaterThanOrEqual(1);

		const found = result.issues.find((i) => i.key === testIssueKey!);
		expect(found).toBeTruthy();
	});

	// --- Delete Comments ---

	it("deletes the test comment", async () => {
		await client.deleteComment(testIssueKey!, commentId);

		// Verify it's gone
		const result = await client.listComments(testIssueKey!);
		const found = result.comments.find((c) => c.id === commentId);
		expect(found).toBeUndefined();

		// Remove from cleanup list
		const idx = createdCommentIds.indexOf(commentId);
		if (idx !== -1) createdCommentIds.splice(idx, 1);
	});

	// --- Cleanup ---

	afterAll(async () => {
		if (!client || !testIssueKey) return;

		for (const id of createdCommentIds) {
			try {
				await client.deleteComment(testIssueKey, id);
			} catch {
				// Best-effort cleanup
			}
		}
	});
});
