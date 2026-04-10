import { describe, expect, it } from "vitest";
import {
	adfToMdast,
	adfToPlainText,
	mdastToAdf,
	textToAdf,
} from "../src/adf-converter.js";
import type { AdfDocument } from "../src/types.js";
import type { Root } from "mdast";
import adfRich from "./fixtures/adf-rich.json";

describe("adfToPlainText", () => {
	it("extracts text from a simple paragraph", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [{ type: "text", text: "Hello world" }],
				},
			],
		};
		expect(adfToPlainText(adf)).toBe("Hello world");
	});

	it("extracts text from multiple paragraphs", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [{ type: "text", text: "First" }],
				},
				{
					type: "paragraph",
					content: [{ type: "text", text: "Second" }],
				},
			],
		};
		expect(adfToPlainText(adf)).toBe("First\n\nSecond");
	});

	it("extracts text from bold/italic nodes", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "text", text: "bold", marks: [{ type: "strong" }] },
						{ type: "text", text: " text" },
					],
				},
			],
		};
		expect(adfToPlainText(adf)).toBe("bold text");
	});

	it("extracts text from lists", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "bulletList",
					content: [
						{
							type: "listItem",
							content: [
								{
									type: "paragraph",
									content: [{ type: "text", text: "Item A" }],
								},
							],
						},
						{
							type: "listItem",
							content: [
								{
									type: "paragraph",
									content: [{ type: "text", text: "Item B" }],
								},
							],
						},
					],
				},
			],
		};
		const result = adfToPlainText(adf);
		expect(result).toContain("- Item A");
		expect(result).toContain("- Item B");
	});

	it("extracts text from mentions", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "mention", attrs: { text: "Alice", id: "123" } },
						{ type: "text", text: " said hi" },
					],
				},
			],
		};
		expect(adfToPlainText(adf)).toBe("@Alice said hi");
	});

	it("extracts text from the rich fixture", () => {
		const text = adfToPlainText(adfRich as AdfDocument);
		expect(text).toContain("Summary");
		expect(text).toContain("bold");
		expect(text).toContain("First item");
		expect(text).toContain("const x = 1;");
		expect(text).toContain("@Alice");
	});

	it("handles empty document", () => {
		const adf: AdfDocument = { version: 1, type: "doc", content: [] };
		expect(adfToPlainText(adf)).toBe("");
	});
});

describe("adfToMdast", () => {
	it("converts a paragraph", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [{ type: "text", text: "Hello" }],
				},
			],
		};
		const ast = adfToMdast(adf);
		expect(ast.type).toBe("root");
		expect(ast.children[0]!.type).toBe("paragraph");
	});

	it("converts headings with correct depth", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "heading",
					attrs: { level: 3 },
					content: [{ type: "text", text: "Title" }],
				},
			],
		};
		const ast = adfToMdast(adf);
		const heading = ast.children[0] as { type: string; depth: number };
		expect(heading.type).toBe("heading");
		expect(heading.depth).toBe(3);
	});

	it("converts bold marks to strong", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "text", text: "bold", marks: [{ type: "strong" }] },
					],
				},
			],
		};
		const ast = adfToMdast(adf);
		const para = ast.children[0] as { children: Array<{ type: string }> };
		expect(para.children[0]!.type).toBe("strong");
	});

	it("converts link marks", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "click",
							marks: [{ type: "link", attrs: { href: "https://example.com" } }],
						},
					],
				},
			],
		};
		const ast = adfToMdast(adf);
		const para = ast.children[0] as {
			children: Array<{ type: string; url?: string }>;
		};
		expect(para.children[0]!.type).toBe("link");
		expect(para.children[0]!.url).toBe("https://example.com");
	});

	it("converts code blocks", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "codeBlock",
					attrs: { language: "js" },
					content: [{ type: "text", text: "const x = 1;" }],
				},
			],
		};
		const ast = adfToMdast(adf);
		const code = ast.children[0] as {
			type: string;
			lang: string;
			value: string;
		};
		expect(code.type).toBe("code");
		expect(code.lang).toBe("js");
		expect(code.value).toBe("const x = 1;");
	});

	it("converts bullet lists", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [
				{
					type: "bulletList",
					content: [
						{
							type: "listItem",
							content: [
								{
									type: "paragraph",
									content: [{ type: "text", text: "Item" }],
								},
							],
						},
					],
				},
			],
		};
		const ast = adfToMdast(adf);
		const list = ast.children[0] as { type: string; ordered: boolean };
		expect(list.type).toBe("list");
		expect(list.ordered).toBe(false);
	});

	it("converts thematic breaks", () => {
		const adf: AdfDocument = {
			version: 1,
			type: "doc",
			content: [{ type: "rule" }],
		};
		const ast = adfToMdast(adf);
		expect(ast.children[0]!.type).toBe("thematicBreak");
	});

	it("handles the rich fixture", () => {
		const ast = adfToMdast(adfRich as AdfDocument);
		expect(ast.children.length).toBeGreaterThan(0);
		const types = ast.children.map((c) => c.type);
		expect(types).toContain("heading");
		expect(types).toContain("paragraph");
		expect(types).toContain("list");
		expect(types).toContain("code");
		expect(types).toContain("blockquote");
		expect(types).toContain("thematicBreak");
	});
});

