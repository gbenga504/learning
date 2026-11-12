// Append-only vs in-place updates.
// Run: node append-vs-update.js   (tune with N, RECORD_SIZE, DIR env vars)

const fs = require("node:fs");
const path = require("node:path");

const N = Number(process.env.N ?? 20_000);
const RECORD_SIZE = Number(process.env.RECORD_SIZE ?? 256);
const PAGE_SIZE = 4096;
const DIR = process.env.DIR ?? path.join(__dirname, ".bench-data");

const record = Buffer.alloc(RECORD_SIZE, "x");
const page = Buffer.alloc(PAGE_SIZE);

// Same random slots for every in-place run so the comparison is fair.
const slots = Array.from({ length: N }, () => Math.floor(Math.random() * N));

function time(fn) {
  const start = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - start) / 1e6;
}

function openFresh(name, preallocateBytes = 0) {
  const file = path.join(DIR, name);
  const fd = fs.openSync(file, "w+");
  if (preallocateBytes) fs.ftruncateSync(fd, preallocateBytes);
  return fd;
}

// Log-structured: every write goes to the end of the file. Sequential I/O.
function appendOnly(syncEvery) {
  const fd = openFresh("append.log");
  const ms = time(() => {
    for (let i = 0; i < N; i++) {
      fs.writeSync(fd, record);
      if (syncEvery && (i + 1) % syncEvery === 0) fs.fsyncSync(fd);
    }
    if (syncEvery) fs.fsyncSync(fd);
  });
  fs.closeSync(fd);
  return ms;
}

// Update-in-place: overwrite the record where it lives. Random I/O.
function randomInPlace(syncEvery) {
  const fd = openFresh("inplace.db", N * RECORD_SIZE);
  const ms = time(() => {
    for (let i = 0; i < N; i++) {
      fs.writeSync(fd, record, 0, RECORD_SIZE, slots[i] * RECORD_SIZE);
      if (syncEvery && (i + 1) % syncEvery === 0) fs.fsyncSync(fd);
    }
    if (syncEvery) fs.fsyncSync(fd);
  });
  fs.closeSync(fd);
  return ms;
}

// B-tree style: storage engines touch whole pages, so a small update means
// read 4KB, change a few bytes, write 4KB back.
function pageReadModifyWrite(syncEvery) {
  const pages = Math.ceil((N * RECORD_SIZE) / PAGE_SIZE);
  const fd = openFresh("btree-pages.db", pages * PAGE_SIZE);
  const ms = time(() => {
    for (let i = 0; i < N; i++) {
      const offset = (slots[i] % pages) * PAGE_SIZE;
      fs.readSync(fd, page, 0, PAGE_SIZE, offset);
      record.copy(page, 0);
      fs.writeSync(fd, page, 0, PAGE_SIZE, offset);
      if (syncEvery && (i + 1) % syncEvery === 0) fs.fsyncSync(fd);
    }
    if (syncEvery) fs.fsyncSync(fd);
  });
  fs.closeSync(fd);
  return ms;
}

// Bitcask-style read path: the log is write-only, an in-memory index maps
// key -> offset, so a read is one hash lookup plus one pread.
function readBack() {
  const file = path.join(DIR, "kv.log");
  const fd = fs.openSync(file, "w+");
  const index = new Map();
  for (let i = 0; i < N; i++) {
    const offset = i * RECORD_SIZE;
    fs.writeSync(fd, record, 0, RECORD_SIZE, offset);
    index.set(`key-${i}`, offset);
  }
  const buf = Buffer.alloc(RECORD_SIZE);
  const ms = time(() => {
    for (let i = 0; i < N; i++) {
      const offset = index.get(`key-${Math.floor(Math.random() * N)}`);
      fs.readSync(fd, buf, 0, RECORD_SIZE, offset);
    }
  });
  fs.closeSync(fd);
  return ms;
}

function row(label, ms) {
  const opsPerSec = Math.round(N / (ms / 1000));
  return {
    strategy: label,
    "total ms": Math.round(ms),
    "ops/sec": opsPerSec.toLocaleString("en-US"),
    "µs/op": ((ms * 1000) / N).toFixed(1),
  };
}

fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });

console.log(
  `${N.toLocaleString("en-US")} writes of ${RECORD_SIZE} bytes, dir: ${DIR}\n`,
);

const durability = [
  ["fsync every write", 1],
  ["fsync every 100 writes", 100],
  ["no fsync (page cache only)", 0],
];

for (const [name, syncEvery] of durability) {
  console.log(`== ${name} ==`);
  console.table([
    row("append-only log", appendOnly(syncEvery)),
    row("random in-place (256B)", randomInPlace(syncEvery)),
    row("random page RMW (4KB, B-tree style)", pageReadModifyWrite(syncEvery)),
  ]);
}

console.log("== reads from an append-only log with in-memory index ==");
console.table([row("indexed random read", readBack())]);

fs.rmSync(DIR, { recursive: true, force: true });
