import { describe, expect, it } from "vitest";
import { cardToAdf, cardToFallbackText } from "../src/cards.js";

describe("cardToAdf", () => {
	it("renders a title as bold paragraph", () => {
		const card = {
			type: "card",
			children: [{ type: "card-title", text: "Alert" }],
		};
		const adf = cardToAdf(card);
		expect(adf.type).toBe("doc");
		expect(adf.content[0]!.type).toBe("paragraph");
		expect(adf.content[0]!.content![0]!.text).toBe("Alert");
		expect(adf.content[0]!.content![0]!.marks).toContainEqual({
			type: "strong",
		});
	});

	it("renders text content", () => {
		const card = {
			type: "card",
			children: [{ type: "card-text", text: "Description here" }],
		};
		const adf = cardToAdf(card);
		expect(adf.content[0]!.content![0]!.text).toBe("Description here");
	});

	it("renders fields as bold label + value", () => {
		const card = {
			type: "card",
			children: [
				{
					type: "card-fields",
					children: [
						{ type: "card-field", label: "Status", value: "Open" },
					],
				},
			],
		};
		const adf = cardToAdf(card);
		const para = adf.content[0]!;
		expect(para.content![0]!.text).toBe("Status: ");
		expect(para.content![0]!.marks).toContainEqual({ type: "strong" });
		expect(para.content![1]!.text).toBe("Open");
	});

	it("renders actions as links", () => {
		const card = {
			type: "card",
			children: [
				{
					type: "card-actions",
					children: [
						{
							type: "card-action",
							text: "View",
							url: "https://example.com",
						},
					],
				},
			],
		};
		const adf = cardToAdf(card);
		const textNode = adf.content[0]!.content![0]!;
		expect(textNode.text).toBe("View");
		expect(textNode.marks).toContainEqual({
			type: "link",
			attrs: { href: "https://example.com" },
		});
	});

	it("renders dividers as rules", () => {
		const card = {
			type: "card",
			children: [{ type: "card-divider" }],
		};
		const adf = cardToAdf(card);
		expect(adf.content[0]!.type).toBe("rule");
	});

	it("handles empty card", () => {
		const adf = cardToAdf({ type: "card" });
		expect(adf.content).toHaveLength(0);
	});

	it("renders tables", () => {
		const card = {
			type: "card",
			children: [
				{
					type: "card-table",
					columns: [
						{ header: "Name", accessorKey: "name" },
						{ header: "Value", accessorKey: "val" },
					],
					rows: [{ name: "CPU", val: "80%" }],
				},
			],
		};
		const adf = cardToAdf(card);
		expect(adf.content[0]!.type).toBe("table");
	});
});

describe("cardToFallbackText", () => {
	it("extracts text from card children", () => {
		const card = {
			type: "card",
			children: [
				{ type: "card-title", text: "Title" },
				{ type: "card-text", text: "Body" },
			],
		};
		expect(cardToFallbackText(card)).toBe("Title\nBody");
	});

	it("extracts field labels and values", () => {
		const card = {
			type: "card",
			children: [
				{ type: "card-field", label: "Key", value: "Val" },
			],
		};
		expect(cardToFallbackText(card)).toBe("Key: Val");
	});
});
