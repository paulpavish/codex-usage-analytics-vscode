import * as vscode from "vscode";

import { DashboardViewModel } from "../telemetry/types";

interface WebviewMessage {
  type: "refresh";
}

export class CodexUsageViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | null = null;
  private latestModel: DashboardViewModel | null = null;

  constructor(private readonly onRefresh: () => void) {}

  public resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true
    };
    view.webview.html = this.getHtml(view.webview);

    view.webview.onDidReceiveMessage((message: WebviewMessage) => {
      if (message.type === "refresh") {
        this.onRefresh();
      }
    });

    if (this.latestModel) {
      void view.webview.postMessage({
        type: "render",
        payload: this.latestModel
      });
    }
  }

  public show(model: DashboardViewModel): void {
    this.latestModel = model;
    if (!this.view) {
      return;
    }

    void this.view.webview.postMessage({
      type: "render",
      payload: model
    });
  }

  public dispose(): void {
    this.view = null;
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = createNonce();

    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; img-src ${webview.cspSource}; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"
    />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Codex Usage</title>
    <style nonce="${nonce}">
      :root {
        color-scheme: light dark;
      }

      body {
        margin: 0;
        font-family: var(--vscode-font-family);
        color: var(--vscode-foreground);
        background: linear-gradient(180deg, var(--vscode-editor-background) 0%, color-mix(in srgb, var(--vscode-editor-background) 85%, var(--vscode-sideBar-background)) 100%);
      }

      button {
        border: 1px solid var(--vscode-button-border, transparent);
        background: var(--vscode-button-background);
        color: var(--vscode-button-foreground);
        border-radius: 8px;
        padding: 8px 12px;
        font: inherit;
        cursor: pointer;
      }

      button:hover {
        background: var(--vscode-button-hoverBackground);
      }

      .page {
        display: grid;
        gap: 16px;
        padding: 16px;
      }

      .hero {
        border: 1px solid var(--vscode-panel-border);
        border-radius: 14px;
        padding: 16px;
        background:
          radial-gradient(circle at top right, rgba(102, 180, 255, 0.25), transparent 32%),
          linear-gradient(135deg, rgba(40, 80, 120, 0.16), rgba(20, 28, 38, 0.08));
      }

      .hero-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }

      .eyebrow {
        font-size: 11px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--vscode-descriptionForeground);
      }

      .hero h1 {
        margin: 6px 0 4px;
        font-size: 20px;
        line-height: 1.2;
      }

      .hero p {
        margin: 0;
        color: var(--vscode-descriptionForeground);
      }

      .stats {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
        gap: 12px;
      }

      .card {
        border: 1px solid var(--vscode-panel-border);
        border-radius: 14px;
        padding: 14px;
        background: color-mix(in srgb, var(--vscode-editor-background) 86%, white 4%);
      }

      .label {
        font-size: 12px;
        color: var(--vscode-descriptionForeground);
      }

      .value {
        margin-top: 6px;
        font-size: 24px;
        font-weight: 700;
        line-height: 1.1;
      }

      .subtext {
        margin-top: 6px;
        font-size: 12px;
        color: var(--vscode-descriptionForeground);
      }

      .section {
        display: grid;
        gap: 12px;
      }

      .section h2 {
        margin: 0;
        font-size: 14px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--vscode-descriptionForeground);
      }

      .progress-card {
        display: grid;
        gap: 10px;
      }

      .progress-header {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        align-items: baseline;
      }

      .progress-bar {
        height: 10px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--vscode-editor-background) 72%, white 12%);
        overflow: hidden;
      }

      .progress-fill {
        height: 100%;
        border-radius: inherit;
        background: linear-gradient(90deg, #5ea6ff, #55e6a5);
      }

      .progress-fill.warn {
        background: linear-gradient(90deg, #ffcf6e, #ff8e5d);
      }

      .progress-fill.danger {
        background: linear-gradient(90deg, #ff8e5d, #ff5b7d);
      }

      .grid-two {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 12px;
      }

      .list {
        display: grid;
        gap: 10px;
      }

      .list-item {
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }

      .list-item span:last-child {
        text-align: right;
      }

      .state {
        border: 1px dashed var(--vscode-panel-border);
        border-radius: 14px;
        padding: 16px;
        color: var(--vscode-descriptionForeground);
      }
    </style>
  </head>
  <body>
    <div id="app" class="page">
      <div class="state">Waiting for telemetry…</div>
    </div>
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      const app = document.getElementById("app");

      function formatInteger(value) {
        return new Intl.NumberFormat().format(value ?? 0);
      }

      function formatCompact(value) {
        return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value ?? 0);
      }

      function formatTimestamp(value) {
        if (!value) {
          return "Unavailable";
        }

        return new Intl.DateTimeFormat(undefined, {
          dateStyle: "medium",
          timeStyle: "short"
        }).format(new Date(value));
      }

      function formatReset(value) {
        if (!value) {
          return "Unavailable";
        }

        return formatTimestamp(value * 1000);
      }

      function toneForPercent(percent) {
        if (percent >= 85) {
          return "danger";
        }

        if (percent >= 60) {
          return "warn";
        }

        return "ok";
      }

      function progressCard(title, windowData) {
        if (!windowData) {
          return \`
            <div class="card progress-card">
              <div class="progress-header">
                <strong>\${title}</strong>
                <span>Unavailable</span>
              </div>
              <div class="subtext">Codex did not emit this window for the current limit source.</div>
            </div>
          \`;
        }

        const tone = toneForPercent(windowData.usedPercent);
        const toneClass = tone === "ok" ? "" : tone;
        return \`
          <div class="card progress-card">
            <div class="progress-header">
              <strong>\${title}</strong>
              <span>\${windowData.usedPercent}%</span>
            </div>
            <div class="progress-bar">
              <div class="progress-fill \${toneClass}" style="width: \${Math.max(0, Math.min(100, windowData.usedPercent))}%"></div>
            </div>
            <div class="subtext">Resets at \${formatReset(windowData.resetsAt)}</div>
          </div>
        \`;
      }

      function metricCard(label, value, subtext) {
        return \`
          <div class="card">
            <div class="label">\${label}</div>
            <div class="value">\${value}</div>
            <div class="subtext">\${subtext}</div>
          </div>
        \`;
      }

      function renderReady(model) {
        const active = model.activeSession;
        const account = model.accountSnapshot;
        const totalUsage = active?.totalTokenUsage;
        const lastUsage = active?.lastTokenUsage;
        const credits = account?.credits;
        const creditsText = credits
          ? credits.unlimited
            ? "Unlimited"
            : credits.hasCredits
              ? credits.balance
              : "0"
          : "Unavailable";
        const creditsSubtext = account?.credits
          ? \`Captured \${formatTimestamp(account.creditsSourceUpdatedAt)}\${account.creditsAreFallback ? " from an older session" : ""}\`
          : "Codex has not emitted an exact credits snapshot yet.";

        app.innerHTML = \`
          <div class="hero">
            <div class="hero-top">
              <div>
                <div class="eyebrow">Local Codex Telemetry</div>
                <h1>Usage Dashboard</h1>
                <p>\${model.rateLimitsSourceLabel}</p>
              </div>
              <button type="button" id="refresh">Refresh</button>
            </div>
          </div>

          <div class="stats">
            \${metricCard("Current thread total", totalUsage ? formatCompact(totalUsage.totalTokens) + " tokens" : "Unavailable", active ? "Newest session file" : "No session selected")}
            \${metricCard("Last turn", lastUsage ? formatCompact(lastUsage.totalTokens) + " tokens" : "Unavailable", lastUsage ? formatInteger(lastUsage.inputTokens) + " input / " + formatInteger(lastUsage.outputTokens) + " output" : "No turn data")}
            \${metricCard("Lifetime total", formatCompact(model.lifetimeTotalTokens) + " tokens", model.discoveredFileCount === model.scannedFileCount ? formatInteger(model.scannedFileCount) + " sessions scanned" : formatInteger(model.scannedFileCount) + " of " + formatInteger(model.discoveredFileCount) + " sessions scanned")}
            \${metricCard("Credits", creditsText, creditsSubtext)}
          </div>

          <div class="section">
            <h2>Rate Limits</h2>
            <div class="grid-two">
              \${progressCard("5-hour window", account?.rateLimits?.primary ?? null)}
              \${progressCard("7-day window", account?.rateLimits?.secondary ?? null)}
            </div>
          </div>

          <div class="section">
            <h2>Telemetry Details</h2>
            <div class="card list">
              <div class="list-item"><span>Plan type</span><span>\${account?.rateLimits?.planType ?? "Unavailable"}</span></div>
              <div class="list-item"><span>Limit source</span><span>\${account?.rateLimits?.limitId ?? "Unavailable"}</span></div>
              <div class="list-item"><span>Last refresh</span><span>\${formatTimestamp(model.refreshedAt)}</span></div>
              <div class="list-item"><span>Telemetry root</span><span>\${model.telemetryRoot}</span></div>
              <div class="list-item"><span>Latest active session</span><span>\${active ? formatTimestamp(active.updatedAt) : "Unavailable"}</span></div>
            </div>
          </div>
        \`;

        document.getElementById("refresh")?.addEventListener("click", () => {
          vscode.postMessage({ type: "refresh" });
        });
      }

      function renderState(model) {
        app.innerHTML = \`
          <div class="hero">
            <div class="hero-top">
              <div>
                <div class="eyebrow">Local Codex Telemetry</div>
                <h1>Usage Dashboard</h1>
                <p>\${model.rateLimitsSourceLabel}</p>
              </div>
              <button type="button" id="refresh">Refresh</button>
            </div>
          </div>
          <div class="state">\${model.message ?? "No data available."}</div>
        \`;

        document.getElementById("refresh")?.addEventListener("click", () => {
          vscode.postMessage({ type: "refresh" });
        });
      }

      window.addEventListener("message", (event) => {
        const message = event.data;
        if (message?.type !== "render") {
          return;
        }

        const model = message.payload;
        if (model.state === "ready") {
          renderReady(model);
        } else {
          renderState(model);
        }
      });
    </script>
  </body>
</html>`;
  }
}

function createNonce(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let nonce = "";
  for (let index = 0; index < 32; index += 1) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}
