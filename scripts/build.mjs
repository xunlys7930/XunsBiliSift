import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import esbuild from "esbuild";

const rootDir = process.cwd();
const srcDir = path.join(rootDir, "src");
const distDir = path.join(rootDir, "dist");
const isWatch = process.argv.includes("--watch");

async function copyStaticAssets() {
  await mkdir(path.join(distDir, "popup"), { recursive: true });
  await mkdir(path.join(distDir, "icons"), { recursive: true });
  await Promise.all([
    cp(path.join(srcDir, "manifest.json"), path.join(distDir, "manifest.json")),
    cp(path.join(srcDir, "content", "content.css"), path.join(distDir, "content.css")),
    cp(path.join(srcDir, "popup", "popup.html"), path.join(distDir, "popup", "popup.html")),
    cp(path.join(srcDir, "popup", "popup.css"), path.join(distDir, "popup", "popup.css")),
    cp(path.join(srcDir, "icons"), path.join(distDir, "icons"), { recursive: true })
  ]);
}

const buildConfigs = [
  {
    entryPoints: [path.join(srcDir, "background", "index.ts")],
    outfile: path.join(distDir, "background.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["chrome114"],
    sourcemap: false,
    logLevel: "info"
  },
  {
    entryPoints: [path.join(srcDir, "main-world", "index.ts")],
    outfile: path.join(distDir, "main-world.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["chrome114"],
    sourcemap: false,
    logLevel: "info"
  },
  {
    entryPoints: [path.join(srcDir, "content", "index.ts")],
    outfile: path.join(distDir, "content.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["chrome114"],
    sourcemap: false,
    logLevel: "info"
  },
  {
    entryPoints: [path.join(srcDir, "popup", "index.ts")],
    outfile: path.join(distDir, "popup", "popup.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["chrome114"],
    sourcemap: false,
    logLevel: "info"
  }
];

async function run() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
  await copyStaticAssets();

  if (isWatch) {
    const contexts = await Promise.all(
      buildConfigs.map((config) => esbuild.context(config))
    );
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log("[build] watching for changes...");
    return;
  }

  await Promise.all(buildConfigs.map((config) => esbuild.build(config)));
  console.log("[build] dist/ generated successfully.");
}

run().catch((error) => {
  console.error("[build] failed:", error);
  process.exit(1);
});
