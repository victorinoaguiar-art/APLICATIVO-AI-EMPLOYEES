import { createHash, randomUUID } from 'node:crypto';
import { DatabaseDriver } from '@ai-employee/shared';

export type PublicSourceKey = 'AGT' | 'INSS' | 'DIARIO_REPUBLICA' | 'BNA' | 'SNCP';

export interface PublicSourceCatalogItem {
  key: PublicSourceKey;
  name: string;
  url: string;
  category: string;
  roleKey: string;
  jurisdiction: string;
  description: string;
}

export const OFFICIAL_PUBLIC_SOURCES: PublicSourceCatalogItem[] = [
  {
    key: 'AGT',
    name: 'Administração Geral Tributária (AGT)',
    url: 'https://agt.minfin.gov.ao',
    category: 'Legislação Fiscal',
    roleKey: 'regulatory_monitoring',
    jurisdiction: 'Angola',
    description: 'Comunicados públicos, circulares fiscais, calendário IVA/IRT e instruções SAF-T (AO).'
  },
  {
    key: 'INSS',
    name: 'Instituto Nacional de Segurança Social (INSS)',
    url: 'https://inss.gv.ao',
    category: 'Políticas de RH',
    roleKey: 'payroll_tax',
    jurisdiction: 'Angola',
    description: 'Normativos públicos de contribuições, prazos de mapas de remunerações e avisos aos contribuintes.'
  },
  {
    key: 'DIARIO_REPUBLICA',
    name: 'Diário da República de Angola',
    url: 'https://dr.gov.ao',
    category: 'Conformidade',
    roleKey: 'regulatory_monitoring',
    jurisdiction: 'Angola',
    description: 'Decretos presidenciais, leis, despachos e alterações legislativas oficiais.'
  },
  {
    key: 'BNA',
    name: 'Banco Nacional de Angola (BNA)',
    url: 'https://www.bna.ao',
    category: 'Normas Contabilísticas',
    roleKey: 'regulatory_monitoring',
    jurisdiction: 'Angola',
    description: 'Avisos cambiais, taxas de referência, instrutivos bancários e normas prudenciais.'
  },
  {
    key: 'SNCP',
    name: 'Serviço Nacional da Contratação Pública (SNCP)',
    url: 'https://www.contratacaopublica.minfin.gov.ao',
    category: 'Conformidade',
    roleKey: 'public_procurement_administration_employee',
    jurisdiction: 'Angola',
    description: 'Concursos públicos, avisos de contratação pública e orientações normativas.'
  }
];

export interface PublicSourceCheckResult {
  monitorId: string;
  tenantId: string;
  sourceKey: PublicSourceKey;
  sourceName: string;
  checkedUrl: string;
  category: string;
  roleKey: string;
  status: 'UNCHANGED' | 'CHANGED' | 'BLOCKED_OR_UNREACHABLE';
  httpStatus?: number;
  pageTitle?: string;
  extractedLinks: Array<{ title: string; href: string }>;
  contentSha256: string;
  previousSha256?: string | null;
  changed: boolean;
  indexedKnowledgeId?: string | null;
  reason?: string;
  checkedAt: string;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? stripTags(m[1]).slice(0, 180) : '';
}

function extractPublicLinks(html: string, baseUrl: string): Array<{ title: string; href: string }> {
  const out: Array<{ title: string; href: string }> = [];
  const seen = new Set<string>();
  const anchorRe = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null && out.length < 15) {
    const rawHref = match[1].trim();
    const label = stripTags(match[2]).slice(0, 140);
    if (!label || label.length < 4) continue;
    if (/javascript:|mailto:|tel:/i.test(rawHref)) continue;
    let absHref = rawHref;
    try {
      absHref = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:\/\//i.test(absHref)) continue;
    if (seen.has(absHref)) continue;
    seen.add(absHref);
    out.push({ title: label, href: absHref });
  }
  return out;
}

function detectAntiBotOrLoginGate(status: number, body: string): boolean {
  if (status === 401 || status === 403 || status === 429 || status === 503) {
    return true;
  }
  const lower = body.slice(0, 6000).toLowerCase();
  return (
    lower.includes('cf-browser-verification') ||
    lower.includes('g-recaptcha') ||
    lower.includes('hcaptcha') ||
    lower.includes('turnstile') ||
    lower.includes('verify you are human')
  );
}

