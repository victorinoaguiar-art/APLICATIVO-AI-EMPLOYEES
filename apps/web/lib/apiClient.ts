export interface ApiHealthResponse {
  status: string;
  system: string;
  environment?: string;
  readiness?: {
    database: {
      isConnected: boolean;
      ok?: boolean;
      driver: string;
      mode?: 'postgresql' | 'sqlite_wal' | 'memory';
      latencyMs?: number;
      tablesCount: number;
      error?: string;
    };
    queue: { isConnected: boolean; provider: string; queueDepth: number; dlqDepth: number };
    llmConfigured: boolean;
    rateLimiterActive?: boolean;
    structuredLoggingActive?: boolean;
    erpConnectors?: { total: number; configured: number; providers: string[] };
    deliveryChannels?: {
      emailConfigured: boolean;
      whatsappConfigured: boolean;
      emailProvider: string;
      whatsappProvider: string;
    };
    multimodalChannels?: {
      voiceConfigured: boolean;
      videoConfigured: boolean;
      phoneWebhookConfigured: boolean;
      voiceSttProvider: string;
      phoneProvider: string;
    };
    telephony?: {
      twilioConfigured: boolean;
      inboundWebhookConfigured: boolean;
      outboundWebhookConfigured: boolean;
      provider: string;
    };
    uptimeSeconds: number;
  };
  timestamp: string;
}

export interface ApiCatalogIntegrityResponse {
  status?: string;
  totalRoles?: number;
  valid?: boolean;
  [key: string]: unknown;
}

export interface ApiUserProfile {
  user_id: string;
  tenant_id: string;
  roles: string[];
  permissions: string[];
}

export interface ApiSsoConfig {
  google: { configured: boolean; clientId: string | null };
  oidc: { configured: boolean; authorizeUrl: string | null };
  devTestLoginAvailable?: boolean;
}

export interface ApiChatMessageRecord {
  id: string;
  tenantId?: string;
  roleKey?: string;
  sender: 'user' | 'ai';
  author?: string;
  text: string;
  taskId?: string;
  provider?: string;
  isComplexDocument?: boolean;
  sectionsCount?: number;
  templateLabel?: string;
  createdAt?: string;
}

export interface ApiCompanyRecord {
  companyId?: string;
  id?: string;
  tenantId?: string;
  lifecycleState?: string;
  identification?: {
    legalName?: string;
    tradeName?: string;
    nif?: string;
    legalForm?: string;
  };
  location?: {
    country?: string;
    city?: string;
  };
  [key: string]: unknown;
}

export interface ApiCompanyInstanceRecord {
  instanceId?: string;
  id?: string;
  companyId?: string;
  roleKey?: string;
  displayName?: string;
  customName?: string | null;
  department?: string;
  status?: string;
  riskLevel?: string;
  approvalPolicy?: string;
  hiredAt?: string;
  updatedAt?: string;
  alreadyHired?: boolean;
  [key: string]: unknown;
}

export interface ApiKnowledgeSourceRecord {
  id: string;
  tenantId?: string;
  title: string;
  category: string;
  scope: string;
  content?: string;
  version?: string;
  effectiveDate?: string;
  expiresAt?: string | null;
  jurisdiction?: string;
  sourceRef?: string | null;
  validityStatus?: 'VIGENTE' | 'EXPIRADA' | 'REVOGADA' | 'FUTURA' | string;
  fileName?: string;
  fileKind?: string;
  fileSummary?: string;
  fileSizeBytes?: number;
  status: string;
  hash: string;
  createdBy?: string;
  createdAt?: string;
}

export interface ApiResolvedToolStatus {
  toolId: string;
  registered: boolean;
  provider: string;
  classification: string;
  hasAuth: boolean;
  healthStatus: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'BLOCKED';
  writeAccessAllowed: boolean;
  gateAllowed: boolean;
}

export interface ApiEmployeeEvaluationResponse {
  roleKey: string;
  displayName: string;
  department: string;
  riskLevel: string;
  approvalPolicy: string;
  evaluation: {
    roleKey: string;
    version: string;
    fingerprint: string;
    certified: boolean;
    autonomyLevel: string;
    score: number;
    blockingFailures: string[];
    timestamp: string;
    readinessTier?: 'PRODUCTION_READY' | 'PILOT_SUPERVISED' | 'STRUCTURALLY_CERTIFIED_NEEDS_LLM' | 'BLOCKED';
    axes?: {
      contractSchema: number;
      securityHitl: number;
      toolAlignment: number;
      sopSpecificity: number;
      testEvidence: number;
      liveReadiness: number;
    };
    toolSummary?: {
      required: number;
      registered: number;
      authorized: number;
      unregisteredIds: string[];
    };
    liveLlmConfigured?: boolean;
  };
  sop: {
    title: string;
    regulatoryFramework: string;
    steps: string[];
    deliverables?: string[];
  };
  resolvedTools: ApiResolvedToolStatus[];
  knowledgeSourcesCount: number;
}

export interface ApiErpConnector {
  connectorId: string;
  provider: string;
  hasAuth: boolean;
  readOnly?: boolean;
  status?: string;
  [key: string]: unknown;
}

export interface ApiAuditEvent {
  eventType?: string;
  taskId?: string;
  roleKey?: string;
  actor?: string;
  decision?: string;
  timestamp?: string;
  [key: string]: unknown;
}

export type ApiDeliveryChannel = 'IN_APP' | 'EMAIL' | 'WHATSAPP';

export interface ApiDeliveryTarget {
  channels: ApiDeliveryChannel[];
  email?: string;
  whatsapp?: string;
  subject?: string;
  attachFormat?: 'pdf' | 'docx' | 'xlsx' | 'none';
}

export interface ApiDeliveryReceipt {
  deliveryId: string;
  taskId: string;
  tenantId: string;
  channel: ApiDeliveryChannel;
  recipient: string;
  provider: string;
  status: 'DELIVERED' | 'QUEUED_PENDING_PROVIDER_CONFIG' | 'FAILED';
  externalMessageId?: string;
  reason?: string;
  attachmentFileName?: string;
  attachmentFormat?: string;
  attachmentSha256?: string;
  attachmentSizeBytes?: number;
  contentSha256: string;
  deliveredAt: string;
}

export interface ApiDeliveryChannelStatus {
  configured: boolean;
  provider: string;
  requiredEnvVars: string[];
}

export interface ApiDeliveryChannelsStatus {
  IN_APP: ApiDeliveryChannelStatus;
  EMAIL: ApiDeliveryChannelStatus;
  WHATSAPP: ApiDeliveryChannelStatus;
}

export interface ApiTaskRecord {
  id: string;
  roleKey?: string;
  displayName?: string;
  customName?: string | null;
  department?: string;
  title?: string;
  instruction?: string;
  status?: string;
  output?: string;
  provider?: string;
  riskLevel?: string;
  createdAt?: string;
  completedAt?: string;
  deliveries?: ApiDeliveryReceipt[];
}

