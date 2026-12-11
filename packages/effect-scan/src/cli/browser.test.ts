// @vitest-environment node
import { expect, it } from "vitest";
import { parseSteps } from "./browser";

it("accepts every step kind", () => {
	const steps = [
		{ goto: "/settings" },
		{ click: "text=Save" },
		{ fill: "#q", value: "react" },
		{ press: "Enter", selector: "#q" },
		{ press: "Escape" },
		{ wait: 500 },
		{ wait: ".done" },
	];
	expect(parseSteps(JSON.stringify(steps))).toEqual(steps);
});

it("rejects anything else with the step number", () => {
	expect(() => parseSteps("{}")).toThrow("JSON array");
	expect(() => parseSteps('[{"click":"a"},{"tap":"b"}]')).toThrow("Step 2");
	expect(() => parseSteps('[{"fill":"#q"}]')).toThrow("Step 1");
});
