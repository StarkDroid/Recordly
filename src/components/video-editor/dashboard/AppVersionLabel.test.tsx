import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import packageInfo from "../../../../package.json";
import { AppVersionLabel } from "./AppVersionLabel";

describe("AppVersionLabel", () => {
	it("renders the packaged version centered with caller spacing", () => {
		const html = renderToStaticMarkup(<AppVersionLabel className="shrink-0 pt-3" />);
		expect(html).toContain(`v${packageInfo.version}`);
		expect(html).toContain("text-center");
		expect(html).toContain("shrink-0 pt-3");
	});
});