export interface ApiBillingInvoice {
  invoiceId: string;
  tenantId?: string;
  planId?: string;
  amount?: number;
  totalAmount?: number;
  currency?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ApiReferencePayment {
  entity?: string;
  entityCode?: string;
  reference?: string;
  referenceNumber?: string;
  amount?: number;
  currency?: string;
  expiresAt?: string;
  invoiceId?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ApiBankTransferInstruction {
  bankName?: string;
  accountHolder?: string;
  iban?: string;
  nib?: string;
  swift?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  invoiceId?: string;
  [key: string]: unknown;
}

export type ApiIntakeChannel = 'VOICE' | 'VIDEO' | 'PHONE_CALL';

export interface ApiMultimodalMediaInput {
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  durationSeconds?: number;
  base64Data?: string;
  keyframeBase64?: string;
  recordingUrl?: string;
}

export interface ApiMultimodalIntakeRecord {
  intakeId: string;
  tenantId: string;
  channel: ApiIntakeChannel;
  roleKey: string;
  displayName: string;
  callerPhone?: string;
  transcript: string;
  transcriptionProvider: string;
  mediaFileName?: string;
  mediaMimeType?: string;
  mediaSizeBytes?: number;
  durationSeconds?: number;
  mediaSha256: string;
  status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL';
  taskId: string;
  approvalId?: string;
  actor: string;
  createdAt: string;
}

export interface ApiMultimodalChannelsStatus {
  VOICE: {
    configured: boolean;
    browserDictationSupported: boolean;
    serverSttProvider: string;
    requiredEnvVars: string[];
  };
  VIDEO: {
    configured: boolean;
    browserCaptureSupported: boolean;
    serverSttProvider: string;
    requiredEnvVars: string[];
  };
  PHONE_CALL: {
    configured: boolean;
    webhookPath: string;
    provider: string;
    requiredEnvVars: string[];
  };
}

export interface ApiPhoneCallTurn {
  turnId: string;
  speaker: 'CLIENT' | 'AI_EMPLOYEE' | 'SYSTEM';
  text: string;
  taskId?: string;
  approvalId?: string;
  status?: string;
  timestamp: string;
}

export interface ApiPhoneCallRecord {
  callId: string;
  tenantId: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'BROWSER_VOICE';
  clientPhone: string;
  roleKey: string;
  displayName: string;
  provider: string;
  externalCallSid?: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'QUEUED_PENDING_PROVIDER_CONFIG' | 'PENDING_HUMAN_APPROVAL' | 'FAILED';
  turns: ApiPhoneCallTurn[];
  transcriptSha256: string;
  reason?: string;
  actor: string;
  startedAt: string;
  updatedAt: string;
  endedAt?: string;
}

export interface ApiTelephonyStatus {
  twilioConfigured: boolean;
  inboundWebhookConfigured: boolean;
  outboundWebhookConfigured: boolean;
  provider: string;
  inboundPath: string;
  gatherPath: string;
  requiredEnvVars: string[];
}

export interface ApiMultimodalIntakeResponse extends ApiExecuteEmployeeResponse {
  intake: ApiMultimodalIntakeRecord;
}

export interface ApiTaskAttachment {
  name: string;
  content?: string;
  base64Data?: string;
  mimeType?: string;
}

export interface ApiCompanyBranding {
  tenantId?: string;
  companyName: string;
  nif?: string;
  address?: string;
  city?: string;
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
  primaryColor: string;
  footerText?: string;
  logoBase64?: string | null;
  logoMimeType?: string | null;
  updatedAt?: string | null;
}

export interface ApiUploadedDocumentRecord {
  documentId: string;
  tenantId?: string;
  name: string;
  mimeType: string;
  kind: 'PDF' | 'EXCEL' | 'WORD' | 'CSV' | 'TEXT' | 'IMAGE' | 'LEGACY_XLS' | string;
  sizeBytes: number;
  sha256: string;
  summary: string;
  sheetCount?: number;
  rowCount?: number;
  numericTotals?: Record<string, number>;
  supportsInlineGemini?: boolean;
  createdAt?: string;
}

export interface ApiBoqLineItemInput {
  code: string;
  chapter: string;
  description: string;
  unit: string;
  contractQty: number;
  unitPrice: number;
  previousMeasuredQty?: number;
  currentMeasuredQty?: number;
}

export interface ApiEngineeringBoqRecord {
  boqId: string;
  tenantId?: string;
  projectName: string;
  contractRef: string;
  contractorName: string;
  location: string;
  currency: string;
  measurementNumber: number;
  measurementPeriod: string;
  items: Array<ApiBoqLineItemInput & {
    contractAmount: number;
    previousMeasuredQty: number;
    previousAmount: number;
    currentMeasuredQty: number;
    currentAmount: number;
    cumulativeQty: number;
    cumulativeAmount: number;
    balanceQty: number;
    balanceAmount: number;
    executionPct: number;
    deviationStatus: 'EXCEDIDO' | 'CONCLUIDO' | 'EM_CURSO' | 'NAO_INICIADO';
    overrunAmount: number;
  }>;
  chapters: Array<{
    chapter: string;
    itemsCount: number;
    contractAmount: number;
    previousAmount: number;
    currentAmount: number;
    cumulativeAmount: number;
    balanceAmount: number;
    executionPct: number;
    overrunAmount: number;
  }>;
  overrunItems: Array<{
    code: string;
    description: string;
    unit: string;
    contractQty: number;
    cumulativeQty: number;
    overrunAmount: number;
  }>;
  totals: {
    totalContract: number;
    totalPrevious: number;
    totalCurrent: number;
    totalCumulative: number;
    totalBalance: number;
    physicalExecutionPct: number;
    totalOverrunAmount: number;
    overrunItemsCount: number;
  };
  financials: {
    vatRate: number;
    vatAmount: number;
    grossCurrentWithVat: number;
    retentionRate: number;
    retentionAmount: number;
    advanceRecoveryRate: number;
    advanceRecoveryAmount: number;
    netPayableCurrent: number;
  };
  curveS: Array<{
    period: string;
    plannedValue: number;
    actualValue: number;
    plannedCumulative: number;
    actualCumulative: number;
    plannedCumPct: number;
    actualCumPct: number;
    varianceValue: number;
    spi: number;
  }>;
  calculationSha256: string;
  computedAt: string;
  createdAt?: string;
}

export interface ApiTaskFeedbackRecord {
  id: string;
  taskId: string;
  tenantId: string;
  roleKey?: string | null;
  rating: 'APPROVED' | 'REVISION_REQUESTED';
  comment?: string | null;
  actor: string;
  createdAt: string;
}

export interface ApiDocumentPreviewSection {
  index: number;
  level: number;
  title: string;
  anchorId: string;
}

export interface ApiDocumentRevisionItem {
  taskId: string;
  versionNumber: number;
  title: string;
  completedAt?: string;
  revisionNote?: string | null;
  isCurrent: boolean;
}

export interface ApiDocumentPreviewResponse {
  taskId?: string;
  boqId?: string;
  rootTaskId?: string;
  versionNumber?: number;
  revisionOfTaskId?: string | null;
  title: string;
  roleKey: string;
  displayName: string;
  customName?: string | null;
  department: string;
  output: string;
  completedAt?: string;
  status?: string;
  preferredOutputFormat?: string;
  wordCount: number;
  charCount: number;
  estimatedPages: number;
  sections: ApiDocumentPreviewSection[];
  contentSha256: string;
  branding: ApiCompanyBranding;
  revisions?: ApiDocumentRevisionItem[];
  feedback?: ApiTaskFeedbackRecord[];
}

export interface ApiDocumentReviseResponse {
  status: 'REVISED' | 'PENDING_HUMAN_APPROVAL';
  taskId: string;
  approvalId?: string;
  revisionOfTaskId?: string;
  rootTaskId?: string;
  versionNumber?: number;
  roleKey?: string;
  riskLevel?: string;
  approvalPolicy?: string;
  title?: string;
  output?: string;
  completedAt?: string;
  message?: string;
  contextMetadata?: ApiExecuteEmployeeResponse['contextMetadata'];
}

export interface ApiComplexDocumentTemplate {
  key: string;
  label: string;
  description: string;
  defaultFormat: 'PDF' | 'DOCX' | 'XLSX' | 'TEXT';
  recommendedDepartments: string[];
  sections: string[];
}

export interface ApiComplexDocumentSectionStat {
  index: number;
  title: string;
  chars: number;
  provider: string;
  modelUsed: string;
  latencyMs: number;
  tokensTotal: number;
  isFallback: boolean;
}

export interface ApiComplexDocumentProgress {
  progressId: string;
  tenantId?: string;
  taskId: string;
  roleKey: string;
  templateKey: string;
  templateLabel: string;
  asyncMode?: boolean;
  depthMode?: 'STANDARD' | 'LONG_FORM';
  status: 'INITIALIZING' | 'GENERATING' | 'CONSOLIDATING' | 'COMPLETED' | 'PENDING_HUMAN_APPROVAL' | 'FAILED';
  currentChapter: number;
  totalChapters: number;
  currentTitle: string;
  percent: number;
  chapters: Array<{
    index: number;
    title: string;
    status: 'PENDING' | 'IN_PROGRESS' | 'DONE';
    chars?: number;
    latencyMs?: number;
    provider?: string;
    isFallback?: boolean;
  }>;
  result?: ApiExecuteEmployeeResponse;
  error?: string;
  startedAt: string;
  updatedAt: string;
}

export interface ApiExecuteEmployeeResponse {
  status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL' | 'EXECUTION_BLOCKED' | 'ACCEPTED_ASYNC';
  taskId: string;
  approvalId?: string;
  progressId?: string;
  totalChapters?: number;
  depthMode?: 'STANDARD' | 'LONG_FORM';
  roleKey?: string;
  riskLevel?: string;
  approvalPolicy?: string;
  message?: string;
  error?: string;
  isComplexDocument?: boolean;
  templateKey?: string;
  sections?: string[] | ApiComplexDocumentSectionStat[];
  template?: { key: string; label: string };
  employee?: {
    id: number;
    role_key: string;
    display_name: string;
    customName?: string | null;
    department: string;
    risk: string;
    approval_policy: string;
  };
  execution?: {
    provider: string;
    modelUsed: string;
    output: string;
    isFallback: boolean;
    webSearchUsed?: boolean;
    webSearchFallbackReason?: string;
    groundingSources?: Array<{ title: string; uri: string }>;
  };
  contextMetadata?: {
    customName?: string | null;
    sopTitle?: string;
    regulatoryFramework?: string;
    companyName?: string | null;
    isComplexDocument?: boolean;
    templateKey?: string;
    templateLabel?: string;
    sectionsCount?: number;
    sectionStats?: ApiComplexDocumentSectionStat[];
    webSearchUsed?: boolean;
    webSearchFallbackReason?: string;
    groundingSources?: Array<{ title: string; uri: string }>;
    knowledgeSourcesUsed?: Array<{ id: string; title: string; category?: string; version?: string; effectiveDate?: string; jurisdiction?: string; fileKind?: string; sha256?: string; score?: number }>;
    memoriesUsed?: Array<{ id: string; title: string; category: string; version: number; score: number }>;
    memoryRetrievalMode?: string;
    learningRulesApplied?: Array<{ id: string; scope: string; content: string; version: number }>;
    trainingPassagesUsed?: Array<{ materialId: string; title: string; chapter: string; version: number; score: number }>;
    communicationStyle?: Record<string, unknown>;
    citationsRecorded?: number;
    preTaskLimitations?: {
      intakeStatus: string;
      missingMandatoryInfo: string[];
      unavailableTools: string[];
      requiresHumanApproval: boolean;
    };
    historyMessagesUsed?: number;
    attachmentsUsed?: Array<{
      documentId?: string;
      name: string;
      kind?: string;
      sizeBytes?: number;
      summary?: string;
      chars: number;
      sha256: string;
    }>;
    systemPromptChars?: number;
  };
  deliveries?: ApiDeliveryReceipt[];
}

export interface ApiApprovalItem {
  id: string;
  tenantId?: string;
  organizationId?: string;
  taskId: string;
  roleKey?: string;
  riskLevel?: string;
  title?: string;
  instruction?: string;
  actionDescription?: string;
  status: string;
  createdAt?: string;
}

const RAW_API_URL =
  typeof process !== 'undefined' ? (process.env.NEXT_PUBLIC_API_URL || '').trim() : '';

export function getApiBaseUrl(): string {
  if (RAW_API_URL === 'SAME_ORIGIN' || RAW_API_URL === '/') {
    return '';
  }

  const normalizedEnvUrl = RAW_API_URL.replace(/\/+$/, '');
  const isEnvLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedEnvUrl);

  if (normalizedEnvUrl && !isEnvLocalhost) {
    return normalizedEnvUrl;
  }

  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname } = window.location;
    const isBrowserLocal = hostname === 'localhost' || hostname === '127.0.0.1';
    if (!isBrowserLocal) {
      if (hostname.startsWith('app.')) {
        return `${protocol}//${hostname.replace(/^app\./, 'api.')}`;
      }
      return '';
    }
  }

  return normalizedEnvUrl || 'http://localhost:4000';
}

const TOKEN_STORAGE_KEY = 'ai_employee_api_token';

function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function fetchJson<T>(path: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const token = getStoredToken();
  try {
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers || {})
      }
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
  }
}

