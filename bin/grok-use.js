#!/usr/bin/env node
// Switch the Grok Build login stored in ~/.grok/auth.json.
// Each account is a directory under ~/.grok/accounts/<name>/auth.json.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reserved = new Set([
  "add",
  "help",
  "link",
  "list",
  "login",
  "remove",
  "save",
  "shift",
  "status",
  "use",
]);
const namePattern = /^[a-z][a-z0-9-]{0,31}$/;

function grokDir() {
  return path.join(os.homedir(), ".grok");
}

function accountsDir() {
  return path.join(grokDir(), "accounts");
}

function liveAuth() {
  return path.join(grokDir(), "auth.json");
}

function activeFile() {
  return path.join(accountsDir(), "active.txt");
}

function slotDir(name) {
  return path.join(accountsDir(), name);
}

function slotAuth(name) {
  return path.join(slotDir(name), "auth.json");
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function assertName(name) {
  if (!name) {
    throw new Error("Name the account. Example: grok-use add work");
  }
  if (reserved.has(name) || !namePattern.test(name)) {
    throw new Error(
      "Account names are lowercase letters, digits, and hyphens, and cannot be a command name.",
    );
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

async function emailOf(file) {
  if (!existsSync(file)) return "";
  const parsed = await readJson(file);
  if (!parsed || typeof parsed !== "object") return "";
  for (const value of Object.values(parsed)) {
    if (value && typeof value.email === "string" && value.email) return value.email;
  }
  return "";
}

async function listNames() {
  if (!existsSync(accountsDir())) return [];
  const entries = await readdir(accountsDir(), { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && namePattern.test(entry.name) && !reserved.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

async function activeName() {
  if (!existsSync(activeFile())) return "";
  return (await readFile(activeFile(), "utf8")).trim();
}

async function emailsInUse(exceptName) {
  const found = new Map();
  for (const name of await listNames()) {
    if (name === exceptName) continue;
    const email = await emailOf(slotAuth(name));
    if (email) found.set(email, name);
  }
  return found;
}

async function saveSlot(name, source) {
  await mkdir(slotDir(name), { recursive: true });
  await copyFile(source, slotAuth(name));
  const pending = path.join(slotDir(name), "pending.txt");
  if (existsSync(pending)) await rm(pending, { force: true });
}

async function writeActive(name) {
  await mkdir(accountsDir(), { recursive: true });
  await writeFile(activeFile(), name, "utf8");
}

async function showStatus() {
  const active = await activeName();
  const names = await listNames();
  if (names.length === 0) {
    console.log("No accounts yet. Add one with: grok-use add <name>");
  }
  for (const name of names) {
    const email = await emailOf(slotAuth(name));
    const mark = name === active ? "active" : email ? "saved" : "not signed in";
    console.log(email ? `${name.padEnd(16)} ${mark.padEnd(14)} ${email}` : `${name.padEnd(16)} ${mark}`);
  }
  const live = await emailOf(liveAuth());
  if (live) console.log(`live file        ${live}`);
}

async function useAccount(name) {
  assertName(name);
  if (!existsSync(slotAuth(name))) {
    throw new Error(`No saved login for ${name}. Run: grok-use add ${name}`);
  }
  const current = await activeName();
  if (current && current !== name && existsSync(liveAuth()) && existsSync(slotDir(current))) {
    await saveSlot(current, liveAuth());
  }
  await copyFile(slotAuth(name), liveAuth());
  await writeActive(name);
  const email = await emailOf(liveAuth());
  console.log(email ? `Now using ${name} (${email})` : `Now using ${name}`);
  console.log("An open Grok session picks this up on the next request.");
}

async function shiftNext() {
  const names = [];
  for (const name of await listNames()) {
    if (existsSync(slotAuth(name))) names.push(name);
  }
  if (names.length === 0) throw new Error("No saved logins yet. Run: grok-use add <name>");
  const current = await activeName();
  const index = names.indexOf(current);
  await useAccount(names[(index + 1) % names.length]);
}

function runGrokLogin(home) {
  const command = process.platform === "win32" ? "grok.exe" : "grok";
  return new Promise((resolve, reject) => {
    const child = spawn(command, ["login", "--device-auth"], {
      stdio: "inherit",
      env: { ...process.env, GROK_HOME: home },
      windowsHide: false,
    });
    child.on("error", (error) => {
      reject(new Error(`Could not start grok (${error.message}). Install Grok and leave it on PATH.`));
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`grok login exited with code ${code}`));
    });
  });
}

async function loginAccount(name) {
  assertName(name);
  const tmp = await mkdirTemp(name);
  console.log(`Sign in as the ${name} account in the browser.`);
  console.log(`The live login stays as it is until you run: grok-use ${name}`);
  try {
    await runGrokLogin(tmp);
    const got = path.join(tmp, "auth.json");
    if (!existsSync(got)) {
      throw new Error(`Login finished without a saved credential. Run: grok-use login ${name}`);
    }
    const email = await emailOf(got);
    const taken = await emailsInUse(name);
    const owner = email && taken.get(email);
    if (owner) {
      throw new Error(
        `Browser signed in as ${email}, which is already the ${owner} account. Not saved. Switch the browser account and run: grok-use login ${name}`,
      );
    }
    await saveSlot(name, got);
    console.log(email ? `Saved ${name} (${email})` : `Saved ${name}`);
    console.log(`Switch to it with: grok-use ${name}`);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function mkdirTemp(name) {
  const dir = path.join(os.tmpdir(), `grok-use-${name}-${process.pid}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  return dir;
}

async function addAccount(name) {
  assertName(name);
  if (existsSync(slotAuth(name))) {
    throw new Error(`${name} is already saved. Refresh it with: grok-use login ${name}`);
  }
  await mkdir(slotDir(name), { recursive: true });
  await loginAccount(name);
}

async function saveLive(name) {
  assertName(name);
  if (!existsSync(liveAuth())) throw new Error(`No live login at ${liveAuth()}`);
  const email = await emailOf(liveAuth());
  const taken = await emailsInUse(name);
  const owner = email && taken.get(email);
  if (owner) {
    throw new Error(`${email} is already saved as ${owner}.`);
  }
  await saveSlot(name, liveAuth());
  if (!(await activeName())) await writeActive(name);
  console.log(email ? `Saved ${name} (${email})` : `Saved ${name}`);
}

async function removeAccount(name) {
  assertName(name);
  if (!existsSync(slotDir(name))) throw new Error(`No account named ${name}.`);
  if ((await activeName()) === name) {
    throw new Error(`${name} is the active login. Switch away before removing it.`);
  }
  await rm(slotDir(name), { recursive: true, force: true });
  console.log(`Removed ${name}`);
}

async function linkCommand() {
  const script = path.join(pluginRoot, "bin", "grok-use.js");
  const binDir = path.join(grokDir(), "bin");
  await mkdir(binDir, { recursive: true });
  if (process.platform === "win32") {
    const dest = path.join(binDir, "grok-use.cmd");
    const body = `@echo off\r\nnode "${script}" %*\r\n`;
    await writeFile(dest, body, "utf8");
    return;
  }
  const dest = path.join(binDir, "grok-use");
  await writeFile(dest, `#!/usr/bin/env sh\nexec node "${script}" "$@"\n`, "utf8");
  const { chmod } = await import("node:fs/promises");
  await chmod(dest, 0o755);
}

function help() {
  console.log(`grok-use — switch the Grok Build login

  grok-use                     list accounts
  grok-use add <name>          add an account and sign it in
  grok-use <name>              switch to a saved account
  grok-use shift               switch to the next saved account
  grok-use login <name>        sign an account in again
  grok-use save <name>         store the current live login
  grok-use remove <name>       delete a saved account that is not active
  grok-use link                put grok-use on PATH via ~/.grok/bin

Names are lowercase letters, digits, and hyphens.
Logins are stored only in ~/.grok/accounts on this machine.`);
}

async function main() {
  const [command = "status", name] = process.argv.slice(2);
  if (command === "help" || command === "--help" || command === "-h") {
    help();
    return;
  }
  if (command === "status" || command === "list") {
    if (name) throw new Error("status takes no account name.");
    await showStatus();
    return;
  }
  if (command === "link") {
    await linkCommand();
    return;
  }
  if (command === "add") {
    await addAccount(name);
    return;
  }
  if (command === "login") {
    await loginAccount(name);
    return;
  }
  if (command === "save") {
    await saveLive(name);
    return;
  }
  if (command === "remove") {
    await removeAccount(name);
    return;
  }
  if (command === "shift" || command === "use") {
    if (!name) await shiftNext();
    else await useAccount(name);
    return;
  }
  if (!name && namePattern.test(command) && !reserved.has(command)) {
    await useAccount(command);
    return;
  }
  throw new Error("Unknown command. Run: grok-use help");
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
