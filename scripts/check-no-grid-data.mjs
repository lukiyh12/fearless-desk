import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("..", import.meta.url));
const forbidden = /\.(?:zst|jsonl)$|(?:^|\/)series\.csv$|(?:^|\/)meta\/[\s\S]*\.csv$|(?:^|\/)(?:data_cache|stl-hackathon-2026-grid-starter)\//i;

function gitPaths(args) {
  return execFileSync("git", [...args, "-z"], {
    cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  }).split("\0").filter(Boolean);
}

try {
  const paths = new Set([
    ...gitPaths(["ls-files"]),
    ...gitPaths(["diff", "--cached", "--name-only", "--diff-filter=ACMRTUXB"]),
  ]);
  const blocked = [...paths].filter((path) => forbidden.test(path)).sort();
  if (blocked.length) {
    console.error("GRID data license check failed. Remove these tracked/staged paths:");
    for (const path of blocked) console.error(`  ${JSON.stringify(path)}`);
    process.exitCode = 1;
  } else {
    console.log("GRID data license check passed (no forbidden tracked/staged paths).");
  }
} catch (error) {
  console.error(`GRID data license check could not inspect Git: ${error.message}`);
  process.exitCode = 1;
}