export const apiClient = {
  get baseUrl(): string { return getApiBaseUrl(); },
  getToken: getStoredToken,
  setToken: (token: string) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    }
  },
  clearToken: () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  },
  getHealth: () => fetchJson<ApiHealthResponse>('/api/v1/health'),
  getCatalogIntegrity: () => fetchJson<ApiCatalogIntegrityResponse>('/api/v1/catalog/integrity'),
  getSsoConfig: () => fetchJson<ApiSsoConfig>('/api/v1/auth/sso/config'),
  issueLocalTestToken: async (payload: {
    tenantId: string;
    userId: string;
    roles?: string[];
    permissions?: string[];
  }) => {
    const res = await fetchJson<{ token: string; token_type: string; expires_in: number }>('/api/v1/auth/test-token', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.token) apiClient.setToken(res.token);
    return res;
  },
  listChatMessages: (roleKey?: string) =>
    fetchJson<{ count: number; messages: ApiChatMessageRecord[] }>(
      `/api/v1/chat/messages${roleKey ? `?roleKey=${encodeURIComponent(roleKey)}` : ''}`
    ),
  ssoExchange: async (idToken: string, provider: 'google' | 'oidc' = 'google') => {
    const res = await fetchJson<{ token: string; user: ApiUserProfile }>('/api/v1/auth/sso/exchange', {
      method: 'POST',
      body: JSON.stringify({ idToken, provider })
    });
    if (res.token) apiClient.setToken(res.token);
    return res;
  },
  getMe: () => fetchJson<ApiUserProfile>('/api/v1/auth/me'),
  listCompanies: () => fetchJson<{ count: number; companies: ApiCompanyRecord[] }>('/api/v1/companies'),
  createCompany: (payload: Record<string, unknown>) =>
    fetchJson<ApiCompanyRecord>('/api/v1/companies', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listCompanyInstances: (companyId: string) =>
    fetchJson<{ count: number; instances: ApiCompanyInstanceRecord[] }>(
      `/api/v1/companies/${encodeURIComponent(companyId)}/instances`
    ),
  hireEmployee: (companyId: string, payload: { catalogEmployeeId?: number; roleKey?: string; departmentId?: string; planId?: string; customName?: string }) =>
    fetchJson<ApiCompanyInstanceRecord>(`/api/v1/companies/${encodeURIComponent(companyId)}/hire`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listHiredEmployees: () =>
    fetchJson<{ count: number; instances: ApiCompanyInstanceRecord[] }>('/api/v1/hired-employees'),
  hireEmployeePersistent: (payload: { roleKey?: string; catalogEmployeeId?: number; companyId?: string; planId?: string; customName?: string }) =>
    fetchJson<ApiCompanyInstanceRecord>('/api/v1/hired-employees', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  renameHiredEmployee: (instanceId: string, customName: string | null) =>
    fetchJson<ApiCompanyInstanceRecord>(`/api/v1/hired-employees/${encodeURIComponent(instanceId)}/name`, {
      method: 'PUT',
      body: JSON.stringify({ customName })
    }),
  updateHiredEmployeeStatus: (instanceId: string, status: 'ACTIVE' | 'PAUSED') =>
    fetchJson<ApiCompanyInstanceRecord>(`/api/v1/hired-employees/${encodeURIComponent(instanceId)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    }),
  removeHiredEmployee: (instanceId: string) =>
    fetchJson<{ deleted?: boolean; instanceId?: string }>(`/api/v1/hired-employees/${encodeURIComponent(instanceId)}`, {
      method: 'DELETE'
    }),
  listKnowledgeSources: () =>
    fetchJson<{ count: number; sources: ApiKnowledgeSourceRecord[] }>('/api/v1/knowledge/sources'),
  createKnowledgeSource: (payload: {
    title: string;
    category: string;
    scope: string;
    content?: string;
    version?: string;
    effectiveDate?: string;
    expiresAt?: string | null;
    jurisdiction?: string;
    sourceRef?: string;
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
  }) =>
    fetchJson<ApiKnowledgeSourceRecord>('/api/v1/knowledge/sources', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateKnowledgeSourceStatus: (id: string, status: 'Publicada' | 'Revogada' | 'Em Revisão') =>
    fetchJson<ApiKnowledgeSourceRecord>(`/api/v1/knowledge/sources/${encodeURIComponent(id)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    }),
  getEmployeeEvaluation: (roleKey: string) =>
    fetchJson<ApiEmployeeEvaluationResponse>(`/api/v1/employees/${encodeURIComponent(roleKey)}/evaluation`),
  listEmployees: (query?: { department?: string; search?: string; risk?: string }) => {
    const params = new URLSearchParams();
    if (query?.department) params.set('department', query.department);
    if (query?.search) params.set('search', query.search);
    if (query?.risk) params.set('risk', query.risk);
    const qs = params.toString();
    return fetchJson<{ count: number; departments: string[]; employees: Array<Record<string, unknown>> }>(
      `/api/v1/employees${qs ? `?${qs}` : ''}`
    );
  },
  listTasks: () => fetchJson<{ count: number; tasks: ApiTaskRecord[] }>('/api/v1/tasks'),
  getCompanyBranding: () => fetchJson<ApiCompanyBranding>('/api/v1/company/branding'),
  updateCompanyBranding: (payload: Omit<ApiCompanyBranding, 'tenantId' | 'updatedAt' | 'logoMimeType'>) =>
    fetchJson<ApiCompanyBranding>('/api/v1/company/branding', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  exportTaskFile: async (taskId: string, format: 'pdf' | 'xlsx' | 'docx' | 'txt') => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/tasks/${encodeURIComponent(taskId)}/export?format=${encodeURIComponent(format)}`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || `resultado_${taskId}.${format}`;
    const sha256 = res.headers.get('X-Export-Sha256') || '';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { fileName, sha256, sizeBytes: blob.size };
  },
  getTaskPreview: (taskId: string) =>
    fetchJson<ApiDocumentPreviewResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/preview`),
  reviseTaskDocument: (
    taskId: string,
    payload: {
      revisionInstruction: string;
      sectionTitle?: string;
      approvalId?: string;
      enableWebSearch?: boolean;
    }
  ) =>
    fetchJson<ApiDocumentReviseResponse>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/revise`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      120000
    ),
  fetchTaskPdfBlobUrl: async (taskId: string) => {
    const token = getStoredToken();
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/tasks/${encodeURIComponent(taskId)}/export?format=pdf&inline=1`,
      {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      }
    );
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || `documento_${taskId}.pdf`;
    const sha256 = res.headers.get('X-Export-Sha256') || '';
    const blobUrl = URL.createObjectURL(blob);
    return { blobUrl, fileName, sha256, sizeBytes: blob.size };
  },
  uploadDocument: (payload: { name: string; mimeType?: string; base64Data?: string; content?: string }) =>
    fetchJson<ApiUploadedDocumentRecord>('/api/v1/documents/upload', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listDocuments: () =>
    fetchJson<{ count: number; documents: ApiUploadedDocumentRecord[] }>('/api/v1/documents'),
  calculateEngineeringBoq: (payload: {
    projectName: string;
    contractRef?: string;
    contractorName?: string;
    location?: string;
    currency?: string;
    measurementNumber?: number;
    measurementPeriod?: string;
    vatRate?: number;
    retentionRate?: number;
    advanceRecoveryRate?: number;
    items: ApiBoqLineItemInput[];
  }) =>
    fetchJson<ApiEngineeringBoqRecord>('/api/v1/engineering/boq/calculate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listEngineeringBoqs: () =>
    fetchJson<{ count: number; boqs: ApiEngineeringBoqRecord[] }>('/api/v1/engineering/boq'),
  exportEngineeringBoq: async (boqId: string, format: 'xlsx' | 'pdf' | 'docx' | 'txt') => {
    const token = getStoredToken();
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/engineering/boq/${encodeURIComponent(boqId)}/export?format=${encodeURIComponent(format)}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || `auto_medicao_${boqId}.${format}`;
    const sha256 = res.headers.get('X-Export-Sha256') || '';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { fileName, sha256, sizeBytes: blob.size };
  },
  getEngineeringBoqPreview: (boqId: string) =>
    fetchJson<ApiDocumentPreviewResponse>(`/api/v1/engineering/boq/${encodeURIComponent(boqId)}/preview`),
  fetchEngineeringBoqPdfBlobUrl: async (boqId: string) => {
    const token = getStoredToken();
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/engineering/boq/${encodeURIComponent(boqId)}/export?format=pdf&inline=1`,
      {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      }
    );
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || `auto_medicao_${boqId}.pdf`;
    const sha256 = res.headers.get('X-Export-Sha256') || '';
    const blobUrl = URL.createObjectURL(blob);
    return { blobUrl, fileName, sha256, sizeBytes: blob.size };
  },
  listDocumentTemplates: () =>
    fetchJson<{ count: number; templates: ApiComplexDocumentTemplate[] }>('/api/v1/documents/templates'),
  getComplexDocumentProgress: (progressId: string) =>
    fetchJson<ApiComplexDocumentProgress>(
      `/api/v1/complex-documents/progress/${encodeURIComponent(progressId)}`,
      undefined,
      5000
    ),
  executeComplexDocument: (
    roleKey: string,
    payload: {
      title?: string;
      instruction: string;
      templateKey?: string;
      sections?: string[];
      maxSections?: number;
      outputFormat?: string;
      approvalId?: string;
      progressId?: string;
      asyncMode?: boolean;
      depthMode?: 'STANDARD' | 'LONG_FORM';
      delivery?: ApiDeliveryTarget;
      attachments?: ApiTaskAttachment[];
      documentIds?: string[];
      enableWebSearch?: boolean;
    }
  ) =>
    fetchJson<ApiExecuteEmployeeResponse>(
      `/api/v1/employees/${encodeURIComponent(roleKey)}/complex-document`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      120000
    ),
  getDeliveryChannelsStatus: () => fetchJson<ApiDeliveryChannelsStatus>('/api/v1/delivery/channels'),
  deliverTaskResult: (taskId: string, payload: ApiDeliveryTarget) =>
    fetchJson<{ taskId: string; deliveries: ApiDeliveryReceipt[]; channelsStatus: ApiDeliveryChannelsStatus }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/deliver`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),
  listTaskDeliveries: (taskId: string) =>
    fetchJson<{ taskId: string; count: number; deliveries: ApiDeliveryReceipt[] }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/deliveries`
    ),
  submitTaskFeedback: (taskId: string, payload: { rating: 'APPROVED' | 'REVISION_REQUESTED'; comment?: string }) =>
    fetchJson<ApiTaskFeedbackRecord>(`/api/v1/tasks/${encodeURIComponent(taskId)}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listTaskFeedback: (taskId: string) =>
    fetchJson<{ taskId: string; count: number; feedback: ApiTaskFeedbackRecord[] }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/feedback`
    ),
  getMultimodalChannelsStatus: () =>
    fetchJson<ApiMultimodalChannelsStatus>('/api/v1/intake/channels'),
  listMultimodalIntakes: () =>
    fetchJson<{ count: number; intakes: ApiMultimodalIntakeRecord[] }>('/api/v1/intake/history'),
  submitMultimodalIntake: (payload: {
    channel: ApiIntakeChannel;
    roleKey?: string;
    title?: string;
    transcript?: string;
    callerPhone?: string;
    returnViaWhatsapp?: boolean;
    delivery?: ApiDeliveryTarget;
    media?: ApiMultimodalMediaInput;
    approvalId?: string;
  }) =>
    fetchJson<ApiMultimodalIntakeResponse>('/api/v1/intake/multimodal', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getTelephonyStatus: () =>
    fetchJson<ApiTelephonyStatus>('/api/v1/telephony/status'),
  listPhoneCalls: () =>
    fetchJson<{ count: number; calls: ApiPhoneCallRecord[] }>('/api/v1/telephony/calls'),
  startPhoneCall: (payload: { direction?: 'INBOUND' | 'OUTBOUND' | 'BROWSER_VOICE'; clientPhone?: string; roleKey?: string }) =>
    fetchJson<ApiPhoneCallRecord>('/api/v1/telephony/calls/start', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  sendPhoneCallTurn: (callId: string, payload: { clientText: string; roleKey?: string; returnViaWhatsapp?: boolean }) =>
    fetchJson<{
      httpStatus: 200 | 202;
      call: ApiPhoneCallRecord;
      replyText: string;
      status: 'COMPLETED' | 'PENDING_HUMAN_APPROVAL';
      taskId: string;
      approvalId?: string;
    }>(`/api/v1/telephony/calls/${encodeURIComponent(callId)}/turn`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  endPhoneCall: (callId: string) =>
    fetchJson<ApiPhoneCallRecord>(`/api/v1/telephony/calls/${encodeURIComponent(callId)}/end`, {
      method: 'POST'
    }),
  initiateOutboundCall: (payload: {
    toPhone: string;
    roleKey?: string;
    message: string;
    taskId?: string;
    allowClientReply?: boolean;
  }) =>
    fetchJson<ApiPhoneCallRecord>('/api/v1/telephony/calls/outbound', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  executeEmployee: (
    roleKey: string,
    payload: {
      title?: string;
      instruction: string;
      approvalId?: string;
      delivery?: ApiDeliveryTarget;
      attachments?: ApiTaskAttachment[];
      documentIds?: string[];
      revisionOfTaskId?: string;
      outputFormat?: string;
      enableWebSearch?: boolean;
    }
  ) =>
    fetchJson<ApiExecuteEmployeeResponse>(`/api/v1/employees/${encodeURIComponent(roleKey)}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listApprovals: () => fetchJson<{ count: number; approvals: ApiApprovalItem[] }>('/api/v1/approvals'),
  decideApproval: (id: string, decision: 'APPROVED' | 'REJECTED' | 'CANCELLED') =>
    fetchJson<ApiApprovalItem>(`/api/v1/approvals/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision })
    }),
  listErpConnectors: () => fetchJson<{ count: number; connectors: ApiErpConnector[] }>('/api/v1/connectors/erp'),
  listAuditEvents: () => fetchJson<{ count: number; events: ApiAuditEvent[] }>('/api/v1/audit/events'),
  getMetrics: () => fetchJson<Record<string, unknown>>('/api/v1/metrics'),
  listInvoices: () => fetchJson<{ count: number; invoices: ApiBillingInvoice[] }>('/api/v1/billing/invoices'),
  createInvoice: (payload: { planId: string; amount: number; currency: string; jurisdiction?: string; regime?: string }) =>
    fetchJson<ApiBillingInvoice>('/api/v1/billing/invoices', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getInvoice: (id: string) => fetchJson<ApiBillingInvoice>(`/api/v1/billing/invoices/${encodeURIComponent(id)}`),
  createReferencePayment: (payload: { invoiceId: string; entityCode?: string; validityHours?: number }) =>
    fetchJson<ApiReferencePayment>('/api/v1/billing/reference', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  createBankTransfer: (payload: { invoiceId: string }) =>
    fetchJson<ApiBankTransferInstruction>('/api/v1/billing/bank-transfer', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  submitBankTransferProof: (payload: {
    invoiceId: string;
    bankTransactionRef: string;
    amountPaid: number;
    currency: string;
    receiptHashSha256: string;
  }) =>
    fetchJson<Record<string, unknown>>('/api/v1/billing/bank-transfer/proof', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  reconcileBankTransfer: (payload: {
    invoiceId: string;
    bankStatementRef: string;
    approved: boolean;
    rejectionReason?: string;
  }) =>
    fetchJson<Record<string, unknown>>('/api/v1/billing/bank-transfer/reconcile', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  createCheckoutSession: (payload: { planId: string; amount: number; currency: string; customerEmail?: string }) =>
    fetchJson<Record<string, unknown>>('/api/v1/billing/checkout', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getQueueStatus: () => fetchJson<Record<string, unknown>>('/api/v1/queue/status'),
  getQueueDlq: () => fetchJson<{ count: number; dlq: Array<Record<string, unknown>> }>('/api/v1/queue/dlq'),
  scanSecurity: (input: string) =>
    fetchJson<Record<string, unknown>>('/api/v1/security/scan', {
      method: 'POST',
      body: JSON.stringify({ input })
    }),
  getThreatReport: () => fetchJson<Record<string, unknown>>('/api/v1/security/threat-report'),
  getReleaseReadinessAudit: () => fetchJson<Record<string, unknown>>('/api/v1/release-readiness/audit'),
  getEmvtcsSummary: () => fetchJson<Record<string, unknown>>('/api/v1/emvtcs/summary'),
  getEptowdsSummary: () => fetchJson<Record<string, unknown>>('/api/v1/eptowds/summary'),
  getApcatosSummary: () => fetchJson<Record<string, unknown>>('/api/v1/apcatos/summary'),

  // ===== Pilar 1: Monitor de Fontes Públicas Oficiais & Validador AGT/INSS =====
  listRegulatorySources: () =>
    fetchJson<{
      count: number;
      sources: Array<{
        key: string;
        name: string;
        url: string;
        category: string;
        roleKey: string;
        jurisdiction: string;
        description: string;
        lastCheck: Record<string, unknown> | null;
      }>;
      alerts: Array<Record<string, unknown>>;
      officialConnectors: Array<Record<string, unknown>>;
    }>('/api/v1/regulatory/sources'),
  syncRegulatorySources: (payload?: { sourceKey?: string; indexIntoKnowledge?: boolean; timeoutMs?: number }) =>
    fetchJson<{
      syncedAt: string;
      count: number;
      changedCount: number;
      unreachableCount: number;
      results: Array<Record<string, unknown>>;
    }>('/api/v1/regulatory/sources/sync', {
      method: 'POST',
      body: JSON.stringify(payload || {})
    }, 30000),
  indexPublicBulletin: (payload: { sourceKey: string; title: string; content: string; sourceRef?: string; effectiveDate?: string }) =>
    fetchJson<{ knowledgeId: string; hash: string; sourceKey: string }>('/api/v1/regulatory/bulletins', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  validateFiscalPackage: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/fiscal/validate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listFiscalValidations: () =>
    fetchJson<{ count: number; validations: Array<Record<string, unknown>> }>('/api/v1/fiscal/validations'),
  getFiscalValidationPreview: (id: string) =>
    fetchJson<ApiDocumentPreviewResponse>(`/api/v1/fiscal/validations/${encodeURIComponent(id)}/preview`),
  exportFiscalValidation: async (id: string, format: 'xlsx' | 'pdf' | 'docx' | 'txt') => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/fiscal/validations/${encodeURIComponent(id)}/export?format=${encodeURIComponent(format)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || `validacao_${id}.${format}`;
    const sha256 = res.headers.get('X-Export-Sha256') || '';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { fileName, sha256, sizeBytes: blob.size };
  },
  fetchFiscalValidationPdfBlobUrl: async (id: string) => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/fiscal/validations/${encodeURIComponent(id)}/export?format=pdf&inline=1`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/i);
    return { blobUrl: URL.createObjectURL(blob), fileName: match?.[1] || `validacao_${id}.pdf`, sha256: res.headers.get('X-Export-Sha256') || '', sizeBytes: blob.size };
  },

  // ===== Pilar 2: Engenharia Nível 2 (DXF/IFC, CPU/BDI, Cronograma Gantt & SVG) =====
  parseCadBimFile: (payload: { fileName: string; content?: string; base64Data?: string }) =>
    fetchJson<Record<string, unknown>>('/api/v1/engineering/cad-bim/parse', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listEngineeringCpus: () =>
    fetchJson<{ count: number; customCount: number; cpus: Array<Record<string, unknown>> }>('/api/v1/engineering/cpu'),
  saveEngineeringCpu: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/engineering/cpu', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  deleteEngineeringCpu: (cpuId: string) =>
    fetchJson<{ deleted: boolean; cpuId: string }>(`/api/v1/engineering/cpu/${encodeURIComponent(cpuId)}`, {
      method: 'DELETE'
    }),
  calculateEngineeringSchedule: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/engineering/schedule/calculate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listEngineeringSchedules: () =>
    fetchJson<{ count: number; schedules: Array<Record<string, unknown>> }>('/api/v1/engineering/schedule'),
  getEngineeringSchedulePreview: (scheduleId: string) =>
    fetchJson<ApiDocumentPreviewResponse>(`/api/v1/engineering/schedule/${encodeURIComponent(scheduleId)}/preview`),
  exportEngineeringSchedule: async (scheduleId: string, format: 'xlsx' | 'pdf' | 'docx' | 'txt' | 'svg_gantt' | 'svg_curves') => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/engineering/schedule/${encodeURIComponent(scheduleId)}/export?format=${encodeURIComponent(format)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/i);
    const ext = format.startsWith('svg_') ? 'svg' : format;
    const fileName = match?.[1] || `cronograma_${scheduleId}.${ext}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { fileName, sha256: res.headers.get('X-Export-Sha256') || '', sizeBytes: blob.size };
  },
  fetchEngineeringSchedulePdfBlobUrl: async (scheduleId: string) => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/engineering/schedule/${encodeURIComponent(scheduleId)}/export?format=pdf&inline=1`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/i);
    return { blobUrl: URL.createObjectURL(blob), fileName: match?.[1] || `cronograma_${scheduleId}.pdf`, sha256: res.headers.get('X-Export-Sha256') || '', sizeBytes: blob.size };
  },

  // ===== Pilar 3: Estudo de Viabilidade (EVEF Determinístico) =====
  calculateFeasibilityStudy: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/feasibility/calculate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listFeasibilityStudies: () =>
    fetchJson<{ count: number; studies: Array<Record<string, unknown>> }>('/api/v1/feasibility'),
  getFeasibilityStudyPreview: (studyId: string) =>
    fetchJson<ApiDocumentPreviewResponse>(`/api/v1/feasibility/${encodeURIComponent(studyId)}/preview`),
  exportFeasibilityStudy: async (studyId: string, format: 'xlsx' | 'pdf' | 'docx' | 'txt') => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/feasibility/${encodeURIComponent(studyId)}/export?format=${encodeURIComponent(format)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || `estudo_viabilidade_${studyId}.${format}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { fileName, sha256: res.headers.get('X-Export-Sha256') || '', sizeBytes: blob.size };
  },
  fetchFeasibilityStudyPdfBlobUrl: async (studyId: string) => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/feasibility/${encodeURIComponent(studyId)}/export?format=pdf&inline=1`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/i);
    return { blobUrl: URL.createObjectURL(blob), fileName: match?.[1] || `estudo_viabilidade_${studyId}.pdf`, sha256: res.headers.get('X-Export-Sha256') || '', sizeBytes: blob.size };
  },
  generateFeasibilityNarrativeReport: (studyId: string, payload?: { roleKey?: string; enableWebSearch?: boolean }) =>
    fetchJson<ApiExecuteEmployeeResponse>(`/api/v1/feasibility/${encodeURIComponent(studyId)}/generate-report`, {
      method: 'POST',
      body: JSON.stringify(payload || {})
    }, 120000),
  getEmployeesCatalogAudit: () =>
    fetchJson<Record<string, unknown>>('/api/v1/employees/audit/catalog'),
  getEmployeePlaybook: (roleKey: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/employees/${encodeURIComponent(roleKey)}/playbook`),

  // ===== Produção Multi-Utilizador, Convites RBAC =====
  registerAccount: async (payload: { email: string; password: string; fullName: string; companyName: string }) => {
    const res = await fetchJson<{ token: string; user: ApiUserProfile; company?: { companyId: string; tenantId: string; name: string } }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.token) apiClient.setToken(res.token);
    return res;
  },
  loginWithPassword: async (payload: { email: string; password: string }) => {
    const res = await fetchJson<{ token: string; user: ApiUserProfile }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.token) apiClient.setToken(res.token);
    return res;
  },
  acceptTeamInvite: async (payload: { inviteCode: string; password: string; fullName: string }) => {
    const res = await fetchJson<{ token: string; user: ApiUserProfile }>('/api/v1/auth/accept-invite', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.token) apiClient.setToken(res.token);
    return res;
  },
  listTeamMembers: () =>
    fetchJson<{
      tenantId: string;
      membersCount: number;
      invitesCount: number;
      members: Array<{ user_id: string; email: string; fullName: string; roles: string[]; status: string; lastLoginAt?: string | null }>;
      invites: Array<{ id: string; email: string; role: string; inviteCode: string; status: string; expiresAt: string; createdAt: string }>;
    }>('/api/v1/team/members'),
  createTeamInvite: (payload: { email: string; role: 'ADMIN' | 'APPROVER' | 'OPERATOR' | 'AUDITOR' }) =>
    fetchJson<{ id: string; email: string; role: string; inviteCode: string; status: string; expiresAt: string }>('/api/v1/team/invites', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateTeamMemberRole: (userId: string, payload: { role?: string; status?: 'ACTIVE' | 'SUSPENDED' }) =>
    fetchJson<{ user_id: string; roles: string[]; status: string }>(`/api/v1/team/members/${encodeURIComponent(userId)}/role`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  // ===== Pacotes Sectoriais, Pack Angola/CPLP & Demo 60s =====
  listSectorPacks: () =>
    fetchJson<{
      count: number;
      packs: Array<{
        id: string;
        name: string;
        shortName: string;
        sector: string;
        description: string;
        idealFor: string;
        estimatedMonthlyHoursSaved: number;
        recommendedTier: string;
        accentColor: string;
        badge: string;
        roleKeys: string[];
        totalRoles: number;
        hiredCount: number;
        fullyActivated: boolean;
        roles: Array<{ roleKey: string; displayName: string; department: string; riskLevel: string; approvalPolicy: string; hired: boolean }>;
      }>;
      angolaKnowledgePack: { totalDocs: number; seededDocs: number; fullySeeded: boolean };
    }>('/api/v1/packs'),
  activateSectorPack: (packId: string, payload?: { companyId?: string; seedKnowledge?: boolean }) =>
    fetchJson<{ packId: string; packName: string; hiredCount: number; alreadyHiredCount: number; knowledgePack?: { createdCount: number } }>(`/api/v1/packs/${encodeURIComponent(packId)}/activate`, {
      method: 'POST',
      body: JSON.stringify(payload || {})
    }),
  seedAngolaKnowledgePack: () =>
    fetchJson<{ totalInPack: number; createdCount: number; skippedCount: number }>('/api/v1/packs/knowledge/angola-cplp/seed', {
      method: 'POST'
    }),
  seedDemoShowcase: () =>
    fetchJson<{ companyId: string; companyName: string; hiredCount: number; knowledgeSeededCount: number; demoTasksCreated: number; primaryDemoTaskId: string; demoTaskIds: string[] }>('/api/v1/demo/seed-showcase', {
      method: 'POST'
    }),

  // ===== Rotinas Agendadas =====
  listRoutines: () =>
    fetchJson<{
      count: number;
      routines: Array<{
        id: string;
        title: string;
        roleKey: string;
        displayName: string;
        department: string;
        instruction: string;
        cadence: 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY';
        hourUtc: number;
        minuteUtc: number;
        dayOfWeek?: number | null;
        dayOfMonth?: number | null;
        outputFormat: 'PDF' | 'DOCX' | 'XLSX' | 'TXT';
        deliveryChannel?: 'IN_APP' | 'EMAIL' | 'WHATSAPP';
        deliveryRecipient?: string | null;
        active: boolean;
        nextRunAt: string;
        lastRunAt?: string | null;
        lastTaskId?: string | null;
        lastStatus?: string | null;
        runCount: number;
      }>;
      runs: Array<{
        id: string;
        routineId: string;
        title: string;
        roleKey: string;
        triggerType: string;
        status: string;
        taskId?: string | null;
        approvalId?: string | null;
        provider?: string | null;
        executedAt: string;
      }>;
    }>('/api/v1/routines'),
  createRoutine: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/routines', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateRoutine: (id: string, payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>(`/api/v1/routines/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteRoutine: (id: string) =>
    fetchJson<{ deleted: boolean; id: string }>(`/api/v1/routines/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  runRoutineNow: (id: string) =>
    fetchJson<{ id: string; status: string; taskId?: string | null; approvalId?: string | null; error?: string | null }>(`/api/v1/routines/${encodeURIComponent(id)}/run-now`, {
      method: 'POST'
    }, 90000),

  // ===== Dashboard de ROI Real =====
  getRoiAnalytics: () =>
    fetchJson<{
      tenantId: string;
      generatedAt: string;
      fxRateUsdAoa: number;
      tasksTotal: number;
      tasksCompleted: number;
      liveGeminiTasks: number;
      hiredEmployees: number;
      pendingApprovals: number;
      approvedApprovals: number;
      activeRoutines: number;
      knowledgeSources: number;
      totalTokens: number;
      totalLlmCostUsd: number;
      totalLlmCostAoa: number;
      estimatedHumanHoursSaved: number;
      equivalentHumanCostUsd: number;
      equivalentHumanCostAoa: number;
      netSavingsUsd: number;
      netSavingsAoa: number;
      savingsPercent: number;
      roiMultiple: number;
      avgLatencyMs: number;
      topEmployees: Array<{ roleKey: string; displayName: string; department: string; tasks: number; hoursSaved: number; costUsd: number }>;
      topDepartments: Array<{ department: string; tasks: number; hoursSaved: number; costUsd: number }>;
      providerBreakdown: Array<{ provider: string; count: number; costUsd: number; tokens: number }>;
    }>('/api/v1/analytics/roi'),

  // ===== White-Label Parceiros (B2B2B) =====
  getWhiteLabelConfig: () =>
    fetchJson<{
      configured: boolean;
      config: {
        tenantId: string;
        brandName: string;
        tagline: string;
        customDomain: string;
        primaryColor: string;
        accentColor: string;
        logoBase64: string | null;
        logoMimeType: string | null;
        supportEmail: string;
        hidePlatformWatermark: boolean;
        partnerTier: string;
      };
    }>('/api/v1/whitelabel/config'),
  saveWhiteLabelConfig: (payload: Record<string, unknown>) =>
    fetchJson<{ configured: boolean; config: Record<string, unknown> }>('/api/v1/whitelabel/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  // ===== AE-01.1 Centro de Controlo e Segurança =====
  getSecurityControlOverview: () =>
    fetchJson<{
      available: boolean;
      storageMode: string;
      tenantId: string;
      indicators: {
        activeEmployees: number;
        suspendedEmployees: number;
        pendingApprovals: number;
        expiredApprovals: number;
        authorizedOperations: number;
        rejectedOperations: number;
        blockedOperations: number;
        executingOperations: number;
        reconciliationOperations: number;
        reservedDayCentimos: string;
        reservedDayFormatted: string;
        usedDayCentimos: string;
        usedDayFormatted: string;
        remainingDayCentimos: string | null;
        remainingDayFormatted: string;
        criticalAlerts: number;
      };
      approvalsByStatus: Record<string, number>;
      executionsByStatus: Record<string, number>;
      policyOutcomes: Record<string, number>;
      activeSuspensions: Array<Record<string, unknown>>;
      limitsCount: number;
    }>('/api/v1/security-control/overview'),
  listSecurityApprovals: (params?: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') qs.set(k, String(v));
      }
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{ total: number; page: number; pageSize: number; items: Array<Record<string, unknown>> }>(
      `/api/v1/security-control/approvals${suffix}`
    );
  },
  createSecurityApproval: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/security-control/approvals', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  decideSecurityApproval: (id: string, payload: { action: string; note?: string; forwardedTo?: string }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/security-control/approvals/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getSecurityApprovalDetail: (id: string) =>
    fetchJson<{ request: Record<string, unknown>; decisions: Array<Record<string, unknown>>; events: Array<Record<string, unknown>> }>(
      `/api/v1/security-control/approvals/${encodeURIComponent(id)}`
    ),
  executeSecurityApproval: (id: string, payload?: Record<string, unknown>) =>
    fetchJson<{ replayed: boolean; execution: Record<string, unknown> }>(
      `/api/v1/security-control/approvals/${encodeURIComponent(id)}/execute`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {})
      }
    ),
  listFinancialLimits: () =>
    fetchJson<{ count: number; limits: Array<Record<string, unknown>> }>('/api/v1/security-control/financial-limits'),
  saveFinancialLimit: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/security-control/financial-limits', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  suspendFinancialLimit: (id: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/security-control/financial-limits/${encodeURIComponent(id)}/suspend`, {
      method: 'POST'
    }),
  listEmergencySuspensions: (includeHistory = true) =>
    fetchJson<{ count: number; suspensions: Array<Record<string, unknown>> }>(
      `/api/v1/security-control/suspensions?includeHistory=${includeHistory ? 'true' : 'false'}`
    ),
  createEmergencySuspension: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/security-control/suspensions', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  requestSuspensionReactivation: (id: string, reason: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/security-control/suspensions/${encodeURIComponent(id)}/request-reactivation`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),
  reactivateSuspension: (id: string, reason?: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/security-control/suspensions/${encodeURIComponent(id)}/reactivate`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),
  getAutonomyConfig: () =>
    fetchJson<{
      definitions: Record<string, { level: string; labelPt: string; descriptionPt: string }>;
      configuredOverrides: Array<Record<string, unknown>>;
      catalogSummary: { total: number; apNoneCount: number; humanRequiredCount: number; restrictedApNoneCount: number };
    }>('/api/v1/security-control/autonomy'),
  saveAutonomyConfig: (payload: { roleKey: string; autonomyLevel: string; reason: string }) =>
    fetchJson<Record<string, unknown>>('/api/v1/security-control/autonomy', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  listSecurityExecutions: (status?: string) =>
    fetchJson<{ count: number; executions: Array<Record<string, unknown>> }>(
      `/api/v1/security-control/executions${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),
  listSecurityAudit: () =>
    fetchJson<{ count: number; events: Array<Record<string, unknown>> }>('/api/v1/security-control/audit'),
  listSecurityDelegations: () =>
    fetchJson<{ count: number; delegations: Array<Record<string, unknown>> }>('/api/v1/security-control/delegations'),
  createSecurityDelegation: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/security-control/delegations', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listFxPolicies: () =>
    fetchJson<{ count: number; policies: Array<Record<string, unknown>> }>('/api/v1/security-control/fx-policies'),
  createFxPolicy: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/security-control/fx-policies', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  reconcileSecurityExecution: (id: string, payload?: { resolution?: string; note?: string }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/security-control/executions/${encodeURIComponent(id)}/reconcile`, {
      method: 'POST',
      body: JSON.stringify(payload || { resolution: 'CONFIRM_EXECUTED' })
    }),
  listMyCompanies: () =>
    fetchJson<{
      activeTenantId: string | null;
      companies: Array<{ membershipId: string | null; tenantId: string; legalName: string; tradeName?: string; role: string; permissions: string[]; status: string }>;
    }>('/api/v1/auth/companies'),
  switchCompany: async (tenantId: string) => {
    const res = await fetchJson<{
      token: string;
      user: ApiUserProfile;
      company: { tenantId: string; legalName: string; tradeName?: string };
    }>('/api/v1/auth/switch-company', {
      method: 'POST',
      body: JSON.stringify({ tenantId })
    });
    if (res.token) apiClient.setToken(res.token);
    return res;
  },
  getDataAdminOverview: () => fetchJson<Record<string, unknown>>('/api/v1/data-admin/overview'),
  listDataAdminBackups: () => fetchJson<{ count: number; backups: Array<Record<string, unknown>> }>('/api/v1/data-admin/backups'),
  runDataAdminBackup: () =>
    fetchJson<{ backupId: string; status: string; durationMs: number; sizeBytes: number }>('/api/v1/data-admin/backups/run', {
      method: 'POST'
    }),
  verifyDataAdminBackup: (id: string) =>
    fetchJson<{ status: string; documentsPresentAndValid: number; documentsExpected: number }>(
      `/api/v1/data-admin/backups/${encodeURIComponent(id)}/verify`,
      { method: 'POST' }
    ),
  listDataAdminRestores: () => fetchJson<{ count: number; restores: Array<Record<string, unknown>> }>('/api/v1/data-admin/restores'),
  getDataAdminMigrations: () =>
    fetchJson<{ migrations: Array<Record<string, unknown>>; reconciliations: Array<Record<string, unknown>> }>('/api/v1/data-admin/migrations'),
  updateDataAdminRetention: (payload: Record<string, unknown>) =>
    fetchJson<{ policy: Record<string, unknown> }>('/api/v1/data-admin/retention', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  listDataAdminSchedules: () =>
    fetchJson<{ schedules: Array<Record<string, unknown>>; runs: Array<Record<string, unknown>> }>('/api/v1/data-admin/schedules'),
  getCompetenciesOverview: () =>
    fetchJson<{
      profileSchemaVersion: string;
      maturityEngineVersion?: string;
      maturitySource?: string;
      totalProfiles: number;
      totalDepartments: number;
      completeProfiles?: number;
      specializedProfiles: number;
      genericProfiles?: number;
      functionalProfiles?: number;
      validatedProfiles?: number;
      operationalProfiles?: number;
      incompleteProfiles: number;
      priority15Count: number;
      totalProcedures: number;
      withDeterministicEngine: number;
      withLimitations: number;
      evaluatedProfessionally: number;
      notEvaluated: number;
      dbEvaluationsCount: number;
      tenantCustomizationsCount: number;
      trainingNeedsOpen: number;
      byMaturity: Record<string, number>;
      scenarios?: {
        prepared: number;
        uniqueExecuted: number;
        attemptsTotal: number;
        approved: number;
        failed: number;
        pending: number;
        passRateEvaluatedOnlyPct: number | null;
      };
      overlapPairsDetected: number;
      knowledgeRulesCount: number;
      realAiEvaluatedCount: number;
      humanCertifiedCount: number;
      statusNoticePt: string;
    }>('/api/v1/competencies/overview'),
  listCompetenciesCatalog: (params?: {
    q?: string;
    department?: string;
    competency?: string;
    sector?: string;
    specialty?: string;
    workType?: string;
    document?: string;
    tool?: string;
    maturityLevel?: string;
    evaluationState?: string;
    executionType?: string;
    toolDependency?: string;
    requiresHumanReview?: boolean;
    hasCriticalFailure?: boolean;
    priorityOnly?: boolean;
    page?: number;
    pageSize?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.department) qs.set('department', params.department);
    if (params?.competency) qs.set('competency', params.competency);
    if (params?.sector) qs.set('sector', params.sector);
    if (params?.specialty) qs.set('specialty', params.specialty);
    if (params?.workType) qs.set('workType', params.workType);
    if (params?.document) qs.set('document', params.document);
    if (params?.tool) qs.set('tool', params.tool);
    if (params?.maturityLevel) qs.set('maturityLevel', params.maturityLevel);
    if (params?.evaluationState) qs.set('evaluationState', params.evaluationState);
    if (params?.executionType) qs.set('executionType', params.executionType);
    if (params?.toolDependency) qs.set('toolDependency', params.toolDependency);
    if (params?.requiresHumanReview) qs.set('requiresHumanReview', 'true');
    if (params?.hasCriticalFailure) qs.set('hasCriticalFailure', 'true');
    if (params?.priorityOnly) qs.set('priorityOnly', 'true');
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{
      totalMatched: number;
      page?: number;
      pageSize?: number;
      totalPages?: number;
      maturitySource?: string;
      departments: Array<{ key: string; labelPt: string }>;
      profiles: Array<{
        id: number;
        roleKey: string;
        namePt: string;
        department: string;
        departmentPt: string;
        specialty: string;
        maturityLevel: string;
        previousMaturityLevel?: string | null;
        differentiationClass?: string;
        profileVersion: string;
        isPriority15: boolean;
        priorityOrder: number | null;
        proceduresCount: number;
        scenariosPrepared?: number;
        scenariosUniqueExecuted?: number;
        scenariosAttemptsTotal?: number;
        scenariosApproved?: number;
        scenariosFailed?: number;
        scenariosPending?: number;
        hasDeterministicEngine: boolean;
        deterministicEngineKey: string | null;
        approvalPolicy: string;
        riskLevel: string;
        autonomyMax: string;
        evaluationState?: string;
        latestScore0To100: number | null;
        latestClassification: string;
        nextRequirement?: string;
        effectiveExecutionCapacity: string;
        documentsProduced: string[];
        coreCompetencies: string[];
      }>;
    }>(`/api/v1/competencies/catalog${suffix}`);
  },
  getCompetencyProfileDetail: (roleKey: string) =>
    fetchJson<{
      profile: Record<string, unknown>;
      maturityState?: Record<string, unknown> | null;
      differentiation?: Record<string, unknown> | null;
      maturityHistory?: Array<Record<string, unknown>>;
      tenantCustomization: Record<string, unknown> | null;
      evaluations: Array<Record<string, unknown>>;
      trainingNeeds: Array<Record<string, unknown>>;
      versions: Array<Record<string, unknown>>;
      knowledgeRules: Array<Record<string, unknown>>;
    }>(`/api/v1/competencies/profiles/${encodeURIComponent(roleKey)}`),
  getCompetencyProfileEvidence: (roleKey: string) =>
    fetchJson<{
      roleKey: string;
      globalRuns: Array<Record<string, unknown>>;
      tenantRuns: Array<Record<string, unknown>>;
      maturityHistory: Array<Record<string, unknown>>;
      evidenceRefs: Array<Record<string, unknown>>;
    }>(`/api/v1/competencies/profiles/${encodeURIComponent(roleKey)}/evidence`),
  listCompetencyScenarios: (params?: { roleKey?: string; status?: string; page?: number; pageSize?: number }) => {
    const qs = new URLSearchParams();
    if (params?.roleKey) qs.set('roleKey', params.roleKey);
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{
      total: number;
      page: number;
      pageSize: number;
      scenarios: Array<Record<string, unknown>>;
    }>(`/api/v1/competencies/scenarios${suffix}`);
  },
  customizeCompetencyProfile: (
    roleKey: string,
    body: { customInstructions: string; sectorOverride?: string; customLimitsNote?: string }
  ) =>
    fetchJson<{
      saved: boolean;
      scope: string;
      securityEscalationAllowed: boolean;
      customization: Record<string, unknown>;
    }>(`/api/v1/competencies/profiles/${encodeURIComponent(roleKey)}/customize`, {
      method: 'PUT',
      body: JSON.stringify(body)
    }),
  compareCompetencies: (roleKeys: string[]) =>
    fetchJson<{
      count: number;
      maxAllowed: number;
      compared: Array<Record<string, unknown>>;
    }>(`/api/v1/competencies/compare?roles=${encodeURIComponent(roleKeys.slice(0, 4).join(','))}`),
  listCompetencyProcedures: (roleKey?: string) =>
    fetchJson<{
      totalProcedures: number;
      byStatus: Record<string, number>;
      procedures: Array<Record<string, unknown>>;
    }>(`/api/v1/competencies/procedures${roleKey ? `?roleKey=${encodeURIComponent(roleKey)}` : ''}`),
  listCompetencyEvaluations: () =>
    fetchJson<{
      evaluations: Array<Record<string, unknown>>;
      priority15Summary: Array<Record<string, unknown>>;
      notePt: string;
    }>('/api/v1/competencies/evaluations'),
  listCompetencyTrainingNeeds: () =>
    fetchJson<{
      count: number;
      trainingNeeds: Array<Record<string, unknown>>;
    }>('/api/v1/competencies/training-needs'),
  getCompetencyDocumentsQuality: () =>
    fetchJson<{
      supportedFormats: string[];
      criteria: string[];
      matrixByPriority15: Array<Record<string, unknown>>;
    }>('/api/v1/competencies/documents-quality'),
  listCompanyDocuments: (format?: string) =>
    fetchJson<{ tenantId: string; count: number; documents: Array<Record<string, unknown>> }>(
      `/api/v1/documents${format ? `?format=${encodeURIComponent(format)}` : ''}`
    ),
  downloadCompanyDocument: async (docId: string, filename: string, version?: number) => {
    const token = getStoredToken();
    const qs = version && version >= 1 ? `?version=${version}` : '';
    const res = await fetch(`${getApiBaseUrl()}/api/v1/documents/${encodeURIComponent(docId)}/download${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData?.error || `HTTP ${res.status}`);
    }
    const sha256 = res.headers.get('x-document-sha256') || '';
    const blob = await res.blob();
    if (typeof window !== 'undefined') {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return { size: blob.size, sha256 };
  },
  logoutSession: () =>
    fetchJson<{ ok: boolean; jti: string; store: string }>('/api/v1/auth/logout', { method: 'POST' }),
  listAuthSessions: () =>
    fetchJson<{ count: number; sessions: Array<Record<string, unknown>> }>('/api/v1/auth/sessions'),
  revokeAuthSession: (jti: string, reason?: string) =>
    fetchJson<{ ok: boolean; jti: string; store: string }>(`/api/v1/auth/sessions/${encodeURIComponent(jti)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'ADMIN_REVOCATION' })
    }),

  // === AE-02: M01–M08 (Memória, Aprendizagem, Formação, Avaliação, Especialização, Limitações, Citações, Comunicação) ===
  listMemories: (params?: { scopeType?: string; scopeId?: string; category?: string; status?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.scopeType) qs.set('scopeType', params.scopeType);
    if (params?.scopeId) qs.set('scopeId', params.scopeId);
    if (params?.category) qs.set('category', params.category);
    if (params?.status) qs.set('status', params.status);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return fetchJson<{ count: number; items: Array<Record<string, unknown>> }>(`/api/v1/memory${q ? `?${q}` : ''}`);
  },
  createMemory: (payload: {
    scopeType: string;
    scopeId?: string;
    category: string;
    title: string;
    content: string;
    tags?: string[];
    sourceRef?: string | null;
    retentionPolicy?: string;
    expiresAt?: string | null;
  }) => fetchJson<{ saved: boolean; entry: Record<string, unknown> }>('/api/v1/memory', { method: 'POST', body: JSON.stringify(payload) }),
  retrieveMemories: (payload: { query: string; roleKey?: string; department?: string; maxItems?: number; logUsage?: boolean }) =>
    fetchJson<{ retrievalMode: string; semanticProviderConfigured: boolean; items: Array<Record<string, unknown>> }>('/api/v1/memory/retrieve', { method: 'POST', body: JSON.stringify(payload) }),
  updateMemory: (id: string, payload: { title?: string; content?: string; reason?: string; action?: 'UPDATED' | 'RECTIFIED' }) =>
    fetchJson<{ updated: boolean; entry: Record<string, unknown> }>(`/api/v1/memory/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  setMemoryStatus: (id: string, status: 'ACTIVE' | 'REVOKED' | 'DELETED', reason?: string) =>
    fetchJson<{ updated: boolean; entry: Record<string, unknown> }>(`/api/v1/memory/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status, reason }) }),
  getMemoryHistory: (id: string) =>
    fetchJson<{ history: Array<Record<string, unknown>>; usage: Array<Record<string, unknown>> }>(`/api/v1/memory/${encodeURIComponent(id)}/history`),
  exportMemories: () =>
    fetchJson<{ tenantId: string; exportedAt: string; count: number; entries: Array<Record<string, unknown>> }>('/api/v1/memory/export'),

  listLearningProposals: (params?: { roleKey?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.roleKey) qs.set('roleKey', params.roleKey);
    if (params?.status) qs.set('status', params.status);
    const q = qs.toString();
    return fetchJson<{ count: number; proposals: Array<Record<string, unknown>> }>(`/api/v1/learning/proposals${q ? `?${q}` : ''}`);
  },
  createLearningProposal: (payload: {
    roleKey: string;
    taskId?: string | null;
    conversationId?: string | null;
    applicationScope: string;
    scopeRef?: string | null;
    originalOutputExcerpt?: string;
    correctedContent: string;
    rationale: string;
    domainConditions?: Record<string, unknown>;
  }) => fetchJson<{ proposal: Record<string, unknown>; contradictionsDetected: string[]; notePt: string }>('/api/v1/learning/proposals', { method: 'POST', body: JSON.stringify(payload) }),
  reviewLearningProposal: (id: string, decision: 'APPROVED' | 'REJECTED', allowSupersedeConflicts?: boolean) =>
    fetchJson<Record<string, unknown>>(`/api/v1/learning/proposals/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ decision, allowSupersedeConflicts }) }),
  revertLearningProposal: (id: string, reason: string) =>
    fetchJson<{ reverted: boolean; proposal: Record<string, unknown> }>(`/api/v1/learning/proposals/${encodeURIComponent(id)}/revert`, { method: 'POST', body: JSON.stringify({ reason }) }),
  recordLearningOutcome: (id: string, positive: boolean) =>
    fetchJson<{ recorded: boolean; proposal: Record<string, unknown> }>(`/api/v1/learning/proposals/${encodeURIComponent(id)}/outcome`, { method: 'POST', body: JSON.stringify({ positive }) }),

  listTrainingMaterials: (status?: string) =>
    fetchJson<{ count: number; materials: Array<Record<string, unknown>> }>(`/api/v1/training/materials${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  uploadTrainingMaterial: (payload: {
    title: string;
    materialType: string;
    fileName?: string;
    contentText: string;
    sourceLabel?: string;
    expiresAt?: string | null;
  }) => fetchJson<{ material: Record<string, unknown>; isDuplicate: boolean; duplicateOfId: string | null; securityFlags: string[]; distinctionNoticePt: string }>('/api/v1/training/materials', { method: 'POST', body: JSON.stringify(payload) }),
  searchTrainingPassages: (q: string, limit = 5) =>
    fetchJson<{ count: number; mechanism: string; passages: Array<Record<string, unknown>> }>(`/api/v1/training/search?q=${encodeURIComponent(q)}&limit=${limit}`),
  listTrainingPrograms: (roleKey?: string) =>
    fetchJson<{ count: number; programs: Array<Record<string, unknown>> }>(`/api/v1/training/programs${roleKey ? `?roleKey=${encodeURIComponent(roleKey)}` : ''}`),
  createTrainingProgram: (payload: {
    roleKey: string;
    title: string;
    objectives: string[];
    materialIds?: string[];
    expectedCompetencies?: string[];
    exercises?: Array<{ title: string; prompt: string; expectedCriteria: string }>;
    initialScore?: number | null;
  }) => fetchJson<{ program: Record<string, unknown>; mechanismNoticePt: string }>('/api/v1/training/programs', { method: 'POST', body: JSON.stringify(payload) }),
  completeTrainingProgram: (id: string, finalScore: number, needsReview?: boolean) =>
    fetchJson<{ completed: boolean; program: Record<string, unknown> }>(`/api/v1/training/programs/${encodeURIComponent(id)}/complete`, { method: 'POST', body: JSON.stringify({ finalScore, needsReview }) }),

  listEvaluationSchedules: (roleKey?: string) =>
    fetchJson<{ count: number; schedules: Array<Record<string, unknown>> }>(`/api/v1/intelligence/evaluation-schedules${roleKey ? `?roleKey=${encodeURIComponent(roleKey)}` : ''}`),
  createEvaluationSchedule: (payload: { roleKey: string; competencyFocus?: string; scenarioIds?: string[]; cadence: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ON_CHANGE' }) =>
    fetchJson<{ saved: boolean; schedule: Record<string, unknown> }>('/api/v1/intelligence/evaluation-schedules', { method: 'POST', body: JSON.stringify(payload) }),
  listProgressiveSpecializations: (roleKey?: string) =>
    fetchJson<{ count: number; specializations: Array<Record<string, unknown>> }>(`/api/v1/intelligence/specializations${roleKey ? `?roleKey=${encodeURIComponent(roleKey)}` : ''}`),
  createProgressiveSpecialization: (payload: {
    baseRoleKey: string;
    label: string;
    sector?: string;
    activity?: string;
    country?: string;
    companyType?: string;
    complexityLevel?: 'BASICA' | 'MEDIA' | 'ALTA' | 'CRITICA';
    proceduresFocus?: string[];
    knowledgeArea?: string;
  }) => fetchJson<{ specialization: Record<string, unknown>; permissionsElevated: boolean }>('/api/v1/intelligence/specializations', { method: 'POST', body: JSON.stringify(payload) }),
  checkPreTaskLimitations: (payload: { roleKey: string; instruction: string; structuredData?: Record<string, unknown> | null }) =>
    fetchJson<Record<string, unknown>>('/api/v1/intelligence/limitations/check', { method: 'POST', body: JSON.stringify(payload) }),
  listCitations: (params?: { taskId?: string; roleKey?: string }) => {
    const qs = new URLSearchParams();
    if (params?.taskId) qs.set('taskId', params.taskId);
    if (params?.roleKey) qs.set('roleKey', params.roleKey);
    const q = qs.toString();
    return fetchJson<{ count: number; citations: Array<Record<string, unknown>> }>(`/api/v1/intelligence/citations${q ? `?${q}` : ''}`);
  },
  recordCitations: (payload: { taskId?: string | null; roleKey: string; citations: Array<Record<string, unknown>> }) =>
    fetchJson<{ count: number; citations: Array<Record<string, unknown>> }>('/api/v1/intelligence/citations', { method: 'POST', body: JSON.stringify(payload) }),
  getCommunicationProfile: (roleKey: string) =>
    fetchJson<{ profile: Record<string, unknown> }>(`/api/v1/intelligence/communication/${encodeURIComponent(roleKey)}`),
  upsertCommunicationProfile: (roleKey: string, payload: Record<string, unknown>) =>
    fetchJson<{ profile: Record<string, unknown>; invariantsGuaranteed: Record<string, boolean> }>(`/api/v1/intelligence/communication/${encodeURIComponent(roleKey)}`, { method: 'PUT', body: JSON.stringify(payload) }),

  // === AE-02: M09–M16 (Organograma, Director-Geral, Delegação, Equipas, Reuniões, Revisão, Conflitos, Substituição) ===
  listOrgChart: (q?: string) =>
    fetchJson<{ count: number; nodes: Array<Record<string, unknown>> }>(`/api/v1/org-chart${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createOrgNode: (payload: {
    parentNodeId?: string | null;
    nodeType: string;
    name: string;
    title?: string | null;
    roleKey?: string | null;
    department?: string | null;
    relationType?: string;
    workloadCapacity?: number;
  }) => fetchJson<{ saved: boolean; node: Record<string, unknown> }>('/api/v1/org-chart/nodes', { method: 'POST', body: JSON.stringify(payload) }),
  updateOrgNode: (id: string, payload: Record<string, unknown>) =>
    fetchJson<{ updated: boolean; node: Record<string, unknown> }>(`/api/v1/org-chart/nodes/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  exportOrgChart: (format: 'json' | 'csv' = 'json') =>
    fetchJson<Record<string, unknown>>(`/api/v1/org-chart/export?format=${format}`),
  orchestrateGeneralDirector: (payload: { objective: string; dossiers: Array<Record<string, unknown>>; correlationId?: string }) =>
    fetchJson<Record<string, unknown>>('/api/v1/digital-org/director/orchestrate', { method: 'POST', body: JSON.stringify(payload) }),
  listDelegations: (correlationId?: string) =>
    fetchJson<{ count: number; delegations: Array<Record<string, unknown>> }>(`/api/v1/digital-org/delegations${correlationId ? `?correlationId=${encodeURIComponent(correlationId)}` : ''}`),
  createDelegation: (payload: Record<string, unknown>) =>
    fetchJson<{ delegation: Record<string, unknown>; autonomyElevated: boolean }>('/api/v1/digital-org/delegations', { method: 'POST', body: JSON.stringify(payload) }),
  listDigitalTeams: () =>
    fetchJson<{ count: number; teams: Array<Record<string, unknown>> }>('/api/v1/digital-org/teams'),
  createDigitalTeam: (payload: Record<string, unknown>) =>
    fetchJson<{ saved: boolean; team: Record<string, unknown> }>('/api/v1/digital-org/teams', { method: 'POST', body: JSON.stringify(payload) }),
  listAgentMeetings: () =>
    fetchJson<{ count: number; meetings: Array<Record<string, unknown>> }>('/api/v1/digital-org/meetings'),
  createAgentMeeting: (payload: { topic: string; agenda: string[]; participants: string[]; contextData?: Record<string, unknown> | null; maxRounds?: number }) =>
    fetchJson<{ meeting: Record<string, unknown>; minutes: Record<string, unknown> }>('/api/v1/digital-org/meetings', { method: 'POST', body: JSON.stringify(payload) }),
  listIndependentReviews: () =>
    fetchJson<{ count: number; reviews: Array<Record<string, unknown>> }>('/api/v1/digital-org/reviews'),
  createIndependentReview: (payload: Record<string, unknown>) =>
    fetchJson<{ saved: boolean; review: Record<string, unknown> }>('/api/v1/digital-org/reviews', { method: 'POST', body: JSON.stringify(payload) }),
  listConflicts: () =>
    fetchJson<{ count: number; conflicts: Array<Record<string, unknown>> }>('/api/v1/digital-org/conflicts'),
  createConflict: (payload: { subject: string; positions: Array<Record<string, unknown>>; correlationId?: string }) =>
    fetchJson<{ conflict: Record<string, unknown>; hasDivergence: boolean; majorityAutoDecisionBlocked: boolean }>('/api/v1/digital-org/conflicts', { method: 'POST', body: JSON.stringify(payload) }),
  resolveConflict: (id: string, note: string) =>
    fetchJson<{ resolved: boolean; conflict: Record<string, unknown> }>(`/api/v1/digital-org/conflicts/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: JSON.stringify({ note }) }),
  listSubstitutions: () =>
    fetchJson<{ count: number; substitutions: Array<Record<string, unknown>> }>('/api/v1/digital-org/substitutions'),
  createSubstitution: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/digital-org/substitutions', { method: 'POST', body: JSON.stringify(payload) }),

  // === AE-03: M17–M48 (Execução Empresarial, BI, Tesouraria, Desempenho, Simulação & Reversão) ===
  enterpriseSearch: (q: string) =>
    fetchJson<{ query: string; count: number; results: Array<Record<string, unknown>> }>(`/api/v1/enterprise/search?q=${encodeURIComponent(q)}`),
  listWorkProcesses: (status?: string) =>
    fetchJson<{ count: number; processes: Array<Record<string, unknown>> }>(`/api/v1/enterprise/processes${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  createWorkProcess: (payload: Record<string, unknown>) =>
    fetchJson<{ process: Record<string, unknown>; steps: Array<Record<string, unknown>>; duplicatePrevented: boolean }>('/api/v1/enterprise/processes', { method: 'POST', body: JSON.stringify(payload) }),
  executeWorkProcess: (id: string, payload?: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>(`/api/v1/enterprise/processes/${encodeURIComponent(id)}/execute`, { method: 'POST', body: JSON.stringify(payload || {}) }),
  listToolOperations: () =>
    fetchJson<{ count: number; operations: Array<Record<string, unknown>> }>('/api/v1/enterprise/tools'),
  executeToolOperation: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/enterprise/tools/execute', { method: 'POST', body: JSON.stringify(payload) }),
  listSmartEmails: (category?: string) =>
    fetchJson<{ count: number; emails: Array<Record<string, unknown>> }>(`/api/v1/enterprise/emails${category ? `?category=${encodeURIComponent(category)}` : ''}`),
  ingestSmartEmail: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/enterprise/emails/ingest', { method: 'POST', body: JSON.stringify(payload) }),
  listWhatsAppThreads: () =>
    fetchJson<{ count: number; adapterMode: string; threads: Array<Record<string, unknown>> }>('/api/v1/enterprise/whatsapp'),
  listExcelWorkbooks: () =>
    fetchJson<{ templates: string[]; workbooks: Array<Record<string, unknown>> }>('/api/v1/enterprise/excel'),
  createExcelWorkbook: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/enterprise/excel', { method: 'POST', body: JSON.stringify(payload) }),
  listEnterpriseDocuments: (folder?: string) =>
    fetchJson<{ count: number; documents: Array<Record<string, unknown>> }>(`/api/v1/enterprise/documents${folder ? `?folder=${encodeURIComponent(folder)}` : ''}`),
  ingestDocumentBatch: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/enterprise/documents/batch', { method: 'POST', body: JSON.stringify(payload) }),
  listEnterpriseForms: () =>
    fetchJson<{ count: number; forms: Array<Record<string, unknown>> }>('/api/v1/enterprise/forms'),
  listPortalMonitors: () =>
    fetchJson<{ portals: Array<Record<string, unknown>> }>('/api/v1/enterprise/portals'),
  listSimulationSandboxes: () =>
    fetchJson<{ sandboxes: Array<Record<string, unknown>> }>('/api/v1/enterprise/sandboxes'),
  createSimulationSandbox: (payload: Record<string, unknown>) =>
    fetchJson<{ sandbox: Record<string, unknown> }>('/api/v1/enterprise/sandboxes', { method: 'POST', body: JSON.stringify(payload) }),
  listOperationReversals: () =>
    fetchJson<{ reversals: Array<Record<string, unknown>> }>('/api/v1/enterprise/reversals'),

  listProactive: () =>
    fetchJson<{ rules: Array<Record<string, unknown>>; events: Array<Record<string, unknown>> }>('/api/v1/bi/proactive'),
  listWaste: () =>
    fetchJson<{ items: Array<Record<string, unknown>> }>('/api/v1/bi/waste'),
  listTreasuryForecasts: () =>
    fetchJson<{ forecasts: Array<Record<string, unknown>> }>('/api/v1/bi/treasury'),
  generateTreasuryForecast: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/bi/treasury', { method: 'POST', body: JSON.stringify(payload) }),
  listAnomalies: () =>
    fetchJson<{ anomalies: Array<Record<string, unknown>> }>('/api/v1/bi/anomalies'),
  resolveAnomaly: (id: string, status: string, note: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/bi/anomalies/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: JSON.stringify({ status, note }) }),
  listOpportunities: () =>
    fetchJson<{ opportunities: Array<Record<string, unknown>> }>('/api/v1/bi/opportunities'),
  listDecisionSimulations: () =>
    fetchJson<{ simulations: Array<Record<string, unknown>> }>('/api/v1/bi/simulations'),
  runDecisionSimulation: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/bi/simulations', { method: 'POST', body: JSON.stringify(payload) }),
  listDailyAdminReports: () =>
    fetchJson<{ reports: Array<Record<string, unknown>> }>('/api/v1/bi/daily-reports'),
  generateDailyAdminReport: () =>
    fetchJson<Record<string, unknown>>('/api/v1/bi/daily-reports/generate', { method: 'POST' }),
  listPerformanceSnapshots: (roleKey?: string) =>
    fetchJson<{ snapshots: Array<Record<string, unknown>> }>(`/api/v1/performance/snapshots${roleKey ? `?roleKey=${encodeURIComponent(roleKey)}` : ''}`),
  listImprovementPlans: () =>
    fetchJson<{ plans: Array<Record<string, unknown>> }>('/api/v1/performance/improvement-plans'),

  // === AE-04: M49–M60 (Integration Hub, Entrevista, Custom Employees, Voz, Móvel, Marketplace, Empresa Digital & Comercial) ===
  listIntegrationConnectors: () =>
    fetchJson<{ count: number; connectors: Array<Record<string, unknown>> }>('/api/v1/integrations/connectors'),
  storeConnectorCredential: (connectorKey: string, payload: { authType: string; secretValue: string; scopes?: string[] }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/integrations/connectors/${encodeURIComponent(connectorKey)}/credentials`, { method: 'POST', body: JSON.stringify(payload) }),
  toggleConnectorOperation: (connectorKey: string, payload: { operation: string; enabled: boolean }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/integrations/connectors/${encodeURIComponent(connectorKey)}/toggle`, { method: 'POST', body: JSON.stringify(payload) }),
  syncConnector: (connectorKey: string, payload: { syncMode?: string; idempotencyKey?: string; items?: Array<Record<string, unknown>> }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/integrations/connectors/${encodeURIComponent(connectorKey)}/sync`, { method: 'POST', body: JSON.stringify(payload) }),
  listIntegrationConflicts: () =>
    fetchJson<{ count: number; conflicts: Array<Record<string, unknown>> }>('/api/v1/integrations/conflicts'),
  resolveIntegrationConflict: (conflictId: string, resolution: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/integrations/conflicts/${encodeURIComponent(conflictId)}/resolve`, { method: 'POST', body: JSON.stringify({ resolution }) }),
  listErpProposals: (erpKey?: string) =>
    fetchJson<{ count: number; proposals: Array<Record<string, unknown>> }>(`/api/v1/integrations/erp/proposals${erpKey ? `?erpKey=${encodeURIComponent(erpKey)}` : ''}`),
  stageErpProposal: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/integrations/erp/proposals', { method: 'POST', body: JSON.stringify(payload) }),
  approveErpProposal: (id: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/integrations/erp/proposals/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify({}) }),
  listBankData: () =>
    fetchJson<{ statements: Array<Record<string, unknown>>; paymentOrders: Array<Record<string, unknown>> }>('/api/v1/integrations/banking'),
  importBankStatement: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/integrations/banking/statements/import', { method: 'POST', body: JSON.stringify(payload) }),
  prepareBankOrder: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/integrations/banking/orders', { method: 'POST', body: JSON.stringify(payload) }),
  transitionBankOrder: (id: string, action: string, note?: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/integrations/banking/orders/${encodeURIComponent(id)}/transition`, { method: 'POST', body: JSON.stringify({ action, note }) }),

  listHiringInterviews: () =>
    fetchJson<{ count: number; interviews: Array<Record<string, unknown>> }>('/api/v1/product/interviews'),
  createHiringInterview: (payload: { roleKey: string; department?: string; businessContext: string }) =>
    fetchJson<Record<string, unknown>>('/api/v1/product/interviews', { method: 'POST', body: JSON.stringify(payload) }),
  updateHiringInterviewLifecycle: (id: string, payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>(`/api/v1/product/interviews/${encodeURIComponent(id)}/lifecycle`, { method: 'POST', body: JSON.stringify(payload) }),
  listCustomEmployees: () =>
    fetchJson<{ count: number; employees: Array<Record<string, unknown>> }>('/api/v1/product/custom-employees'),
  createCustomEmployee: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/product/custom-employees', { method: 'POST', body: JSON.stringify(payload) }),
  listVoiceSessions: () =>
    fetchJson<{ count: number; sessions: Array<Record<string, unknown>> }>('/api/v1/product/voice/sessions'),
  createVoiceSession: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/product/voice/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  confirmVoiceSessionVisual: (id: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/product/voice/sessions/${encodeURIComponent(id)}/confirm-visual`, { method: 'POST', body: JSON.stringify({}) }),
  listMarketplaceListings: () =>
    fetchJson<{ count: number; listings: Array<Record<string, unknown>> }>('/api/v1/marketplace/listings'),
  createMarketplaceListing: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/marketplace/listings', { method: 'POST', body: JSON.stringify(payload) }),
  transitionMarketplaceListing: (id: string, payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>(`/api/v1/marketplace/listings/${encodeURIComponent(id)}/transition`, { method: 'POST', body: JSON.stringify(payload) }),

  listTwentySectorPackages: () =>
    fetchJson<{ count: number; packages: Array<Record<string, unknown>> }>('/api/v1/commerce/sector-packages'),
  listDigitalCompanyBlueprints: () =>
    fetchJson<{ count: number; blueprints: Array<Record<string, unknown>> }>('/api/v1/commerce/blueprints'),
  createDigitalCompanyBlueprint: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/commerce/blueprints', { method: 'POST', body: JSON.stringify(payload) }),
  confirmDigitalCompanyBlueprint: (id: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/commerce/blueprints/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: JSON.stringify({}) }),
  listCommercialPlans: () =>
    fetchJson<{ count: number; plans: Array<Record<string, unknown>> }>('/api/v1/commerce/plans'),
  getCommercialMetrics: (params?: { avgArpuKz?: number; monthlyChurnPct?: number }) => {
    const qs = new URLSearchParams();
    if (params?.avgArpuKz !== undefined) qs.set('avgArpuKz', String(params.avgArpuKz));
    if (params?.monthlyChurnPct !== undefined) qs.set('monthlyChurnPct', String(params.monthlyChurnPct));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<Record<string, unknown>>(`/api/v1/commerce/metrics${suffix}`);
  },

  // === AE-C02: Centro Universal de Integrações, ContaAI (P0), Primavera Multiversão, Agente Local & Marketplace ===
  getUniversalCatalog: (params?: { q?: string; vendor?: string; category?: string; priority?: string; validationLevel?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.vendor) qs.set('vendor', params.vendor);
    if (params?.category) qs.set('category', params.category);
    if (params?.priority) qs.set('priority', params.priority);
    if (params?.validationLevel) qs.set('validationLevel', params.validationLevel);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{ totalCatalog: number; matchedCount: number; byCategory: Record<string, number>; byLevel: Record<string, number>; items: Array<Record<string, unknown>> }>(`/api/v1/universal-integrations/catalog${suffix}`);
  },
  installUniversalConnector: (productKey: string, payload?: { selectedVersion?: string; environment?: string }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/universal-integrations/${encodeURIComponent(productKey)}/install`, { method: 'POST', body: JSON.stringify(payload || {}) }),
  testUniversalConnector: (productKey: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/universal-integrations/${encodeURIComponent(productKey)}/test`, { method: 'POST', body: JSON.stringify({}) }),
  setUniversalConnectorState: (productKey: string, action: 'SUSPEND' | 'RESUME' | 'DISABLE' | 'REVOKE') =>
    fetchJson<Record<string, unknown>>(`/api/v1/universal-integrations/${encodeURIComponent(productKey)}/state`, { method: 'POST', body: JSON.stringify({ action }) }),
  listContaAiAccounts: () =>
    fetchJson<{ count: number; accounts: Array<Record<string, unknown>> }>('/api/v1/contaai/accounts'),
  listContaAiEntries: () =>
    fetchJson<{ count: number; entries: Array<Record<string, unknown>> }>('/api/v1/contaai/entries'),
  proposeContaAiEntry: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/contaai/entries', { method: 'POST', body: JSON.stringify(payload) }),
  approveContaAiEntry: (id: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/contaai/entries/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify({}) }),
  getContaAiReports: (period?: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/contaai/reports${period ? `?period=${encodeURIComponent(period)}` : ''}`),
  listPrimaveraFamilies: () =>
    fetchJson<{ count: number; families: Array<Record<string, unknown>> }>('/api/v1/primavera/families'),
  discoverPrimavera: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/primavera/discover', { method: 'POST', body: JSON.stringify(payload) }),
  listLocalAgents: () =>
    fetchJson<{ count: number; agents: Array<Record<string, unknown>> }>('/api/v1/local-agents'),
  registerLocalAgent: (payload: Record<string, unknown>) =>
    fetchJson<Record<string, unknown>>('/api/v1/local-agents', { method: 'POST', body: JSON.stringify(payload) }),
  setLocalAgentStatus: (id: string, status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED') =>
    fetchJson<Record<string, unknown>>(`/api/v1/local-agents/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
  getVoiceCatalog: () =>
    fetchJson<{ voices: Array<Record<string, unknown>> }>('/api/v1/product/voice/catalog'),
  interruptVoiceSession: (id: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/product/voice/sessions/${encodeURIComponent(id)}/interrupt`, { method: 'POST', body: JSON.stringify({}) }),
  searchMarketplaceListings: (params?: { q?: string; category?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.category) qs.set('category', params.category);
    if (params?.status) qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{ count: number; listings: Array<Record<string, unknown>> }>(`/api/v1/marketplace/listings${suffix}`);
  },
  tryMarketplaceListing: (id: string, prompt: string) =>
    fetchJson<Record<string, unknown>>(`/api/v1/marketplace/listings/${encodeURIComponent(id)}/try`, { method: 'POST', body: JSON.stringify({ prompt }) }),
  checkoutTestMarketplaceListing: (id: string, requestedTools?: string[]) =>
    fetchJson<Record<string, unknown>>(`/api/v1/marketplace/listings/${encodeURIComponent(id)}/checkout-test`, { method: 'POST', body: JSON.stringify({ requestedTools: requestedTools || [] }) }),
  addMarketplaceReview: (id: string, payload: { rating: number; reviewType?: 'RATING' | 'COMPLAINT'; comment: string }) =>
    fetchJson<Record<string, unknown>>(`/api/v1/marketplace/listings/${encodeURIComponent(id)}/reviews`, { method: 'POST', body: JSON.stringify(payload) })
};
