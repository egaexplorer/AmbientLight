import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") throw new Error("The portable desktop build needs Windows.");

const require = createRequire(import.meta.url);
const desktop = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const { name, productName, version, type, main, devDependencies } = require("../package.json");
const electron = join(dirname(require.resolve("electron/package.json")), "dist");
const screenshotDesktop = dirname(require.resolve("screenshot-desktop/package.json"));
const helper = fileURLToPath(new URL("../../../packages/node/native/gdi-capture.cs", import.meta.url));
const installedVersion = readFileSync(join(electron, "version"), "utf8").trim();
if (installedVersion !== devDependencies.electron) {
  throw new Error(`Expected Electron ${devDependencies.electron}, found runtime ${installedVersion}.`);
}
const windows = process.env.SystemRoot ?? "C:\\Windows";
const csc = ["Framework64", "Framework"]
  .map((framework) => join(windows, "Microsoft.NET", framework, "v4.0.30319", "csc.exe"))
  .find((candidate) => existsSync(candidate));
if (!csc) throw new Error("The .NET Framework 4 C# compiler is required to embed the Windows app icon.");

const output = join(desktop, "dist");
mkdirSync(output, { recursive: true });
if (realpathSync(output) !== output) throw new Error(`Expected a local build directory at ${output}.`);

// Separate builds so a new package can be produced while the previous app is running.
const build = mkdtempSync(join(output, "windows-"));
const portable = join(build, productName);
const resources = join(portable, "resources");
const app = join(resources, "app");
const exe = join(portable, `${productName}.exe`);
const zip = join(build, "Im-bien-light-Windows.zip");

try {
  cpSync(electron, portable, { recursive: true });
  renameSync(join(portable, "electron.exe"), exe);
  renameSync(join(portable, "electron_wer.dll"), join(portable, `${productName}_wer.dll`));
  rmSync(join(resources, "default_app.asar"), { force: true });

  const embedIcon = join(build, "embed-icon.exe");
  execFileSync(csc, ["/nologo", `/out:${embedIcon}`, join(desktop, "scripts", "embed-icon.cs")], {
    stdio: "inherit", windowsHide: true,
  });
  execFileSync(embedIcon, [exe, join(desktop, "assets", "app.ico")], { stdio: "inherit", windowsHide: true });
  rmSync(embedIcon);

  cpSync(join(desktop, "out"), join(app, "out"), { recursive: true });
  writeFileSync(join(app, "package.json"), `${JSON.stringify({ name, productName, version, type, main }, null, 2)}\n`);
  cpSync(screenshotDesktop, join(app, "node_modules", "screenshot-desktop"), { recursive: true });
  copyFileSync(helper, join(resources, "gdi-capture.cs"));

  const tar = join(windows, "System32", "tar.exe");
  execFileSync(tar, ["-a", "-cf", zip, "-C", build, productName], { stdio: "inherit", windowsHide: true });
} catch (error) {
  if (dirname(realpathSync(build)) === output) rmSync(build, { recursive: true, force: true });
  throw error;
}

console.log(`\nExecutable: ${exe}\nZIP: ${zip}`);