export async function checkPublicSource(
  sourceKey: PublicSourceKey,
  options: {
    tenantId: string;
    userId: string;
    timeoutMs?: number;
    overrideUrl?: string;
    indexIntoKnowledge?: boolean;
  }
): Promise<PublicSourceCheckResult> {
  const spec = OFFICIAL_PUBLIC_SOURCES.find(s => s.key === sourceKey);
  if (!spec) {
    throw new Error(`Fonte pública desconhecida: '${sourceKey}'.`);
  }

  const targetUrl = options.overrideUrl ? options.overrideUrl.trim() : spec.url;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    throw new Error(`URL inválida para monitorização: '${targetUrl}'.`);
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Apenas URLs públicas http:// ou https:// são permitidas.');
  }

  const db = DatabaseDriver.getInstance();
  const prevRows = await db.findWhere(
    'regulatory_monitors',
    d => d.tenantId === options.tenantId && d.sourceKey === sourceKey
  );
  prevRows.sort((a, b) => String(b.data.checkedAt || '').localeCompare(String(a.data.checkedAt || '')));
  const previous = prevRows[0]?.data || null;
  const previousSha256 = previous?.contentSha256 ? String(previous.contentSha256) : null;

  const checkedAt = new Date().toISOString();
  const monitorId = `regmon_${sourceKey.toLowerCase()}_${Date.now()}_${randomUUID().slice(0, 6)}`;
  const timeoutMs = Math.min(Math.max(Number(options.timeoutMs || 6000), 1000), 15000);

  let result: PublicSourceCheckResult;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(parsedUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'AIEmployeePlatform-PublicMonitor/1.0 (+read-only-public-check)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5'
      }
    });
    const rawBody = await res.text();
    if (!res.ok || detectAntiBotOrLoginGate(res.status, rawBody)) {
      result = {
        monitorId,
        tenantId: options.tenantId,
        sourceKey: spec.key,
        sourceName: spec.name,
        checkedUrl: parsedUrl.toString(),
        category: spec.category,
        roleKey: spec.roleKey,
        status: 'BLOCKED_OR_UNREACHABLE',
        httpStatus: res.status,
        extractedLinks: [],
        contentSha256: `sha256:${createHash('sha256').update(`blocked:${spec.key}:${res.status}:${checkedAt}`).digest('hex')}`,
        previousSha256,
        changed: false,
        reason: `Resposta HTTP ${res.status} ou portal protegido (não contornamos login/CAPTCHA/anti-bot).`,
        checkedAt
      };
    } else {
      const pageTitle = extractTitle(rawBody) || spec.name;
      const links = extractPublicLinks(rawBody, parsedUrl.toString());
      const normalized = `${pageTitle}\n${links.map(l => `${l.title}|${l.href}`).join('\n')}\n${stripTags(rawBody).slice(0, 4000)}`;
      const contentSha256 = `sha256:${createHash('sha256').update(normalized, 'utf8').digest('hex')}`;
      const changed = !previousSha256 || previousSha256 !== contentSha256;

      let indexedKnowledgeId: string | null = null;
      if (options.indexIntoKnowledge && changed) {
        const kId = `KNO-MON-${spec.key}-${Date.now().toString().slice(-6)}`;
        const summaryLines = [
          `Registo público oficial sincronizado automaticamente de ${spec.name}.`,
          `URL: ${parsedUrl.toString()}`,
          `Título: ${pageTitle}`,
          `Data da consulta: ${checkedAt}`,
          `Integridade: ${contentSha256}`,
          '',
          'Destaques / Links Públicos Identificados:',
          ...links.map(l => `- ${l.title}: ${l.href}`)
        ];
        await db.insert('knowledge_sources', kId, {
          id: kId,
          tenantId: options.tenantId,
          title: `[Monitor ${spec.key}] ${pageTitle.slice(0, 90)}`,
          category: spec.category,
          scope: 'Global',
          content: summaryLines.join('\n'),
          version: new Date().toISOString().slice(0, 10),
          effectiveDate: new Date().toISOString().slice(0, 10),
          expiresAt: null,
          jurisdiction: spec.jurisdiction,
          sourceRef: parsedUrl.toString(),
          status: 'Publicada',
          validityStatus: 'VIGENTE',
          hash: contentSha256,
          createdAt: checkedAt,
          createdBy: options.userId
        });
        indexedKnowledgeId = kId;
      }

      result = {
        monitorId,
        tenantId: options.tenantId,
        sourceKey: spec.key,
        sourceName: spec.name,
        checkedUrl: parsedUrl.toString(),
        category: spec.category,
        roleKey: spec.roleKey,
        status: changed ? 'CHANGED' : 'UNCHANGED',
        httpStatus: res.status,
        pageTitle,
        extractedLinks: links,
        contentSha256,
        previousSha256,
        changed,
        indexedKnowledgeId,
        checkedAt
      };
    }
  } catch (err: any) {
    result = {
      monitorId,
      tenantId: options.tenantId,
      sourceKey: spec.key,
      sourceName: spec.name,
      checkedUrl: parsedUrl.toString(),
      category: spec.category,
      roleKey: spec.roleKey,
      status: 'BLOCKED_OR_UNREACHABLE',
      extractedLinks: [],
      contentSha256: `sha256:${createHash('sha256').update(`unreachable:${spec.key}:${checkedAt}`).digest('hex')}`,
      previousSha256,
      changed: false,
      reason: err?.name === 'AbortError'
        ? `Tempo limite excedido (${timeoutMs} ms) ao aceder à fonte pública.`
        : `Fonte pública temporariamente inacessível neste ambiente (${err?.message || 'erro de rede'}).`,
      checkedAt
    };
  } finally {
    clearTimeout(timer);
  }

  await db.insert('regulatory_monitors', monitorId, result);
  await db.insert('audit_events', `audit_regmon_${monitorId}`, {
    tenantId: options.tenantId,
    resourceId: monitorId,
    sourceKey: spec.key,
    status: result.status,
    changed: result.changed,
    indexedKnowledgeId: result.indexedKnowledgeId || null,
    contentSha256: result.contentSha256,
    actor: options.userId,
    eventType: 'PUBLIC_REGULATORY_SOURCE_CHECKED',
    timestamp: checkedAt
  });

  return result;
}

