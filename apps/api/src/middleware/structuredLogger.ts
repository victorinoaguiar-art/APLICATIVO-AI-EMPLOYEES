import type { Request, Response, NextFunction } from 'express';

export interface MetricsSnapshot {
  totalRequests: number;
  requestsByMethod: Record<string, number>;
  requestsByStatusClass: Record<string, number>;
  clientErrors4xx: number;
  serverErrors5xx: number;
  rateLimited429: number;
  averageLatencyMs: number;
  totalLatencyMs: number;
  uptimeSeconds: number;
  timestamp: string;
}

class PlatformMetricsRegistry {
  private totalRequests = 0;
  private requestsByMethod: Record<string, number> = {};
  private requestsByStatusClass: Record<string, number> = {};
  private clientErrors4xx = 0;
  private serverErrors5xx = 0;
  private rateLimited429 = 0;
  private totalLatencyMs = 0;

  public record(method: string, status: number, durationMs: number): void {
    this.totalRequests += 1;
    this.requestsByMethod[method] = (this.requestsByMethod[method] || 0) + 1;
    const statusClass = `${Math.floor(status / 100)}xx`;
    this.requestsByStatusClass[statusClass] = (this.requestsByStatusClass[statusClass] || 0) + 1;
    if (status >= 400 && status < 500) this.clientErrors4xx += 1;
    if (status >= 500) this.serverErrors5xx += 1;
    if (status === 429) this.rateLimited429 += 1;
    this.totalLatencyMs += durationMs;
  }

  public getSnapshot(): MetricsSnapshot {
    return {
      totalRequests: this.totalRequests,
      requestsByMethod: { ...this.requestsByMethod },
      requestsByStatusClass: { ...this.requestsByStatusClass },
      clientErrors4xx: this.clientErrors4xx,
      serverErrors5xx: this.serverErrors5xx,
      rateLimited429: this.rateLimited429,
      averageLatencyMs: this.totalRequests > 0 ? Math.round((this.totalLatencyMs / this.totalRequests) * 100) / 100 : 0,
      totalLatencyMs: Math.round(this.totalLatencyMs * 100) / 100,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    };
  }

  public toPrometheusText(): string {
    const snap = this.getSnapshot();
    const lines = [
      '# HELP ai_employee_http_requests_total Total HTTP requests processed by the API.',
      '# TYPE ai_employee_http_requests_total counter',
      `ai_employee_http_requests_total ${snap.totalRequests}`,
      '# HELP ai_employee_http_errors_4xx_total Total HTTP 4xx responses.',
      '# TYPE ai_employee_http_errors_4xx_total counter',
      `ai_employee_http_errors_4xx_total ${snap.clientErrors4xx}`,
      '# HELP ai_employee_http_errors_5xx_total Total HTTP 5xx responses.',
      '# TYPE ai_employee_http_errors_5xx_total counter',
      `ai_employee_http_errors_5xx_total ${snap.serverErrors5xx}`,
      '# HELP ai_employee_http_rate_limited_total Total HTTP 429 rate-limited responses.',
      '# TYPE ai_employee_http_rate_limited_total counter',
      `ai_employee_http_rate_limited_total ${snap.rateLimited429}`,
      '# HELP ai_employee_http_request_duration_avg_ms Average HTTP request latency in milliseconds.',
      '# TYPE ai_employee_http_request_duration_avg_ms gauge',
      `ai_employee_http_request_duration_avg_ms ${snap.averageLatencyMs}`,
      '# HELP ai_employee_process_uptime_seconds API process uptime in seconds.',
      '# TYPE ai_employee_process_uptime_seconds gauge',
      `ai_employee_process_uptime_seconds ${snap.uptimeSeconds}`
    ];
    for (const [method, count] of Object.entries(snap.requestsByMethod)) {
      lines.push(`ai_employee_http_requests_by_method_total{method="${method}"} ${count}`);
    }
    for (const [cls, count] of Object.entries(snap.requestsByStatusClass)) {
      lines.push(`ai_employee_http_responses_by_class_total{status_class="${cls}"} ${count}`);
    }
    return lines.join('\n') + '\n';
  }
}

export const metricsRegistry = new PlatformMetricsRegistry();

export function structuredLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const status = res.statusCode;
    metricsRegistry.record(req.method, status, durationMs);

    if (process.env.NODE_ENV === 'test' && process.env.LOG_REQUESTS_IN_TEST !== 'true') {
      return;
    }

    const logEntry = {
      timestamp: new Date().toISOString(),
      level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
      event: 'http_request',
      correlationId: (req as any).correlationId || null,
      method: req.method,
      path: req.originalUrl?.split('?')[0] || req.path,
      status,
      durationMs,
      tenantId: (req as any).tenantId || null,
      userId: (req as any).userId || null
    };
    console.log(JSON.stringify(logEntry));
  });
  next();
}
