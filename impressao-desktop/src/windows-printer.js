import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

// Sends bytes straight to the Windows spooler with the RAW datatype, bypassing
// the driver's rendering, so ESC/POS commands reach the printer untouched.
// Messages stay ASCII because PowerShell's stderr/stdout encoding is unreliable.
//
// One PowerShell process stays open: starting it and compiling the C# class took
// most of a second per receipt. It reads one request per line from stdin:
//   id <TAB> base64(printer) <TAB> base64(document name) <TAB> base64(file path)
// and answers "OK<TAB>id" or "ERR<TAB>id<TAB>message".
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class AgilizaRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }

  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In] DOCINFO info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] data, int count, out int written);

  public static void Send(string printer, string document, byte[] data) {
    IntPtr handle;
    if (!OpenPrinter(printer, out handle, IntPtr.Zero))
      throw new Win32Exception(Marshal.GetLastWin32Error(), "PRINTER_NOT_FOUND");
    try {
      if (StartDocPrinter(handle, 1, new DOCINFO { pDocName = document, pDataType = "RAW" }) == 0)
        throw new Win32Exception(Marshal.GetLastWin32Error(), "START_DOC_FAILED");
      try {
        StartPagePrinter(handle);
        int written;
        if (!WritePrinter(handle, data, data.Length, out written) || written != data.Length)
          throw new Win32Exception(Marshal.GetLastWin32Error(), "WRITE_FAILED");
        EndPagePrinter(handle);
      } finally {
        EndDocPrinter(handle);
      }
    } finally {
      ClosePrinter(handle);
    }
  }
}
'@

function Read-Field([string]$value) {
  [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($value))
}

[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $parts = $line.Split([char]9)
  try {
    [AgilizaRawPrinter]::Send((Read-Field $parts[1]), (Read-Field $parts[2]), [System.IO.File]::ReadAllBytes((Read-Field $parts[3])))
    [Console]::Out.WriteLine("OK" + [char]9 + $parts[0])
  } catch {
    $message = $_.Exception.Message -replace '\s+', ' '
    [Console]::Out.WriteLine("ERR" + [char]9 + $parts[0] + [char]9 + $message)
  }
  [Console]::Out.Flush()
}
`;

const ENCODED_SCRIPT = Buffer.from(SCRIPT, "utf16le").toString("base64");
const TIMEOUT_MS = 30_000;

const MESSAGES = {
  PRINTER_NOT_FOUND: "Impressora não encontrada no Windows. Confira se está instalada e ligada.",
  START_DOC_FAILED: "O Windows recusou a impressão. Confira a fila da impressora.",
  WRITE_FAILED: "Falha ao enviar dados para a impressora.",
};

function failure(output) {
  const known = Object.keys(MESSAGES).find((k) => output.includes(k));
  return new Error(known ? MESSAGES[known] : `Falha ao imprimir: ${output.trim().split("\n")[0] || "erro desconhecido"}`);
}

function spawnPowerShell() {
  return spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", ENCODED_SCRIPT],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
}

/**
 * Keeps the printing process alive and feeds it one job at a time. It is started
 * again on the next job if it dies or a job times out. A failed job is never
 * resent here: the paper may already have come out.
 */
export function createRawPrinter({ start = spawnPowerShell, timeoutMs = TIMEOUT_MS } = {}) {
  let worker = null;
  let queue = Promise.resolve();

  function launch() {
    const child = start();
    const current = { child, stderr: "", buffer: "", pending: null, ready: null };
    let markReady;
    current.ready = new Promise((resolve, reject) => (markReady = { resolve, reject }));
    current.ready.catch(() => {});

    const die = (reason) => {
      if (worker === current) worker = null;
      const error = failure(reason || current.stderr || "O processo de impressão foi encerrado.");
      markReady.reject(error);
      current.pending?.reject(error);
      current.pending = null;
      child.kill();
    };
    current.die = die;

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      current.buffer += chunk;
      let end;
      while ((end = current.buffer.indexOf("\n")) >= 0) {
        const line = current.buffer.slice(0, end).replace(/\r$/, "");
        current.buffer = current.buffer.slice(end + 1);
        const [status, id, message] = line.split("\t");
        if (status === "READY") markReady.resolve();
        else if (current.pending?.id === id) {
          if (status === "OK") current.pending.resolve();
          else current.pending.reject(failure(message ?? ""));
          current.pending = null;
        }
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => (current.stderr = `${current.stderr}${chunk}`.slice(-2000)));
    child.stdin.on("error", () => die());
    child.on("error", (error) => die(error.message));
    child.on("exit", () => die());
    return current;
  }

  async function send(printerName, file, documentName) {
    const current = (worker ??= launch());
    const timer = setTimeout(() => current.die("A impressora demorou demais para responder."), timeoutMs);
    try {
      await current.ready;
      const id = randomUUID();
      const field = (value) => Buffer.from(String(value), "utf8").toString("base64");
      await new Promise((resolve, reject) => {
        current.pending = { id, resolve, reject };
        current.child.stdin.write(`${[id, field(printerName), field(documentName), field(file)].join("\t")}\n`);
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    /** Starts the process ahead of the first receipt. */
    warmUp() {
      worker ??= launch();
      return worker.ready;
    },
    async print(printerName, data, documentName = "Agiliza") {
      const run = queue.then(async () => {
        const file = path.join(os.tmpdir(), `agiliza-${randomUUID()}.bin`);
        await fs.writeFile(file, data);
        try {
          await send(printerName, file, documentName);
        } finally {
          await fs.rm(file, { force: true });
        }
      });
      queue = run.catch(() => {});
      return run;
    },
    /** Closing stdin ends the script's read loop. */
    stop() {
      worker?.child.stdin.end();
      worker = null;
    },
  };
}

const rawPrinter = createRawPrinter();

export const printRaw = (printerName, data, documentName) => rawPrinter.print(printerName, data, documentName);
export const warmUpPrinter = () => rawPrinter.warmUp().catch(() => {});
export const stopPrinter = () => rawPrinter.stop();
