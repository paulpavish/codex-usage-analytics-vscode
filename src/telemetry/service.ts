import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import * as vscode from "vscode";

import { buildTelemetryScanResult, parseSessionSnapshot } from "./parser";
import { DashboardViewModel, SessionUsageSnapshot, TelemetryScanResult } from "./types";

export const TELEMETRY_ROOT = path.join(os.homedir(), ".codex", "sessions");

interface SessionFileInfo {
  filePath: string;
  updatedAt: number;
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function walkSessionFiles(root: string): Promise<SessionFileInfo[]> {
  const entries = await fs.readdir(root, { withFileTypes: true });
  const results: SessionFileInfo[] = [];

  for (const entry of entries) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...await walkSessionFiles(entryPath));
      continue;
    }

    if (!entry.isFile() || path.extname(entry.name) !== ".jsonl") {
      continue;
    }

    const stats = await fs.stat(entryPath);
    results.push({
      filePath: entryPath,
      updatedAt: stats.mtimeMs
    });
  }

  return results;
}

async function readSessionSnapshots(fileInfos: SessionFileInfo[]): Promise<SessionUsageSnapshot[]> {
  const snapshots = await Promise.all(
    fileInfos.map(async (fileInfo) => {
      try {
        const content = await fs.readFile(fileInfo.filePath, "utf8");
        return parseSessionSnapshot(content, fileInfo.filePath, fileInfo.updatedAt);
      } catch {
        return null;
      }
    })
  );

  return snapshots.filter((snapshot): snapshot is SessionUsageSnapshot => snapshot !== null);
}

export function createDashboardModel(
  state: DashboardViewModel["state"],
  message: string | null,
  scanResult?: TelemetryScanResult
): DashboardViewModel {
  const activeSession = scanResult?.activeSession ?? null;
  const accountSnapshot = scanResult?.accountSnapshot ?? null;
  const rateLimitsSourceLabel = activeSession?.rateLimits
    ? "Current session snapshot"
    : accountSnapshot
      ? "Last available account snapshot"
      : "Unavailable";

  return {
    state,
    telemetryRoot: TELEMETRY_ROOT,
    refreshedAt: Date.now(),
    discoveredFileCount: scanResult?.discoveredFileCount ?? 0,
    scannedFileCount: scanResult?.scannedFileCount ?? 0,
    lifetimeTotalTokens: scanResult?.lifetimeTotalTokens ?? 0,
    activeSession,
    accountSnapshot,
    rateLimitsSourceLabel,
    message
  };
}

export class CodexTelemetryService implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<DashboardViewModel>();
  private timer: NodeJS.Timeout | null = null;
  private currentModel = createDashboardModel("empty", "Waiting for the first scan.");

  public readonly onDidUpdate = this.emitter.event;

  public get model(): DashboardViewModel {
    return this.currentModel;
  }

  public async start(): Promise<void> {
    await this.refresh();
    this.restartTimer();
  }

  public async refresh(): Promise<DashboardViewModel> {
    try {
      const telemetryRootExists = await pathExists(TELEMETRY_ROOT);
      if (!telemetryRootExists) {
        return this.publish(createDashboardModel("missingRoot", `Telemetry root not found: ${TELEMETRY_ROOT}`));
      }

      const discoveredFiles = await walkSessionFiles(TELEMETRY_ROOT);
      if (discoveredFiles.length === 0) {
        return this.publish(createDashboardModel("empty", "No Codex session files were found yet."));
      }

      const maxSessionFiles = this.getMaxSessionFiles();
      const sortedFiles = discoveredFiles.sort((left, right) => right.updatedAt - left.updatedAt);
      const scannedFiles = sortedFiles.slice(0, maxSessionFiles);
      const sessionSnapshots = await readSessionSnapshots(scannedFiles);

      if (sessionSnapshots.length === 0) {
        return this.publish(createDashboardModel("empty", "Session files were found, but no token_count events could be parsed."));
      }

      const scanResult = buildTelemetryScanResult(
        sessionSnapshots,
        discoveredFiles.length,
        scannedFiles.length
      );

      return this.publish(createDashboardModel("ready", null, scanResult));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      return this.publish(createDashboardModel("error", message));
    }
  }

  public restartTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }

    const intervalMs = Math.max(2, this.getRefreshIntervalSeconds()) * 1000;
    this.timer = setInterval(() => {
      void this.refresh();
    }, intervalMs);
  }

  public dispose(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    this.emitter.dispose();
  }

  private publish(model: DashboardViewModel): DashboardViewModel {
    this.currentModel = model;
    this.emitter.fire(model);
    return model;
  }

  private getConfiguration(): vscode.WorkspaceConfiguration {
    return vscode.workspace.getConfiguration("codexUsage");
  }

  private getRefreshIntervalSeconds(): number {
    return this.getConfiguration().get<number>("refreshIntervalSeconds", 5);
  }

  private getMaxSessionFiles(): number {
    return this.getConfiguration().get<number>("maxSessionFiles", 200);
  }
}
