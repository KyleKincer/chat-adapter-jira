import type { AdfDocument, AdfNode } from "./types.js";

/**
 * Render a Chat SDK CardElement to an ADF document.
 * Since Jira doesn't have rich card rendering, we convert cards
 * to formatted ADF content (bold titles, field labels, links).
 */

interface CardChild {
	type: string;
	text?: string;
	children?: CardChild[];
	url?: string;
	alt?: string;
	src?: string;
	label?: string;
	value?: string;
	rows?: Array<Record<string, unknown>>;
	columns?: Array<{ header: string; accessorKey: string }>;
}

interface CardElement {
	type: string;
	children?: CardChild[];
}

export function cardToAdf(card: CardElement): AdfDocument {
	if (!card.children) {
		return { version: 1, type: "doc", content: [] };
	}

	const content: AdfNode[] = [];
	for (const child of card.children) {
		const nodes = childToAdf(child);
		content.push(...nodes);
	}

	return { version: 1, type: "doc", content };
}

function childToAdf(child: CardChild): AdfNode[] {
	switch (child.type) {
		case "card-title":
			return [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: child.text || extractText(child),
							marks: [{ type: "strong" }],
						},
					],
				},
			];

		case "card-subtitle":
		case "card-text":
		case "text":
			return [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: child.text || extractText(child),
						},
					],
				},
			];

		case "card-field":
		case "field":
			if (child.label && child.value) {
				return [
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: `${child.label}: `,
								marks: [{ type: "strong" }],
							},
							{ type: "text", text: child.value },
						],
					},
				];
			}
			return [];

		case "card-fields":
		case "fields":
			return (child.children || []).flatMap(childToAdf);

		case "card-action":
		case "action":
			if (child.url) {
				return [
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: child.text || "Link",
								marks: [
									{
										type: "link",
										attrs: { href: child.url },
									},
								],
							},
						],
					},
				];
			}
			if (child.text) {
				return [
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: child.text,
								marks: [{ type: "strong" }],
							},
						],
					},
				];
			}
			return [];

		case "card-actions":
		case "actions":
			return (child.children || []).flatMap(childToAdf);

		case "card-divider":
		case "divider":
			return [{ type: "rule" }];

		case "card-image":
		case "image":
			// ADF media requires upload — render as link
			if (child.src || child.url) {
				return [
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: child.alt || child.src || child.url || "Image",
								marks: [
									{
										type: "link",
										attrs: {
											href:
												child.src ||
												child.url ||
												"",
										},
									},
								],
							},
						],
					},
				];
			}
			return [];

		case "card-table":
		case "table":
			return cardTableToAdf(child);

		default: {
			const text = child.text || extractText(child);
			if (text) {
				return [
					{
						type: "paragraph",
						content: [{ type: "text", text }],
					},
				];
			}
			return [];
		}
	}
}

function extractText(node: CardChild): string {
	if (node.text) return node.text;
	if (node.children)
		return node.children.map(extractText).filter(Boolean).join("");
	return "";
}

function cardTableToAdf(child: CardChild): AdfNode[] {
	if (!child.columns || !child.rows) return [];

	const headerRow: AdfNode = {
		type: "tableRow",
		content: child.columns.map((col) => ({
			type: "tableHeader",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: col.header,
							marks: [{ type: "strong" }],
						},
					],
				},
			],
		})),
	};

	const dataRows: AdfNode[] = child.rows.map((row) => ({
		type: "tableRow",
		content: child.columns!.map((col) => ({
			type: "tableCell",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: String(row[col.accessorKey] ?? ""),
						},
					],
				},
			],
		})),
	}));

	return [{ type: "table", content: [headerRow, ...dataRows] }];
}

/**
 * Convert a CardElement to plain text fallback.
 */
export function cardToFallbackText(card: CardElement): string {
	if (!card.children) return "";
	return card.children
		.map((child) => {
			if (child.text) return child.text;
			if (child.label && child.value)
				return `${child.label}: ${child.value}`;
			if (child.children) return cardToFallbackText(child as CardElement);
			return "";
		})
		.filter(Boolean)
		.join("\n");
}
