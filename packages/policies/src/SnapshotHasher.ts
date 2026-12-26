import { ToolCallIntent, safeHash } from '@ai-employee/shared';

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => canonicalizeValue(item));
  }
  const sorted: Record<string, unknown> = {};
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj).sort()) {
    if (obj[key] !== undefined) {
      sorted[key] = canonicalizeValue(obj[key]);
    }
  }
  return sorted;
}

export function canonicalJsonStringify(value: unknown): string {
  return JSON.stringify(canonicalizeValue(value));
}

function constantTimeEquals(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface OperationBindingPayload {
  organizationId: string;
  employeeId?: string;
  roleKey: string;
  requestedBy: string;
  beneficiary?: string | null;
  recipient?: string | null;
  amountCentimos?: string | number | bigint | null;
  currency?: string;
  sourceAccount?: string | null;
  destinationAccount?: string | null;
  documentId?: string | null;
  documentVersion?: string | null;
  purpose?: string | null;
  conditions?: Record<string, unknown> | null;
  policyVersion?: string;
  toolKey?: string | null;
  operation: string;
  arguments?: Record<string, unknown> | null;
}

export class SnapshotHasher {
  public static hashIntent(intent: ToolCallIntent): string {
    const canonicalPayload = {
      organizationId: intent.organizationId,
      employeeId: intent.employeeId,
      roleKey: intent.roleKey,
      toolKey: intent.toolKey,
      operation: intent.operation,
      arguments: intent.arguments ?? {},
      idempotencyKey: intent.idempotencyKey
    };

    return safeHash(canonicalJsonStringify(canonicalPayload));
  }

  public static hashOperationBinding(binding: OperationBindingPayload): string {
    const normalizedAmount =
      binding.amountCentimos === undefined || binding.amountCentimos === null
        ? null
        : String(binding.amountCentimos);

    const canonicalPayload = {
      organizationId: binding.organizationId,
      employeeId: binding.employeeId ?? null,
      roleKey: binding.roleKey,
      requestedBy: binding.requestedBy,
      beneficiary: binding.beneficiary ?? null,
      recipient: binding.recipient ?? null,
      amountCentimos: normalizedAmount,
      currency: (binding.currency || 'AOA').toUpperCase(),
      sourceAccount: binding.sourceAccount ?? null,
      destinationAccount: binding.destinationAccount ?? null,
      documentId: binding.documentId ?? null,
      documentVersion: binding.documentVersion ?? null,
      purpose: binding.purpose ?? null,
      conditions: binding.conditions ?? {},
      policyVersion: binding.policyVersion || '1.0.0',
      toolKey: binding.toolKey ?? null,
      operation: binding.operation,
      arguments: binding.arguments ?? {}
    };

    return safeHash(canonicalJsonStringify(canonicalPayload));
  }

  public static verifySnapshot(intent: ToolCallIntent, expectedHash: string): boolean {
    const currentHash = this.hashIntent(intent);
    return constantTimeEquals(currentHash, expectedHash);
  }

  public static verifyOperationBinding(binding: OperationBindingPayload, expectedHash: string): boolean {
    const currentHash = this.hashOperationBinding(binding);
    return constantTimeEquals(currentHash, expectedHash);
  }
}