describe("mdastToAdf", () => {
	it("converts a paragraph", () => {
		const ast: Root = {
			type: "root",
			children: [
				{
					type: "paragraph",
					children: [{ type: "text", value: "Hello" }],
				},
			],
		};
		const adf = mdastToAdf(ast);
		expect(adf.version).toBe(1);
		expect(adf.type).toBe("doc");
		expect(adf.content[0]!.type).toBe("paragraph");
		expect(adf.content[0]!.content![0]!.text).toBe("Hello");
	});

	it("converts strong to bold mark", () => {
		const ast: Root = {
			type: "root",
			children: [
				{
					type: "paragraph",
					children: [
						{
							type: "strong",
							children: [{ type: "text", value: "bold" }],
						},
					],
				},
			],
		};
		const adf = mdastToAdf(ast);
		const textNode = adf.content[0]!.content![0]!;
		expect(textNode.text).toBe("bold");
		expect(textNode.marks).toContainEqual({ type: "strong" });
	});

	it("converts links to link marks", () => {
		const ast: Root = {
			type: "root",
			children: [
				{
					type: "paragraph",
					children: [
						{
							type: "link",
							url: "https://example.com",
							children: [{ type: "text", value: "click" }],
						},
					],
				},
			],
		};
		const adf = mdastToAdf(ast);
		const textNode = adf.content[0]!.content![0]!;
		expect(textNode.text).toBe("click");
		expect(textNode.marks).toContainEqual({
			type: "link",
			attrs: { href: "https://example.com" },
		});
	});

	it("converts code blocks", () => {
		const ast: Root = {
			type: "root",
			children: [
				{ type: "code", lang: "ts", value: "const x = 1;" },
			],
		};
		const adf = mdastToAdf(ast);
		expect(adf.content[0]!.type).toBe("codeBlock");
		expect(adf.content[0]!.attrs?.language).toBe("ts");
	});

	it("converts headings", () => {
		const ast: Root = {
			type: "root",
			children: [
				{
					type: "heading",
					depth: 2,
					children: [{ type: "text", value: "Title" }],
				},
			],
		};
		const adf = mdastToAdf(ast);
		expect(adf.content[0]!.type).toBe("heading");
		expect(adf.content[0]!.attrs?.level).toBe(2);
	});

	it("converts bullet lists", () => {
		const ast: Root = {
			type: "root",
			children: [
				{
					type: "list",
					ordered: false,
					spread: false,
					children: [
						{
							type: "listItem",
							spread: false,
							children: [
								{
									type: "paragraph",
									children: [{ type: "text", value: "Item" }],
								},
							],
						},
					],
				},
			],
		};
		const adf = mdastToAdf(ast);
		expect(adf.content[0]!.type).toBe("bulletList");
	});

	it("roundtrips simple content through ADF", () => {
		const ast: Root = {
			type: "root",
			children: [
				{
					type: "paragraph",
					children: [{ type: "text", value: "Hello world" }],
				},
			],
		};
		const adf = mdastToAdf(ast);
		const backToMdast = adfToMdast(adf);
		expect(backToMdast.children[0]!.type).toBe("paragraph");
		const para = backToMdast.children[0] as {
			children: Array<{ value: string }>;
		};
		expect(para.children[0]!.value).toBe("Hello world");
	});
});

describe("textToAdf", () => {
	it("wraps text in an ADF paragraph", () => {
		const adf = textToAdf("Hello");
		expect(adf.version).toBe(1);
		expect(adf.type).toBe("doc");
		expect(adf.content[0]!.type).toBe("paragraph");
		expect(adf.content[0]!.content![0]!.text).toBe("Hello");
	});

	it("splits double newlines into paragraphs", () => {
		const adf = textToAdf("First\n\nSecond");
		expect(adf.content).toHaveLength(2);
	});

	it("handles empty string", () => {
		const adf = textToAdf("");
		expect(adf.content).toHaveLength(0);
	});
});
