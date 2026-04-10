import { parseMarkdown } from "chat";
import type { Content, Root, RootContent } from "mdast";

/**
 * Format converter for Jira.
 * Converts mdast AST to markdown string for renderFormatted().
 * (ADF conversion is handled by adf-converter.ts separately.)
 */
export class JiraFormatConverter {
	/**
	 * Convert mdast AST to markdown string.
	 */
	fromAst(ast: Root): string {
		return ast.children
			.map((node) => this.nodeToMarkdown(node))
			.join("\n\n");
	}

	/**
	 * Parse markdown to mdast AST.
	 */
	toAst(text: string): Root {
		return parseMarkdown(text);
	}

	extractPlainText(text: string): string {
		return text;
	}

	private nodeToMarkdown(node: RootContent): string {
		switch (node.type) {
			case "paragraph":
				return this.inlinesToMarkdown(node.children as Content[]);
			case "heading":
				return `${"#".repeat(node.depth)} ${this.inlinesToMarkdown(node.children as Content[])}`;
			case "blockquote":
				return node.children
					.map((c: RootContent) => this.nodeToMarkdown(c))
					.map((line: string) => `> ${line}`)
					.join("\n");
			case "list":
				return node.children
					.map((item: RootContent, i: number) => {
						const prefix = node.ordered
							? `${(node.start ?? 1) + i}. `
							: "- ";
						const content = (
							item as { children: RootContent[] }
						).children
							.map((c: RootContent) => this.nodeToMarkdown(c))
							.join("\n");
						return `${prefix}${content}`;
					})
					.join("\n");
			case "code":
				return node.lang
					? `\`\`\`${node.lang}\n${node.value}\n\`\`\``
					: `\`\`\`\n${node.value}\n\`\`\``;
			case "thematicBreak":
				return "---";
			default:
				if ("value" in node && typeof node.value === "string")
					return node.value;
				if ("children" in node && Array.isArray(node.children))
					return this.inlinesToMarkdown(
						node.children as Content[],
					);
				return "";
		}
	}

	private inlinesToMarkdown(children: Content[]): string {
		return children
			.map((child) => this.inlineToMarkdown(child))
			.join("");
	}

	private inlineToMarkdown(node: Content): string {
		switch (node.type) {
			case "text":
				return node.value;
			case "strong":
				return `**${this.inlinesToMarkdown(node.children)}**`;
			case "emphasis":
				return `*${this.inlinesToMarkdown(node.children)}*`;
			case "inlineCode":
				return `\`${node.value}\``;
			case "link":
				return `[${this.inlinesToMarkdown(node.children)}](${node.url})`;
			case "image":
				return `![${node.alt || ""}](${node.url})`;
			case "break":
				return "\n";
			case "delete":
				return `~~${this.inlinesToMarkdown(node.children)}~~`;
			default:
				if ("value" in node && typeof node.value === "string")
					return node.value;
				if ("children" in node && Array.isArray(node.children))
					return this.inlinesToMarkdown(
						node.children as Content[],
					);
				return "";
		}
	}
}
