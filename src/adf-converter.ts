/**
 * Bidirectional conversion between Atlassian Document Format (ADF) and mdast.
 *
 * ADF is a JSON tree: doc > block nodes > inline nodes/text with marks.
 * mdast is the Chat SDK's AST format (unified/remark).
 * The two are structurally similar, making conversion straightforward.
 */

import type { Content, Root, RootContent } from "mdast";
import type { AdfDocument, AdfMark, AdfNode } from "./types.js";

// mdast's strict type hierarchy makes some conversions fiddly.
// We use type assertions where the runtime values are correct
// but the static types don't capture the dynamic ADF → mdast mapping.
type AnyMdastChildren = Content[];

// --- ADF → mdast ---

/**
 * Convert an ADF document to an mdast AST.
 */
export function adfToMdast(adf: AdfDocument): Root {
	if (!adf.content) {
		return { type: "root", children: [] };
	}
	const children = adf.content
		.map(adfBlockToMdast)
		.filter((n): n is RootContent => n !== null);
	return { type: "root", children };
}

function adfBlockToMdast(node: AdfNode): RootContent | null {
	switch (node.type) {
		case "paragraph":
			return {
				type: "paragraph",
				children: adfInlinesToMdast(node.content) as AnyMdastChildren,
			} as unknown as RootContent;

		case "heading": {
			const level = (node.attrs?.level as number) || 1;
			return {
				type: "heading",
				depth: Math.min(Math.max(level, 1), 6) as 1 | 2 | 3 | 4 | 5 | 6,
				children: adfInlinesToMdast(node.content) as AnyMdastChildren,
			} as unknown as RootContent;
		}

		case "bulletList":
			return {
				type: "list",
				ordered: false,
				spread: false,
				children: (node.content || []).map((item) => ({
					type: "listItem" as const,
					spread: false,
					children: (item.content || [])
						.map(adfBlockToMdast)
						.filter((n): n is RootContent => n !== null),
				})),
			} as unknown as RootContent;

		case "orderedList":
			return {
				type: "list",
				ordered: true,
				start: (node.attrs?.order as number) ?? 1,
				spread: false,
				children: (node.content || []).map((item) => ({
					type: "listItem" as const,
					spread: false,
					children: (item.content || [])
						.map(adfBlockToMdast)
						.filter((n): n is RootContent => n !== null),
				})),
			} as unknown as RootContent;

		case "blockquote":
			return {
				type: "blockquote",
				children: (node.content || [])
					.map(adfBlockToMdast)
					.filter((n): n is RootContent => n !== null),
			} as unknown as RootContent;

		case "codeBlock":
			return {
				type: "code",
				lang: (node.attrs?.language as string) || null,
				value: extractText(node),
			};

		case "rule":
			return { type: "thematicBreak" };

		case "panel":
			// Render as blockquote with panel type prefix
			return {
				type: "blockquote",
				children: (node.content || [])
					.map(adfBlockToMdast)
					.filter((n): n is RootContent => n !== null),
			} as unknown as RootContent;

		case "table":
			return adfTableToMdast(node);

		default:
			// Unknown block type — try to extract text as a paragraph
			if (node.content) {
				const text = extractText(node);
				if (text) {
					return {
						type: "paragraph",
						children: [{ type: "text", value: text }],
					};
				}
			}
			return null;
	}
}

function adfInlinesToMdast(nodes?: AdfNode[]): Content[] {
	if (!nodes) return [];
	const result: Content[] = [];

	for (const node of nodes) {
		switch (node.type) {
			case "text": {
				const textValue = node.text || "";
				if (!node.marks || node.marks.length === 0) {
					result.push({ type: "text", value: textValue });
				} else {
					result.push(wrapWithMarks(textValue, node.marks));
				}
				break;
			}

			case "hardBreak":
				result.push({ type: "break" });
				break;

			case "mention":
				result.push({
					type: "text",
					value: `@${(node.attrs?.text as string) || (node.attrs?.id as string) || "unknown"}`,
				});
				break;

			case "emoji":
				result.push({
					type: "text",
					value: `:${(node.attrs?.shortName as string) || "emoji"}:`,
				});
				break;

			case "inlineCard":
				if (node.attrs?.url) {
					result.push({
						type: "link",
						url: node.attrs.url as string,
						children: [
							{
								type: "text",
								value: (node.attrs.url as string),
							},
						],
					});
				}
				break;

			case "date":
				result.push({
					type: "text",
					value: node.attrs?.timestamp
						? new Date(
								Number(node.attrs.timestamp),
							).toLocaleDateString()
						: "",
				});
				break;

			case "status":
				result.push({
					type: "text",
					value: `[${(node.attrs?.text as string) || "status"}]`,
				});
				break;

			default:
				if (node.text) {
					result.push({ type: "text", value: node.text });
				}
				break;
		}
	}

	return result;
}

