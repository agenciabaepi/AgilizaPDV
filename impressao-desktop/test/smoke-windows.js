// Roda só no Windows (no build): compila o C# e conversa com o PowerShell de verdade,
// mandando para uma impressora que não existe. Nada é impresso.
import assert from "node:assert/strict";
import { printRaw, stopPrinter, warmUpPrinter } from "../src/windows-printer.js";

await warmUpPrinter();
for (let i = 0; i < 3; i++) {
  const inicio = performance.now();
  await assert.rejects(printRaw("Impressora que não existe", Buffer.from("x")), /Impressora não encontrada no Windows/);
  console.log(`cupom ${i + 1}: ${Math.round(performance.now() - inicio)} ms com o processo aberto`);
}
stopPrinter();
