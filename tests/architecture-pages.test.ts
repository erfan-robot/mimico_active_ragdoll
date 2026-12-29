import assert from "node:assert/strict";
import { publishArchitectureReports } from "../tools/architecture-pages.ts";

Deno.test("public reporting copies only graph and advisory quality allowlists, checks matching revisions and links all pages", async () => {
  const root = await Deno.makeTempDir({
    dir: "tests",
    prefix: "public-report-",
  });
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const json = JSON.stringify({ schemaVersion: 1, revision: sha });
  const html = "<!doctype html><html><body><main>Report</main></body></html>";
  try {
    for (const dir of ["architecture", "quality", "web/roadmap"]) {
      await Deno.mkdir(root + "/" + dir, { recursive: true });
    }
    const graphNames = [
      "architecture.html",
      "architecture.json",
      "architecture.svg",
      "files.puml",
      "modules.puml",
    ];
    const qualityNames = ["quality.html", "quality.json"];
    for (
      const [dir, files] of [["architecture", graphNames], [
        "quality",
        qualityNames,
      ]] as const
    ) {
      for (const name of files) {
        await Deno.writeTextFile(
          root + "/" + dir + "/" + name,
          name.endsWith(".json")
            ? json
            : name.endsWith(".html")
            ? html
            : "diagram",
        );
      }
      await Deno.writeTextFile(
        root + "/" + dir + "/context-source.json",
        "private context",
      );
    }
    await Deno.writeTextFile(root + "/web/roadmap/index.html", html);
    await Deno.writeTextFile(
      root + "/quality/quality.json",
      json.replace(sha, "f".repeat(40)),
    );
    await assert.rejects(
      () => publishArchitectureReports(root),
      /same Git revision/,
    );
    await assert.rejects(
      () => Deno.stat(root + "/web/architecture"),
      Deno.errors.NotFound,
    );
    await Deno.writeTextFile(root + "/quality/quality.json", json);
    await publishArchitectureReports(root);
    await publishArchitectureReports(root);
    for (
      const [dir, files] of [["architecture", graphNames], [
        "quality",
        qualityNames,
      ]] as const
    ) {
      const actual = [];
      for await (const entry of Deno.readDir(root + "/web/" + dir)) {
        actual.push(entry.name);
      }
      assert.deepEqual(actual.sort(), [...files].sort());
      assert.equal(
        await Deno.readTextFile(root + "/web/" + dir + "/" + dir + ".json"),
        json,
      );
    }
    for (
      const page of [
        "roadmap/index.html",
        "architecture/architecture.html",
        "quality/quality.html",
      ]
    ) {
      const content = await Deno.readTextFile(root + "/web/" + page);
      assert.equal(content.match(/data-architecture-link/g)?.length, 1);
      for (
        const link of [
          "../roadmap/",
          "../architecture/architecture.html",
          "../quality/quality.html",
          "../",
          "../duet.html",
        ]
      ) {
        assert.ok(content.includes('href="' + link + '"'));
      }
      assert.ok(content.includes("<main>Report</main>"));
    }
  } finally {
    await Deno.remove(root, { recursive: true });
  }
});
