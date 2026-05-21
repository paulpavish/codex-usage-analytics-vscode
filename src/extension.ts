import * as vscode from "vscode";

import { CodexTelemetryService } from "./telemetry/service";
import { DashboardViewModel } from "./telemetry/types";
import { CodexUsageViewProvider } from "./webview/view";

const DASHBOARD_COMMAND = "codexUsage.openDashboard";
const REFRESH_COMMAND = "codexUsage.refresh";
const VIEW_CONTAINER_COMMAND = "workbench.view.extension.codexUsageContainer";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const telemetryService = new CodexTelemetryService();
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  statusBarItem.name = "Codex Usage";
  statusBarItem.command = DASHBOARD_COMMAND;

  const viewProvider = new CodexUsageViewProvider(() => {
    void telemetryService.refresh();
  });

  const updatePresentation = (model: DashboardViewModel): void => {
    updateStatusBar(statusBarItem, model);
    viewProvider.show(model);
  };

  context.subscriptions.push(
    telemetryService,
    viewProvider,
    statusBarItem,
    vscode.window.registerWebviewViewProvider("codexUsage.dashboard", viewProvider),
    telemetryService.onDidUpdate(updatePresentation),
    vscode.commands.registerCommand(DASHBOARD_COMMAND, async () => {
      await vscode.commands.executeCommand(VIEW_CONTAINER_COMMAND);
    }),
    vscode.commands.registerCommand(REFRESH_COMMAND, async () => {
      await telemetryService.refresh();
      vscode.window.setStatusBarMessage("Codex usage refreshed.", 1500);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("codexUsage")) {
        telemetryService.restartTimer();
        updateStatusBar(statusBarItem, telemetryService.model);
        void telemetryService.refresh();
      }
    })
  );

  updateStatusBar(statusBarItem, telemetryService.model);
  await telemetryService.start();
}

export function deactivate(): void {
  return;
}

function updateStatusBar(statusBarItem: vscode.StatusBarItem, model: DashboardViewModel): void {
  const showStatusBar = vscode.workspace.getConfiguration("codexUsage").get<boolean>("showStatusBar", true);
  if (!showStatusBar) {
    statusBarItem.hide();
    return;
  }

  if (model.state !== "ready") {
    statusBarItem.text = "$(pulse) Codex: unavailable";
    statusBarItem.tooltip = new vscode.MarkdownString(model.message ?? "No Codex telemetry available yet.");
    statusBarItem.show();
    return;
  }

  const primary = model.accountSnapshot?.rateLimits.primary;
  const secondary = model.accountSnapshot?.rateLimits.secondary;
  const activeTotal = model.activeSession?.totalTokenUsage?.totalTokens ?? 0;

  statusBarItem.text = [
    "$(pulse)",
    `Codex: 5h ${formatPercent(primary?.usedPercent)} | 7d ${formatPercent(secondary?.usedPercent)} | ${formatCompact(activeTotal)} tok`
  ].join(" ");

  const tooltip = new vscode.MarkdownString(undefined, true);
  tooltip.appendMarkdown(`**Codex Usage**\n\n`);
  tooltip.appendMarkdown(`- Current thread total: ${formatInteger(activeTotal)} tokens\n`);
  tooltip.appendMarkdown(`- Lifetime total: ${formatInteger(model.lifetimeTotalTokens)} tokens\n`);
  tooltip.appendMarkdown(`- Rate limits source: ${model.rateLimitsSourceLabel}\n`);
  if (model.accountSnapshot?.credits) {
    const credits = model.accountSnapshot.credits.unlimited
      ? "Unlimited"
      : model.accountSnapshot.credits.balance;
    tooltip.appendMarkdown(`- Credits: ${credits}\n`);
  } else {
    tooltip.appendMarkdown(`- Credits: Unavailable\n`);
  }
  tooltip.appendMarkdown(`- Refreshed: ${new Date(model.refreshedAt).toLocaleString()}\n`);
  statusBarItem.tooltip = tooltip;
  statusBarItem.show();
}

function formatCompact(value: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat().format(value);
}

function formatPercent(value: number | undefined): string {
  return typeof value === "number" ? `${value}%` : "--";
}