function wrapWithMarks(text: string, marks: AdfMark[]): Content {
	let node: Content = { type: "text", value: text };

	for (const mark of marks) {
		switch (mark.type) {
			case "strong":
				node = { type: "strong", children: [node] };
				break;
			case "em":
				node = { type: "emphasis", children: [node] };
				break;
			case "code":
				node = { type: "inlineCode", value: text };
				break;
			case "strike":
				node = { type: "delete", children: [node] };
				break;
			case "link":
				node = {
					type: "link",
					url: (mark.attrs?.href as string) || "",
					children: [node],
				};
				break;
			// underline, textColor, subsup — no mdast equivalent, pass through
		}
	}

	return node;
}

function adfTableToMdast(node: AdfNode): RootContent | null {
	if (!node.content) return null;

	const rows = node.content
		.filter((r) => r.type === "tableRow")
		.map((row) => ({
			type: "tableRow" as const,
			children: (row.content || [])
				.filter(
					(c) =>
						c.type === "tableCell" ||
						c.type === "tableHeader",
				)
				.map((cell) => ({
					type: "tableCell" as const,
					children: adfInlinesToMdast(
						cell.content?.[0]?.content,
					),
				})),
		}));

	if (rows.length === 0) return null;

	return {
		type: "table",
		align: null,
		children: rows,
	} as unknown as RootContent;
}

// --- ADF → plain text ---

/**
 * Extract plain text from an ADF document.
 */
export function adfToPlainText(adf: AdfDocument): string {
	if (!adf.content) return "";
	return adf.content.map(extractBlockText).filter(Boolean).join("\n\n");
}

function extractBlockText(node: AdfNode): string {
	switch (node.type) {
		case "paragraph":
		case "heading":
			return extractText(node);
		case "bulletList":
		case "orderedList":
			return (node.content || [])
				.map((item, i) => {
					const prefix =
						node.type === "orderedList" ? `${i + 1}. ` : "- ";
					return `${prefix}${extractText(item)}`;
				})
				.join("\n");
		case "blockquote":
			return (node.content || [])
				.map(extractBlockText)
				.map((line) => `> ${line}`)
				.join("\n");
		case "codeBlock":
			return extractText(node);
		case "rule":
			return "---";
		default:
			return extractText(node);
	}
}

function extractText(node: AdfNode): string {
	if (node.text) return node.text;
	if (node.type === "hardBreak") return "\n";
	if (node.type === "mention")
		return `@${(node.attrs?.text as string) || ""}`;
	if (node.type === "emoji")
		return `:${(node.attrs?.shortName as string) || ""}:`;
	if (!node.content) return "";
	return node.content.map(extractText).join("");
}

// --- mdast → ADF ---

/**
 * Convert an mdast AST to an ADF document.
 */
export function mdastToAdf(ast: Root): AdfDocument {
	const content = ast.children
		.map(mdastBlockToAdf)
		.filter((n): n is AdfNode => n !== null);
	return { version: 1, type: "doc", content };
}

