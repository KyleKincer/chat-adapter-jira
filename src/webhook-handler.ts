import { createHmac, timingSafeEqual } from "node:crypto";
import type { JiraCommentWebhookPayload } from "./types.js";

export interface WebhookResult {
	type: "comment_created" | "comment_updated" | "comment_deleted" | "ignored";
	response: Response;
	payload?: JiraCommentWebhookPayload;
}

/**
 * Handle a Jira Cloud webhook request.
 * Verifies HMAC-SHA256 signature and routes by webhookEvent.
 */
export async function handleJiraWebhook(
	request: Request,
	webhookSecret: string,
): Promise<WebhookResult> {
	const bodyText = await request.text();

	// Step 1: Verify HMAC signature
	const signature = request.headers.get("x-hub-signature");
	if (!verifySignature(bodyText, signature, webhookSecret)) {
		return {
			type: "ignored",
			response: new Response(null, { status: 401 }),
		};
	}

	// Step 2: Parse body
	let payload: JiraCommentWebhookPayload;
	try {
		payload = JSON.parse(bodyText) as JiraCommentWebhookPayload;
	} catch {
		return {
			type: "ignored",
			response: new Response(null, { status: 400 }),
		};
	}

	// Step 3: Route by event type
	const event = payload.webhookEvent;

	switch (event) {
		case "comment_created":
			return {
				type: "comment_created",
				response: new Response(null, { status: 200 }),
				payload,
			};

		case "comment_updated":
			return {
				type: "comment_updated",
				response: new Response(null, { status: 200 }),
				payload,
			};

		case "comment_deleted":
			return {
				type: "comment_deleted",
				response: new Response(null, { status: 200 }),
				payload,
			};

		default:
			return {
				type: "ignored",
				response: new Response(null, { status: 200 }),
			};
	}
}

/**
 * Verify the HMAC-SHA256 signature from Jira.
 * Signature format: "sha256=<hex_digest>"
 */
function verifySignature(
	body: string,
	signature: string | null,
	secret: string,
): boolean {
	if (!signature) return false;

	const parts = signature.split("=");
	if (parts.length !== 2 || parts[0] !== "sha256") return false;

	const expected = createHmac("sha256", secret)
		.update(body, "utf-8")
		.digest("hex");

	const received = parts[1] as string;

	if (expected.length !== received.length) return false;

	return timingSafeEqual(
		Buffer.from(expected, "hex"),
		Buffer.from(received, "hex"),
	);
}
