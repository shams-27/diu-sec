import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const layout = readFileSync(path.join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");

describe("admin sign-out", () => {
  it("redirects to the public site after Auth.js sign-out", () => {
    expect(layout).toMatch(/signOut\(\{\s*redirectTo:\s*"\/"\s*\}\)/);
  });

  it("renders the same sign-out button classes as the SPA", () => {
    expect(layout).toMatch(/Sign out/);
    expect(layout).toContain(
      "border-2 border-foreground bg-card px-4 py-2 font-mono text-sm font-semibold uppercase tracking-wide text-foreground hover:bg-muted disabled:opacity-60",
    );
  });
});
