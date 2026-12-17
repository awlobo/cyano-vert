import { zipSync } from "fflate";
import { isJpeg, isPng } from "./dpi";
import type { Job, Result } from "./worker";

interface Item {
  id: number;
  file: File;
  outName: string;
  png?: Uint8Array<ArrayBuffer>;
  status: HTMLElement;
  button: HTMLButtonElement;
}

const drop = document.querySelector<HTMLLabelElement>("#drop")!;
const picker = document.querySelector<HTMLInputElement>("#picker")!;
const list = document.querySelector<HTMLUListElement>("#list")!;
const zipButton = document.querySelector<HTMLButtonElement>("#zip")!;

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
const items: Item[] = [];
const queue: Item[] = [];
let busy: Item | null = null;
let nextId = 1;

// ---- input ----
picker.addEventListener("change", () => {
  if (picker.files) addFiles(picker.files);
  picker.value = "";
});
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  if (e.dataTransfer?.files) addFiles(e.dataTransfer.files);
});

function addFiles(files: FileList) {
  for (const file of files) {
    const item = addRow(file);
    items.push(item);
    queue.push(item);
  }
  pump();
}

// ---- processing, one file at a time to keep memory in check ----
async function pump() {
  if (busy) return;
  const item = queue.shift();
  if (!item) return;
  busy = item;
  setStatus(item, "processing", "Processing…");
  const bytes = await item.file.arrayBuffer();
  const head = new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength));
  const type = isJpeg(head) ? "image/jpeg" : isPng(head) ? "image/png" : null;
  if (!type) {
    setStatus(item, "error", "Not a JPEG or PNG file");
    busy = null;
    pump();
    return;
  }
  const job: Job = { id: item.id, bytes, type };
  worker.postMessage(job, [bytes]);
}

worker.onmessage = (e: MessageEvent<Result>) => {
  const r = e.data;
  const item = items.find((i) => i.id === r.id);
  if (item) {
    if (r.ok) {
      item.png = new Uint8Array(r.png);
      setStatus(item, "done", "Done");
      item.button.disabled = false;
    } else {
      setStatus(item, "error", `Error: ${r.error}`);
    }
  }
  busy = null;
  updateZipButton();
  pump();
};

worker.onerror = (e) => {
  if (busy) setStatus(busy, "error", `Error: ${e.message || "the converter crashed"}`);
  busy = null;
  pump();
};

// ---- list ----
function addRow(file: File): Item {
  const li = document.createElement("li");
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = file.name;
  const status = document.createElement("span");
  status.className = "status";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Download";
  button.disabled = true;
  li.append(name, status, button);
  list.append(li);

  const item: Item = { id: nextId++, file, outName: outputName(file.name), status, button };
  setStatus(item, "waiting", "Waiting");
  button.addEventListener("click", () => {
    if (item.png) save(new Blob([item.png], { type: "image/png" }), item.outName);
  });
  return item;
}

function setStatus(item: Item, state: string, text: string) {
  item.status.dataset.state = state;
  item.status.textContent = text;
}

export function outputName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}-negative.png`;
}

// ---- downloads ----
function updateZipButton() {
  zipButton.disabled = !items.some((i) => i.png);
}

zipButton.addEventListener("click", () => {
  const files: Record<string, Uint8Array> = {};
  for (const item of items) {
    if (!item.png) continue;
    let name = item.outName;
    for (let n = 2; name in files; n++) name = item.outName.replace(/\.png$/, ` (${n}).png`);
    files[name] = item.png;
  }
  // PNGs are already compressed, so store them without recompressing.
  const zip = zipSync(files, { level: 0 });
  save(new Blob([zip], { type: "application/zip" }), "negatives.zip");
});

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