export async function indexManualPublicBulletin(input: {
  tenantId: string;
  userId: string;
  sourceKey: PublicSourceKey;
  title: string;
  content: string;
  sourceRef?: string;
  effectiveDate?: string;
  version?: string;
}): Promise<{ knowledgeId: string; hash: string; sourceKey: PublicSourceKey }> {
  const spec = OFFICIAL_PUBLIC_SOURCES.find(s => s.key === input.sourceKey);
  if (!spec) throw new Error(`Fonte pública desconhecida: '${input.sourceKey}'.`);
  const title = String(input.title || '').trim();
  const content = String(input.content || '').trim();
  if (!title || !content) throw new Error('Título e conteúdo são obrigatórios.');

  const now = new Date().toISOString();
  const kId = `KNO-BUL-${spec.key}-${Date.now().toString().slice(-6)}`;
  const hash = `sha256:${createHash('sha256').update(`${title}\n${content}`, 'utf8').digest('hex')}`;
  const db = DatabaseDriver.getInstance();

  await db.insert('knowledge_sources', kId, {
    id: kId,
    tenantId: input.tenantId,
    title: `[${spec.key}] ${title}`,
    category: spec.category,
    scope: 'Global',
    content,
    version: input.version || now.slice(0, 10),
    effectiveDate: input.effectiveDate || now.slice(0, 10),
    expiresAt: null,
    jurisdiction: spec.jurisdiction,
    sourceRef: input.sourceRef || spec.url,
    status: 'Publicada',
    validityStatus: 'VIGENTE',
    hash,
    createdAt: now,
    createdBy: input.userId
  });

  await db.insert('audit_events', `audit_bul_${kId}`, {
    tenantId: input.tenantId,
    knowledgeId: kId,
    sourceKey: spec.key,
    hash,
    actor: input.userId,
    eventType: 'PUBLIC_BULLETIN_INDEXED',
    timestamp: now
  });

  return { knowledgeId: kId, hash, sourceKey: spec.key };
}