function mdastBlockToAdf(node: RootContent): AdfNode | null {
	switch (node.type) {
		case "paragraph":
			return {
				type: "paragraph",
				content: mdastInlinesToAdf(node.children),
			};

		case "heading":
			return {
				type: "heading",
				attrs: { level: node.depth },
				content: mdastInlinesToAdf(node.children),
			};

		case "list":
			return {
				type: node.ordered ? "orderedList" : "bulletList",
				...(node.ordered && node.start != null
					? { attrs: { order: node.start } }
					: {}),
				content: node.children.map((item) => ({
					type: "listItem",
					content: item.children
						.map((c) => mdastBlockToAdf(c as RootContent))
						.filter((n): n is AdfNode => n !== null),
				})),
			};

		case "blockquote":
			return {
				type: "blockquote",
				content: node.children
					.map((c) => mdastBlockToAdf(c))
					.filter((n): n is AdfNode => n !== null),
			};

		case "code":
			return {
				type: "codeBlock",
				...(node.lang ? { attrs: { language: node.lang } } : {}),
				content: [{ type: "text", text: node.value }],
			};

		case "thematicBreak":
			return { type: "rule" };

		case "table":
			return mdastTableToAdf(node);

		default:
			// Try to handle as inline content in a paragraph
			if ("children" in node && Array.isArray(node.children)) {
				return {
					type: "paragraph",
					content: mdastInlinesToAdf(node.children as Content[]),
				};
			}
			if ("value" in node && typeof node.value === "string") {
				return {
					type: "paragraph",
					content: [{ type: "text", text: node.value }],
				};
			}
			return null;
	}
}

function mdastInlinesToAdf(nodes: Content[]): AdfNode[] {
	const result: AdfNode[] = [];

	for (const node of nodes) {
		switch (node.type) {
			case "text":
				result.push({ type: "text", text: node.value });
				break;

			case "strong":
				for (const adfNode of mdastInlinesToAdf(node.children)) {
					result.push(addMark(adfNode, { type: "strong" }));
				}
				break;

			case "emphasis":
				for (const adfNode of mdastInlinesToAdf(node.children)) {
					result.push(addMark(adfNode, { type: "em" }));
				}
				break;

			case "delete":
				for (const adfNode of mdastInlinesToAdf(node.children)) {
					result.push(addMark(adfNode, { type: "strike" }));
				}
				break;

			case "inlineCode":
				result.push({
					type: "text",
					text: node.value,
					marks: [{ type: "code" }],
				});
				break;

			case "link":
				for (const adfNode of mdastInlinesToAdf(node.children)) {
					result.push(
						addMark(adfNode, {
							type: "link",
							attrs: { href: node.url },
						}),
					);
				}
				break;

			case "image":
				// Render as link text since ADF media requires upload
				result.push({
					type: "text",
					text: node.alt || node.url,
					marks: [
						{
							type: "link",
							attrs: { href: node.url },
						},
					],
				});
				break;

			case "break":
				result.push({ type: "hardBreak" });
				break;

			default:
				if ("value" in node && typeof node.value === "string") {
					result.push({ type: "text", text: node.value });
				} else if (
					"children" in node &&
					Array.isArray(node.children)
				) {
					result.push(
						...mdastInlinesToAdf(node.children as Content[]),
					);
				}
				break;
		}
	}

	return result;
}

function addMark(node: AdfNode, mark: AdfMark): AdfNode {
	return {
		...node,
		marks: [...(node.marks || []), mark],
	};
}

function mdastTableToAdf(
	node: RootContent & { children: Array<{ children: Array<{ children: Content[] }> }> },
): AdfNode {
	const rows = node.children.map((row, rowIdx) => ({
		type: rowIdx === 0 ? "tableRow" : "tableRow",
		content: row.children.map((cell) => ({
			type: rowIdx === 0 ? "tableHeader" : "tableCell",
			content: [
				{
					type: "paragraph",
					content: mdastInlinesToAdf(cell.children),
				},
			],
		})),
	}));

	return { type: "table", content: rows };
}

// --- Convenience: plain text → ADF ---

/**
 * Wrap a plain text string in a simple ADF document.
 */
export function textToAdf(text: string): AdfDocument {
	const paragraphs = text.split(/\n\n+/).filter((p) => p.trim());
	return {
		version: 1,
		type: "doc",
		content: paragraphs.map((p) => ({
			type: "paragraph",
			content: [{ type: "text", text: p.trim() }],
		})),
	};
}
