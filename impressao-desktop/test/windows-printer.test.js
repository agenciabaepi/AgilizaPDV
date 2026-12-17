import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { test } from "node:test";
import { createRawPrinter } from "../src/windows-printer.js";

// Imita o protocolo do script PowerShell: grava os bytes recebidos em stderr e responde conforme o nome.
const FAKE = `
const fs = require("node:fs");
process.stdout.write("READY\\r\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const [id, ...fields] = line.split("\\t");
  const [printer, doc, file] = fields.map((f) => Buffer.from(f, "base64").toString("utf8"));
  if (printer === "cai") process.exit(1);
  if (printer === "trava") return;
  if (printer === "sumiu") return process.stdout.write("ERR\\t" + id + "\\tException calling Send: PRINTER_NOT_FOUND\\r\\n");
  fs.appendFileSync(process.env.SAIDA, JSON.stringify({ printer, doc, hex: fs.readFileSync(file).toString("hex"), pid: process.pid }) + "\\n");
  process.stdout.write("OK\\t" + id + "\\r\\n");
});
`;

function fake(t, options) {
  const saida = `${process.cwd()}/.saida-${process.pid}-${Math.random().toString(36).slice(2)}`;
  const printer = createRawPrinter({
    start: () => spawn(process.execPath, ["-e", FAKE], { env: { ...process.env, SAIDA: saida } }),
    ...options,
  });
  t.after(() => {
    printer.stop();
    fs.rmSync(saida, { force: true });
  });
  const lidos = () => fs.readFileSync(saida, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { printer, lidos };
}

test("reaproveita o processo e entrega os mesmos bytes, em ordem", async (t) => {
  const { printer, lidos } = fake(t);
  const bytes = Buffer.from([0x1b, 0x40, 0x00, 0xff, 0x0a, 0x09]);
  await Promise.all([printer.print("Térmica Caixa 1", bytes, "Cupom nº 1"), printer.print("Térmica Caixa 1", bytes, "Cupom 2")]);
  const [a, b] = lidos();
  assert.equal(a.printer, "Térmica Caixa 1");
  assert.equal(a.doc, "Cupom nº 1");
  assert.equal(a.hex, bytes.toString("hex"));
  assert.equal(b.doc, "Cupom 2");
  assert.equal(a.pid, b.pid);
});

test("mantém as mensagens de erro e segue imprimindo", async (t) => {
  const { printer, lidos } = fake(t);
  await assert.rejects(printer.print("sumiu", Buffer.from("x")), /Impressora não encontrada no Windows/);
  await printer.print("ok", Buffer.from("x"));
  assert.equal(lidos().length, 1);
});

test("abre outro processo depois de queda ou travamento, sem reenviar o cupom", async (t) => {
  const { printer, lidos } = fake(t, { timeoutMs: 2000 });
  await assert.rejects(printer.print("cai", Buffer.from("x")), /Falha ao imprimir/);
  await assert.rejects(printer.print("trava", Buffer.from("x")), /demorou demais/);
  await printer.print("ok", Buffer.from("x"));
  assert.equal(lidos().length, 1);
});
