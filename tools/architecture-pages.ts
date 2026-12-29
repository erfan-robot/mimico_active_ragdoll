// Publish only generated graph/quality metadata and diagrams, never context source.
const architectureNames = [
  "architecture.html",
  "architecture.json",
  "architecture.svg",
  "modules.puml",
  "files.puml",
] as const;
const qualityNames = ["quality.html", "quality.json"] as const;

async function regularText(path: string): Promise<string> {
  const stat = await Deno.lstat(path);
  if (!stat.isFile || stat.isSymlink) {
    throw Error("Invalid generated report artifact: " + path);
  }
  return Deno.readTextFile(path);
}
function revision(json: string): string {
  const parsed = JSON.parse(json);
  if (
    parsed.schemaVersion !== 1 || typeof parsed.revision !== "string" ||
    !/^[a-f0-9]{40}$/.test(parsed.revision)
  ) {
    throw Error("Invalid generated report revision");
  }
  return parsed.revision;
}
function withNavigation(html: string): string {
  const links =
    '<nav data-architecture-link style="padding:14px 20px"><a href="../roadmap/">Roadmap</a> · <a href="../architecture/architecture.html">Architecture</a> · <a href="../quality/quality.html">Codequalität</a> · <a href="../">Solo Lab</a> · <a href="../duet.html">Fight Lab</a></nav>';
  // Replace the previous generated nav if exporting to the same staging tree.
  const next = html.includes("data-architecture-link")
    ? html.replace(/<nav data-architecture-link[^>]*>.*?<\/nav>/s, links)
    : html.replace(/<body(?:\s[^>]*)?>/, (m) => m + links);
  if (!next.includes(links)) throw Error("Could not link generated reports");
  return next;
}
export async function publishArchitectureReports(root = "dist"): Promise<void> {
  // Check all required files and the common revision before touching the site.
  const architecture = await Promise.all(
    architectureNames.map(async (name) =>
      [name, await regularText(root + "/architecture/" + name)] as const
    ),
  );
  const quality = await Promise.all(
    qualityNames.map(async (name) =>
      [name, await regularText(root + "/quality/" + name)] as const
    ),
  );
  if (revision(architecture[1][1]) !== revision(quality[1][1])) {
    throw Error("Architecture and quality must describe the same Git revision");
  }
  const roadmapPath = root + "/web/roadmap/index.html";
  const roadmap = withNavigation(await regularText(roadmapPath));
  for (
    const [dir, files] of [["architecture", architecture], [
      "quality",
      quality,
    ]] as const
  ) {
    const target = root + "/web/" + dir;
    await Deno.mkdir(target, { recursive: true });
    for (const [name, content] of files) {
      await Deno.writeTextFile(
        target + "/" + name,
        name.endsWith(".html") ? withNavigation(content) : content,
      );
    }
  }
  await Deno.writeTextFile(roadmapPath, roadmap);
}
if (import.meta.main) await publishArchitectureReports();
