'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  List,
  Loader2,
  MessageSquare,
  Printer,
  ShieldAlert,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import {
  apiClient,
  ApiCompanyBranding,
  ApiDocumentPreviewResponse,
  ApiDocumentPreviewSection,
  ApiDocumentReviseResponse
} from '../../lib/apiClient';
import { emitToast } from './ToastContext';

export type DocumentPreviewSource =
  | {
      kind: 'task';
      taskId: string;
      fallbackTitle?: string;
      fallbackText?: string;
      fallbackEmployee?: string;
    }
  | {
      kind: 'boq';
      boqId: string;
      fallbackTitle?: string;
    }
  | {
      kind: 'fiscal';
      validationId: string;
      fallbackTitle?: string;
    }
  | {
      kind: 'feasibility';
      studyId: string;
      fallbackTitle?: string;
    }
  | {
      kind: 'schedule';
      scheduleId: string;
      fallbackTitle?: string;
    }
  | {
      kind: 'local';
      id: string;
      title: string;
      text: string;
      owner?: string;
      updatedAt?: string;
    };

export interface DocumentPreviewModalProps {
  source: DocumentPreviewSource;
  isDark: boolean;
  embedded?: boolean;
  onClose?: () => void;
  onRevised?: (revised: ApiDocumentReviseResponse) => void;
  onSendRevisionToChat?: (taskId: string, instruction: string) => void;
}

type MdBlock =
  | { type: 'heading'; level: number; text: string; anchorId: string }
  | { type: 'hr' }
  | { type: 'quote'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'code'; code: string }
  | { type: 'paragraph'; text: string };

const ZOOM_STEPS = [0.85, 1, 1.15, 1.3];

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeColor(color?: string): string {
  const c = String(color || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#1e3a8a';
}

function formatDatePt(iso?: string): string {
  if (!iso) return new Date().toLocaleDateString('pt-PT');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function buildLocalOutline(markdown: string): {
  sections: ApiDocumentPreviewSection[];
  wordCount: number;
  charCount: number;
  estimatedPages: number;
} {
  const text = String(markdown || '');
  const sections: ApiDocumentPreviewSection[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const match = rawLine.trim().match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (!match) continue;
    const title = match[2].replace(/\*\*/g, '').trim();
    if (!title) continue;
    const index = sections.length + 1;
    sections.push({ index, level: match[1].length, title, anchorId: `sec-${index}` });
  }
  const plain = text.replace(/[#*_`>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const wordCount = plain ? plain.split(' ').filter(Boolean).length : 0;
  return {
    sections,
    wordCount,
    charCount: text.length,
    estimatedPages: Math.max(1, Math.ceil(wordCount / 360))
  };
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim());
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(t) && t.includes('-');
}

function parseMarkdownBlocks(markdown: string): MdBlock[] {
  const lines = String(markdown || '').split(/\r?\n/);
  const blocks: MdBlock[] = [];
  let headingIdx = 0;
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', code: codeLines.join('\n') });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      headingIdx++;
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].replace(/\*\*/g, '').trim(),
        anchorId: `sec-${headingIdx}`
      });
      i++;
      continue;
    }

    if (/^([-*_]){3,}$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'quote', text: qLines.join(' ') });
      continue;
    }

    if (/^[-*+•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+•]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const pLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s+|[-*+•]\s+|\d+[.)]\s+|>\s?|```|[-*_]{3,}$)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: pLines.join(' ') });
  }

  return blocks;
}

function renderInlineMarkdownNodes(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++} style={{ fontWeight: 700, color: '#0f172a' }}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '0.88em',
            background: '#f1f5f9',
            color: '#0f172a',
            padding: '1px 4px',
            borderRadius: '3px'
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderInlineMarkdownHtml(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.9em;">$1</code>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

function buildPrintableHtml(doc: ApiDocumentPreviewResponse, blocks: MdBlock[]): string {
  const primary = safeColor(doc.branding?.primaryColor);
  const b = doc.branding || { companyName: 'Empresa Activa', primaryColor: primary };
  const contactParts = [
    b.nif ? `NIF: ${b.nif}` : '',
    [b.address, b.city, b.country].filter(Boolean).join(', '),
    b.phone ? `Tel: ${b.phone}` : '',
    b.email || '',
    b.website || ''
  ].filter(Boolean);

  const logoDataUrl =
    b.logoBase64 && typeof b.logoBase64 === 'string'
      ? (b.logoBase64.startsWith('data:')
          ? b.logoBase64
          : `data:${escapeHtml(b.logoMimeType || 'image/png')};base64,${b.logoBase64}`)
      : '';

  const bodyHtml = blocks
    .map(blk => {
      if (blk.type === 'heading') {
        const tag = blk.level === 1 ? 'h1' : blk.level === 2 ? 'h2' : 'h3';
        const style =
          blk.level === 1
            ? `font-size:16pt;color:${primary};margin:16pt 0 6pt;border-bottom:1.5px solid ${primary}33;padding-bottom:3pt;page-break-after:avoid;`
            : blk.level === 2
              ? `font-size:12.5pt;color:${primary};margin:13pt 0 5pt;page-break-after:avoid;`
              : `font-size:10.5pt;color:#1e293b;margin:10pt 0 4pt;page-break-after:avoid;`;
        return `<${tag} style="${style}">${renderInlineMarkdownHtml(blk.text)}</${tag}>`;
      }
      if (blk.type === 'hr') {
        return '<hr style="border:none;border-top:1px solid #cbd5e1;margin:12pt 0;" />';
      }
      if (blk.type === 'quote') {
        return `<blockquote style="border-left:3px solid ${primary};background:#f8fafc;padding:7pt 11pt;margin:8pt 0;color:#334155;font-style:italic;">${renderInlineMarkdownHtml(blk.text)}</blockquote>`;
      }
      if (blk.type === 'ul') {
        return `<ul style="margin:5pt 0 8pt 18pt;padding:0;">${blk.items.map(it => `<li style="margin:3pt 0;">${renderInlineMarkdownHtml(it)}</li>`).join('')}</ul>`;
      }
      if (blk.type === 'ol') {
        return `<ol style="margin:5pt 0 8pt 18pt;padding:0;">${blk.items.map(it => `<li style="margin:3pt 0;">${renderInlineMarkdownHtml(it)}</li>`).join('')}</ol>`;
      }
      if (blk.type === 'code') {
        return `<pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;padding:8pt;font-size:8.5pt;white-space:pre-wrap;word-break:break-word;">${escapeHtml(blk.code)}</pre>`;
      }
      if (blk.type === 'table') {
        const thead = `<thead><tr>${blk.headers.map(h => `<th style="background:${primary};color:#ffffff;padding:5pt 7pt;text-align:left;font-size:8.5pt;border:1px solid ${primary};">${renderInlineMarkdownHtml(h)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${blk.rows.map((r, ri) => `<tr style="background:${ri % 2 === 1 ? '#f8fafc' : '#ffffff'};">${r.map(c => `<td style="padding:4.5pt 7pt;border:1px solid #cbd5e1;font-size:8.5pt;vertical-align:top;">${renderInlineMarkdownHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>`;
        return `<table style="width:100%;border-collapse:collapse;margin:8pt 0 10pt;page-break-inside:auto;">${thead}${tbody}</table>`;
      }
      return `<p style="margin:0 0 7pt;text-align:justify;line-height:1.52;">${renderInlineMarkdownHtml(blk.text)}</p>`;
    })
    .join('\n');

  const empLabel = doc.customName
    ? `${doc.customName} (${doc.displayName})`
    : doc.displayName;
  const refId = doc.taskId || doc.boqId || 'DOC-LOCAL';

  return `<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(doc.title)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm 15mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1e293b; font-size: 9.8pt; line-height: 1.5; margin: 0; padding: 0; background: #fff; }
  tr { page-break-inside: avoid; }
</style>
</head>
<body>
  <div style="border-bottom:3px solid ${primary};padding-bottom:10pt;margin-bottom:12pt;display:flex;justify-content:space-between;align-items:flex-start;gap:14pt;">
    <div style="display:flex;align-items:center;gap:12pt;">
      ${logoDataUrl ? `<img src="${logoDataUrl}" alt="Logótipo" style="max-height:46pt;max-width:120pt;object-fit:contain;" />` : ''}
      <div>
        <div style="font-size:15pt;font-weight:800;color:${primary};letter-spacing:0.2px;">${escapeHtml(b.companyName)}</div>
        <div style="font-size:7.8pt;color:#475569;margin-top:2pt;">${escapeHtml(contactParts.join(' · '))}</div>
      </div>
    </div>
    <div style="text-align:right;font-size:7.8pt;color:#475569;white-space:nowrap;">
      <div style="font-weight:700;color:${primary};">VERSÃO ${Number(doc.versionNumber || 1)}</div>
      <div>${escapeHtml(formatDatePt(doc.completedAt))}</div>
    </div>
  </div>

  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid ${primary};padding:8pt 11pt;margin-bottom:14pt;font-size:8.4pt;">
    <div style="font-size:12pt;font-weight:800;color:#0f172a;margin-bottom:5pt;">${escapeHtml(doc.title)}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:3pt 14pt;color:#334155;">
      <div><strong>Responsável:</strong> ${escapeHtml(empLabel)}</div>
      <div><strong>Departamento:</strong> ${escapeHtml(doc.department)}</div>
      <div><strong>Referência:</strong> ${escapeHtml(refId)}</div>
      <div><strong>Volume:</strong> ${doc.wordCount} palavras · ~${doc.estimatedPages} pág.</div>
    </div>
  </div>

  <div>${bodyHtml}</div>

  <div style="margin-top:18pt;padding-top:8pt;border-top:1px solid #cbd5e1;font-size:7.5pt;color:#64748b;display:flex;justify-content:space-between;gap:12pt;">
    <span>${escapeHtml(b.footerText || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA')}</span>
    <span style="font-family:monospace;">${escapeHtml((doc.contentSha256 || '').slice(0, 26))}...</span>
  </div>
</body>
</html>`;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  source,
  isDark,
  embedded = false,
  onClose,
  onRevised,
  onSendRevisionToChat
}) => {
  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    source.kind === 'task' ? source.taskId : null
  );
  const [doc, setDoc] = useState<ApiDocumentPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'a4' | 'pdf'>('a4');
  const [zoomIdx, setZoomIdx] = useState(1);
  const [pdfState, setPdfState] = useState<{
    loading: boolean;
    blobUrl: string | null;
    fileName: string;
    sha256: string;
    sizeBytes: number;
    error: string | null;
  }>({ loading: false, blobUrl: null, fileName: '', sha256: '', sizeBytes: 0, error: null });

  const [showRevisionPanel, setShowRevisionPanel] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [selectedSection, setSelectedSection] = useState('');
  const [revisionText, setRevisionText] = useState('');
  const [revising, setRevising] = useState(false);
  const [pendingHitl, setPendingHitl] = useState<{
    approvalId: string;
    riskLevel?: string;
    approvalPolicy?: string;
    message?: string;
    instruction: string;
    sectionTitle?: string;
  } | null>(null);

  const [exportingFmt, setExportingFmt] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approvedDone, setApprovedDone] = useState(false);

  const sheetContainerRef = useRef<HTMLDivElement | null>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement | null>(null);
  const pdfUrlRef = useRef<string | null>(null);
  const sourceRef = useRef<DocumentPreviewSource>(source);
  sourceRef.current = source;

  const sourceKey =
    source.kind === 'task'
      ? `task:${source.taskId}`
      : source.kind === 'boq'
        ? `boq:${source.boqId}`
        : source.kind === 'fiscal'
          ? `fiscal:${source.validationId}`
          : source.kind === 'feasibility'
            ? `feasibility:${source.studyId}`
            : source.kind === 'schedule'
              ? `schedule:${source.scheduleId}`
              : `local:${source.id}`;

  const sourceKind = source.kind;
  const sourcePrimaryId =
    source.kind === 'task'
      ? source.taskId
      : source.kind === 'boq'
        ? source.boqId
        : source.kind === 'fiscal'
          ? source.validationId
          : source.kind === 'feasibility'
            ? source.studyId
            : source.kind === 'schedule'
              ? source.scheduleId
              : source.id;

  useEffect(() => {
    setActiveTaskId(sourceKind === 'task' ? sourcePrimaryId : null);
    setViewMode('a4');
    setPendingHitl(null);
    setApprovedDone(false);
  }, [sourceKey, sourceKind, sourcePrimaryId]);

  // Revoga ObjectURL antigo ao desmontar ou trocar documento
  const revokePdfUrl = () => {
    if (pdfUrlRef.current) {
      URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokePdfUrl();
    };
  }, []);

  // Fechar com Escape em modo modal
  useEffect(() => {
    if (embedded || !onClose) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [embedded, onClose]);

  // Carrega metadados + conteúdo + branding
  useEffect(() => {
    let cancelled = false;
    revokePdfUrl();
    setPdfState({ loading: false, blobUrl: null, fileName: '', sha256: '', sizeBytes: 0, error: null });
    setLoadError(null);

    const curSource = sourceRef.current;

    if (curSource.kind === 'local') {
      const outline = buildLocalOutline(curSource.text);
      const localBranding: ApiCompanyBranding = {
        companyName: 'Empresa Activa',
        primaryColor: '#1e3a8a',
        city: 'Luanda',
        country: 'Angola',
        footerText: 'Pré-visualização local — inicie sessão para papel timbrado corporativo e versionamento.'
      };
      setDoc({
        title: curSource.title,
        roleKey: 'document_studio',
        displayName: curSource.owner || 'Estúdio de Documentos',
        department: 'Documentos',
        output: curSource.text,
        completedAt: curSource.updatedAt,
        versionNumber: 1,
        ...outline,
        contentSha256: 'local-preview',
        branding: localBranding,
        revisions: []
      });
      setLoading(false);
      return;
    }

    const token = apiClient.getToken();
    if (!token) {
      if (curSource.kind === 'task' && curSource.fallbackText) {
        const outline = buildLocalOutline(curSource.fallbackText);
        setDoc({
          taskId: curSource.taskId,
          title: curSource.fallbackTitle || 'Documento Gerado',
          roleKey: 'ai_employee',
          displayName: curSource.fallbackEmployee || 'Funcionário de IA',
          department: 'Geral',
          output: curSource.fallbackText,
          versionNumber: 1,
          ...outline,
          contentSha256: 'local-fallback',
          branding: {
            companyName: 'Empresa Activa',
            primaryColor: '#1e3a8a',
            city: 'Luanda',
            country: 'Angola',
            footerText: 'Inicie sessão para carregar o papel timbrado oficial e PDF binário.'
          },
          revisions: []
        });
        setLoading(false);
      } else {
        setLoading(false);
        setLoadError('Inicie sessão (Teste Local / SSO) para carregar o documento integral e o papel timbrado.');
      }
      return;
    }

    setLoading(true);
    const req =
      curSource.kind === 'task'
        ? apiClient.getTaskPreview(activeTaskId || curSource.taskId)
        : curSource.kind === 'boq'
          ? apiClient.getEngineeringBoqPreview(curSource.boqId)
          : curSource.kind === 'fiscal'
            ? apiClient.getFiscalValidationPreview(curSource.validationId)
            : curSource.kind === 'feasibility'
              ? apiClient.getFeasibilityStudyPreview(curSource.studyId)
              : apiClient.getEngineeringSchedulePreview((curSource as { kind: 'schedule'; scheduleId: string }).scheduleId);

    req
      .then(res => {
        if (cancelled) return;
        setDoc(res);
        setLoading(false);
        const alreadyApproved = (res.feedback || []).some(f => f.rating === 'APPROVED');
        setApprovedDone(alreadyApproved);
      })
      .catch(err => {
        if (cancelled) return;
        if (curSource.kind === 'task' && curSource.fallbackText) {
          const outline = buildLocalOutline(curSource.fallbackText);
          setDoc({
            taskId: curSource.taskId,
            title: curSource.fallbackTitle || 'Documento Gerado',
            roleKey: 'ai_employee',
            displayName: curSource.fallbackEmployee || 'Funcionário de IA',
            department: 'Geral',
            output: curSource.fallbackText,
            versionNumber: 1,
            ...outline,
            contentSha256: 'local-fallback',
            branding: {
              companyName: 'Empresa Activa',
              primaryColor: '#1e3a8a',
              city: 'Luanda',
              country: 'Angola'
            },
            revisions: []
          });
        } else {
          setLoadError(err instanceof Error ? err.message : 'Falha ao carregar pré-visualização.');
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTaskId, sourceKey]);

  // Carrega PDF binário real quando alternado para 'pdf'
  useEffect(() => {
    const curSource = sourceRef.current;
    if (viewMode !== 'pdf' || curSource.kind === 'local') return;
    if (pdfState.blobUrl && !pdfState.error) return;
    if (!apiClient.getToken()) {
      setPdfState({
        loading: false,
        blobUrl: null,
        fileName: '',
        sha256: '',
        sizeBytes: 0,
        error: 'Inicie sessão para pré-visualizar o PDF binário paginado.'
      });
      return;
    }

    let cancelled = false;
    setPdfState(prev => ({ ...prev, loading: true, error: null }));
    const loader =
      curSource.kind === 'task'
        ? apiClient.fetchTaskPdfBlobUrl(activeTaskId || curSource.taskId)
        : curSource.kind === 'boq'
          ? apiClient.fetchEngineeringBoqPdfBlobUrl(curSource.boqId)
          : curSource.kind === 'fiscal'
            ? apiClient.fetchFiscalValidationPdfBlobUrl(curSource.validationId)
            : curSource.kind === 'feasibility'
              ? apiClient.fetchFeasibilityStudyPdfBlobUrl(curSource.studyId)
              : apiClient.fetchEngineeringSchedulePdfBlobUrl((curSource as { kind: 'schedule'; scheduleId: string }).scheduleId);

    loader
      .then(res => {
        if (cancelled) {
          URL.revokeObjectURL(res.blobUrl);
          return;
        }
        revokePdfUrl();
        pdfUrlRef.current = res.blobUrl;
        setPdfState({
          loading: false,
          blobUrl: res.blobUrl,
          fileName: res.fileName,
          sha256: res.sha256,
          sizeBytes: res.sizeBytes,
          error: null
        });
      })
      .catch(err => {
        if (cancelled) return;
        setPdfState({
          loading: false,
          blobUrl: null,
          fileName: '',
          sha256: '',
          sizeBytes: 0,
          error: err instanceof Error ? err.message : 'Falha ao gerar PDF binário.'
        });
      });

    return () => {
      cancelled = true;
    };
  }, [viewMode, activeTaskId, sourceKey, pdfState.blobUrl, pdfState.error]);

  const blocks = useMemo(() => parseMarkdownBlocks(doc?.output || ''), [doc?.output]);
  const zoom = ZOOM_STEPS[zoomIdx] ?? 1;
  const primaryColor = safeColor(doc?.branding?.primaryColor);

  const handleScrollToAnchor = (anchorId: string) => {
    if (viewMode !== 'a4') setViewMode('a4');
    setTimeout(() => {
      const root = sheetContainerRef.current;
      if (!root) return;
      const target = root.querySelector(`[data-anchor="${anchorId}"]`);
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const handlePrint = () => {
    if (viewMode === 'pdf' && pdfState.blobUrl && pdfIframeRef.current?.contentWindow) {
      try {
        pdfIframeRef.current.contentWindow.focus();
        pdfIframeRef.current.contentWindow.print();
        return;
      } catch {
        window.open(pdfState.blobUrl, '_blank', 'noopener,noreferrer');
        return;
      }
    }
    if (!doc) return;
    const html = buildPrintableHtml(doc, blocks);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      emitToast({ title: 'Não foi possível preparar a impressão.', variant: 'error' });
      return;
    }
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }
    }, 250);
  };

  const handleDownload = async (fmt: 'pdf' | 'docx' | 'xlsx' | 'txt') => {
    if (!doc) return;
    if (source.kind === 'local') {
      const content = `# ${doc.title}\n\n${doc.output}\n`;
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${source.id.toLowerCase()}.txt`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      emitToast({ title: `Descarregado ${source.id.toLowerCase()}.txt`, variant: 'success' });
      return;
    }
    setExportingFmt(fmt);
    try {
      const res =
        source.kind === 'task'
          ? await apiClient.exportTaskFile(activeTaskId || source.taskId, fmt)
          : source.kind === 'boq'
            ? await apiClient.exportEngineeringBoq(source.boqId, fmt)
            : source.kind === 'fiscal'
              ? await apiClient.exportFiscalValidation(source.validationId, fmt)
              : source.kind === 'feasibility'
                ? await apiClient.exportFeasibilityStudy(source.studyId, fmt)
                : await apiClient.exportEngineeringSchedule(source.scheduleId, fmt);
      emitToast({
        title: `Exportado ${fmt.toUpperCase()}`,
        description: `${res.fileName} (${Math.max(1, Math.round(res.sizeBytes / 1024))} KB)`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({
        title: `Erro ao exportar ${fmt.toUpperCase()}`,
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setExportingFmt(null);
    }
  };

  const handleApproveDocument = async () => {
    if (source.kind !== 'task' || !apiClient.getToken()) return;
    const targetTaskId = activeTaskId || source.taskId;
    setApproving(true);
    try {
      await apiClient.submitTaskFeedback(targetTaskId, { rating: 'APPROVED' });
      setApprovedDone(true);
      emitToast({ title: 'Documento aprovado', description: `Referência ${targetTaskId}`, variant: 'success' });
    } catch (err) {
      emitToast({
        title: 'Erro ao aprovar documento',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setApproving(false);
    }
  };

  const runRevision = async (instruction: string, sectionTitle?: string, approvalId?: string) => {
    if (source.kind !== 'task') return;
    const targetTaskId = activeTaskId || source.taskId;
    setRevising(true);
    try {
      const res = await apiClient.reviseTaskDocument(targetTaskId, {
        revisionInstruction: instruction,
        ...(sectionTitle ? { sectionTitle } : {}),
        ...(approvalId ? { approvalId } : {})
      });
      if (res.status === 'PENDING_HUMAN_APPROVAL' && res.approvalId) {
        setPendingHitl({
          approvalId: res.approvalId,
          riskLevel: res.riskLevel,
          approvalPolicy: res.approvalPolicy,
          message: res.message,
          instruction,
          sectionTitle
        });
        emitToast({
          title: 'Aprovação humana necessária (HITL)',
          description: res.message || `Política ${res.approvalPolicy}`,
          variant: 'warning'
        });
        return;
      }
      setPendingHitl(null);
      setRevisionText('');
      revokePdfUrl();
      setPdfState({ loading: false, blobUrl: null, fileName: '', sha256: '', sizeBytes: 0, error: null });
      setActiveTaskId(res.taskId);
      setViewMode('a4');
      emitToast({
        title: `Versão v${res.versionNumber || 2} gerada com sucesso`,
        description: res.title || res.taskId,
        variant: 'success'
      });
      onRevised?.(res);
    } catch (err) {
      emitToast({
        title: 'Erro ao aplicar alteração',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setRevising(false);
    }
  };

  const handleApproveAndRunHitl = async () => {
    if (!pendingHitl) return;
    setRevising(true);
    try {
      await apiClient.decideApproval(pendingHitl.approvalId, 'APPROVED');
      await runRevision(pendingHitl.instruction, pendingHitl.sectionTitle, pendingHitl.approvalId);
    } catch (err) {
      setRevising(false);
      emitToast({
        title: 'Erro ao aprovar revisão',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    }
  };

  const logoDataUrl =
    doc?.branding?.logoBase64 && typeof doc.branding.logoBase64 === 'string'
      ? (doc.branding.logoBase64.startsWith('data:')
          ? doc.branding.logoBase64
          : `data:${doc.branding.logoMimeType || 'image/png'};base64,${doc.branding.logoBase64}`)
      : null;

  const brandingContacts = doc?.branding
    ? [
        doc.branding.nif ? `NIF: ${doc.branding.nif}` : '',
        [doc.branding.address, doc.branding.city, doc.branding.country].filter(Boolean).join(', '),
        doc.branding.phone ? `Tel: ${doc.branding.phone}` : '',
        doc.branding.email || '',
        doc.branding.website || ''
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const toolbarBtnStyle = (accent?: string): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    padding: '5px 10px',
    borderRadius: '7px',
    border: accent
      ? `1px solid ${accent}66`
      : (isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1'),
    background: accent
      ? `${accent}1c`
      : (isDark ? 'rgba(30,41,59,0.7)' : '#ffffff'),
    color: accent || (isDark ? '#e2e8f0' : '#0f172a'),
    fontSize: '0.73rem',
    fontWeight: 700,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  });

  const panelBg = isDark ? '#0f172a' : '#f8fafc';
  const borderCol = isDark ? 'rgba(148,163,184,0.22)' : '#cbd5e1';
  const mutedText = isDark ? '#94a3b8' : '#64748b';
  const mainText = isDark ? '#f1f5f9' : '#0f172a';

  const shellContent = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: embedded ? '100%' : 'min(1440px, 96vw)',
        height: embedded ? '740px' : '92vh',
        background: isDark ? '#0b1120' : '#f1f5f9',
        color: mainText,
        borderRadius: '14px',
        border: `1px solid ${borderCol}`,
        overflow: 'hidden',
        boxShadow: embedded ? 'none' : '0 25px 60px rgba(0,0,0,0.55)'
      }}
    >
      {/* BARRA SUPERIOR */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          padding: '10px 14px',
          background: panelBg,
          borderBottom: `1px solid ${borderCol}`,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 240px' }}>
          <Eye size={16} color="#38bdf8" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {doc?.title || (source.kind !== 'local' ? source.fallbackTitle : source.title) || 'Visualizador de Documento'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.68rem', color: mutedText }}>
              <span>Versão v{doc?.versionNumber || 1}</span>
              {doc && <span>· {doc.wordCount} palavras · ~{doc.estimatedPages} pág.</span>}
              {source.kind === 'task' && (activeTaskId || source.taskId) && (
                <span style={{ fontFamily: 'monospace' }}>· {activeTaskId || source.taskId}</span>
              )}
              {source.kind === 'boq' && (
                <span style={{ fontFamily: 'monospace' }}>· {source.boqId}</span>
              )}
            </div>
          </div>
          {doc?.revisions && doc.revisions.length > 1 && (
            <select
              value={activeTaskId || doc.taskId || ''}
              onChange={e => {
                setViewMode('a4');
                setActiveTaskId(e.target.value);
              }}
              aria-label="Selector de versões"
              style={{
                padding: '4px 8px',
                borderRadius: '6px',
                border: `1px solid ${borderCol}`,
                background: isDark ? '#1e293b' : '#ffffff',
                color: mainText,
                fontSize: '0.72rem',
                fontWeight: 700
              }}
            >
              {doc.revisions.map(rev => (
                <option key={rev.taskId} value={rev.taskId}>
                  v{rev.versionNumber}{rev.isCurrent ? ' (actual)' : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* ALTERNADOR A4 / PDF REAL + ZOOM */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', borderRadius: '8px', border: `1px solid ${borderCol}`, overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => setViewMode('a4')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '5px 10px',
                border: 'none',
                background: viewMode === 'a4' ? '#2563eb' : 'transparent',
                color: viewMode === 'a4' ? '#ffffff' : mainText,
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <FileText size={12} /> Documento A4 Timbrado
            </button>
            {source.kind !== 'local' && (
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  border: 'none',
                  borderLeft: `1px solid ${borderCol}`,
                  background: viewMode === 'pdf' ? '#dc2626' : 'transparent',
                  color: viewMode === 'pdf' ? '#ffffff' : mainText,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <FileText size={12} /> PDF Real (Paginado)
              </button>
            )}
          </div>

          {viewMode === 'a4' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', padding: '2px 5px', borderRadius: '7px', border: `1px solid ${borderCol}` }}>
              <button
                type="button"
                aria-label="Reduzir zoom"
                disabled={zoomIdx <= 0}
                onClick={() => setZoomIdx(i => Math.max(0, i - 1))}
                style={{ background: 'transparent', border: 'none', color: mainText, cursor: zoomIdx <= 0 ? 'default' : 'pointer', padding: '2px', opacity: zoomIdx <= 0 ? 0.4 : 1 }}
              >
                <ZoomOut size={13} />
              </button>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, minWidth: '34px', textAlign: 'center' }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Aumentar zoom"
                disabled={zoomIdx >= ZOOM_STEPS.length - 1}
                onClick={() => setZoomIdx(i => Math.min(ZOOM_STEPS.length - 1, i + 1))}
                style={{ background: 'transparent', border: 'none', color: mainText, cursor: zoomIdx >= ZOOM_STEPS.length - 1 ? 'default' : 'pointer', padding: '2px', opacity: zoomIdx >= ZOOM_STEPS.length - 1 ? 0.4 : 1 }}
              >
                <ZoomIn size={13} />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handlePrint}
            disabled={!doc}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 12px',
              borderRadius: '7px',
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontSize: '0.73rem',
              fontWeight: 800,
              cursor: doc ? 'pointer' : 'not-allowed'
            }}
          >
            <Printer size={13} /> Imprimir
          </button>

          {source.kind !== 'local' && (
            <>
              <button type="button" disabled={exportingFmt === 'pdf'} onClick={() => { void handleDownload('pdf'); }} style={toolbarBtnStyle('#ef4444')}>
                <Download size={12} /> {exportingFmt === 'pdf' ? '...' : 'PDF'}
              </button>
              <button type="button" disabled={exportingFmt === 'docx'} onClick={() => { void handleDownload('docx'); }} style={toolbarBtnStyle('#3b82f6')}>
                <Download size={12} /> {exportingFmt === 'docx' ? '...' : 'Word'}
              </button>
              <button type="button" disabled={exportingFmt === 'xlsx'} onClick={() => { void handleDownload('xlsx'); }} style={toolbarBtnStyle('#22c55e')}>
                <FileSpreadsheet size={12} /> {exportingFmt === 'xlsx' ? '...' : 'Excel'}
              </button>
            </>
          )}
          <button type="button" disabled={exportingFmt === 'txt'} onClick={() => { void handleDownload('txt'); }} style={toolbarBtnStyle()}>
            <Download size={12} /> TXT
          </button>

          <button
            type="button"
            onClick={() => setShowSidebar(v => !v)}
            style={toolbarBtnStyle()}
            title="Mostrar ou ocultar painel de índice e ficha"
          >
            <List size={12} /> {showSidebar ? 'Ocultar Índice' : 'Índice'}
          </button>

          {source.kind === 'task' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowRevisionPanel(v => {
                    const next = !v;
                    if (next) setShowSidebar(false);
                    return next;
                  });
                }}
                style={{
                  ...toolbarBtnStyle('#f59e0b'),
                  background: showRevisionPanel ? '#d97706' : 'rgba(245,158,11,0.16)',
                  color: showRevisionPanel ? '#ffffff' : (isDark ? '#fcd34d' : '#b45309')
                }}
              >
                <Edit3 size={12} /> Solicitar Alteração
              </button>
              <button
                type="button"
                disabled={approving || !apiClient.getToken()}
                onClick={() => { void handleApproveDocument(); }}
                style={{
                  ...toolbarBtnStyle('#22c55e'),
                  background: approvedDone ? '#16a34a' : 'rgba(34,197,94,0.14)',
                  color: approvedDone ? '#ffffff' : (isDark ? '#86efac' : '#15803d')
                }}
              >
                <CheckCircle2 size={12} /> {approvedDone ? 'Aprovado ✓' : (approving ? '...' : 'Aprovar')}
              </button>
            </>
          )}

          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualizador"
              style={{ ...toolbarBtnStyle(), padding: '5px 8px' }}
            >
              <X size={14} /> Fechar
            </button>
          )}
        </div>
      </div>

      {/* CORPO 3 COLUNAS */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* PAINEL ESQUERDO: ÍNDICE & METADADOS */}
        {showSidebar && (
        <aside
          style={{
            width: '235px',
            flexShrink: 0,
            background: panelBg,
            borderRight: `1px solid ${borderCol}`,
            padding: '12px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          <div>
            <div style={{ fontSize: '0.67rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: mutedText, marginBottom: '6px' }}>
              Ficha do Documento
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem' }}>
              <div><span style={{ color: mutedText }}>Páginas est.:</span> <strong>~{doc?.estimatedPages || 1}</strong></div>
              <div><span style={{ color: mutedText }}>Palavras:</span> <strong>{doc?.wordCount || 0}</strong></div>
              <div><span style={{ color: mutedText }}>Caracteres:</span> <strong>{doc?.charCount || 0}</strong></div>
              <div><span style={{ color: mutedText }}>Departamento:</span> <strong>{doc?.department || '—'}</strong></div>
              <div><span style={{ color: mutedText }}>Emitido em:</span> <strong>{formatDatePt(doc?.completedAt)}</strong></div>
              {doc?.contentSha256 && (
                <div style={{ marginTop: '4px', fontSize: '0.64rem', fontFamily: 'monospace', color: mutedText, wordBreak: 'break-all' }}>
                  {doc.contentSha256.slice(0, 34)}...
                </div>
              )}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.67rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: mutedText, marginBottom: '6px' }}>
              <List size={12} /> Índice de Capítulos ({doc?.sections?.length || 0})
            </div>
            {doc?.sections && doc.sections.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {doc.sections.map(sec => (
                  <button
                    key={sec.anchorId}
                    type="button"
                    onClick={() => handleScrollToAnchor(sec.anchorId)}
                    style={{
                      textAlign: 'left',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '6px',
                      padding: `4px 6px 4px ${6 + (sec.level - 1) * 10}px`,
                      color: isDark ? '#cbd5e1' : '#334155',
                      fontSize: sec.level === 1 ? '0.73rem' : '0.69rem',
                      fontWeight: sec.level === 1 ? 700 : 500,
                      cursor: 'pointer',
                      lineHeight: 1.35
                    }}
                  >
                    {sec.title}
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.7rem', color: mutedText }}>
                Sem subtítulos detectados.
              </div>
            )}
          </div>

          {doc?.revisions && doc.revisions.length > 1 && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.67rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: mutedText, marginBottom: '6px' }}>
                <History size={12} /> Versões ({doc.revisions.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {doc.revisions.map(rev => (
                  <button
                    key={rev.taskId}
                    type="button"
                    onClick={() => {
                      setViewMode('a4');
                      setActiveTaskId(rev.taskId);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '6px 8px',
                      borderRadius: '7px',
                      border: rev.isCurrent ? '1px solid #38bdf8' : `1px solid ${borderCol}`,
                      background: rev.isCurrent ? 'rgba(56,189,248,0.14)' : 'transparent',
                      color: mainText,
                      fontSize: '0.7rem',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ fontWeight: 800 }}>v{rev.versionNumber} {rev.isCurrent ? '· actual' : ''}</div>
                    {rev.revisionNote && (
                      <div style={{ color: mutedText, fontSize: '0.64rem', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {rev.revisionNote}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
        )}

        {/* ÁREA CENTRAL: FOLHA A4 TIMBRADA OU PDF BINÁRIO */}
        <section
          ref={sheetContainerRef}
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'auto',
            padding: viewMode === 'pdf' ? '0' : '24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: viewMode === 'pdf' ? 'stretch' : 'center',
            background: isDark ? '#020617' : '#e2e8f0'
          }}
        >
          {loading ? (
            <div style={{ margin: 'auto', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', color: mutedText }}>
              <Loader2 size={18} className="animate-spin" /> A carregar documento integral...
            </div>
          ) : loadError ? (
            <div style={{ margin: 'auto', padding: '20px', borderRadius: '10px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: isDark ? '#fecaca' : '#991b1b', fontSize: '0.82rem', maxWidth: '500px' }}>
              <strong>Não foi possível abrir o documento:</strong> {loadError}
            </div>
          ) : viewMode === 'pdf' ? (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div
                style={{
                  padding: '7px 14px',
                  background: panelBg,
                  borderBottom: `1px solid ${borderCol}`,
                  fontSize: '0.72rem',
                  color: mutedText,
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap'
                }}
              >
                <span>
                  {pdfState.fileName
                    ? `PDF binário real: ${pdfState.fileName} (${Math.max(1, Math.round(pdfState.sizeBytes / 1024))} KB)`
                    : 'A preparar pré-visualização PDF binária...'}
                </span>
                {pdfState.sha256 && <span style={{ fontFamily: 'monospace' }}>{pdfState.sha256.slice(0, 32)}...</span>}
              </div>
              {pdfState.loading ? (
                <div style={{ margin: 'auto', padding: '40px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: mutedText }}>
                  <Loader2 size={18} className="animate-spin" /> A renderizar PDF binário paginado...
                </div>
              ) : pdfState.error ? (
                <div style={{ margin: 'auto', padding: '20px', borderRadius: '10px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: isDark ? '#fecaca' : '#991b1b', fontSize: '0.82rem', maxWidth: '480px' }}>
                  {pdfState.error}
                </div>
              ) : pdfState.blobUrl ? (
                <iframe
                  ref={pdfIframeRef}
                  src={pdfState.blobUrl}
                  title="Pré-visualização PDF"
                  style={{ width: '100%', flex: 1, minHeight: '640px', border: 'none', background: '#525659' }}
                />
              ) : null}
            </div>
          ) : doc ? (
            <article
              style={{
                width: `${Math.round(820 * zoom)}px`,
                maxWidth: '100%',
                background: '#ffffff',
                color: '#1e293b',
                borderRadius: '4px',
                boxShadow: '0 10px 30px rgba(15,23,42,0.28)',
                padding: `${Math.round(44 * zoom)}px ${Math.round(48 * zoom)}px`,
                fontSize: `${(13.5 * zoom).toFixed(2)}px`,
                lineHeight: 1.62,
                flexShrink: 0
              }}
            >
              {/* CABEÇALHO TIMBRADO */}
              <header
                style={{
                  borderBottom: `3px solid ${primaryColor}`,
                  paddingBottom: '14px',
                  marginBottom: '18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '16px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  {logoDataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoDataUrl}
                      alt="Logótipo da empresa"
                      style={{ maxHeight: '56px', maxWidth: '140px', objectFit: 'contain' }}
                    />
                  )}
                  <div>
                    <div style={{ fontSize: `${(20 * zoom).toFixed(1)}px`, fontWeight: 800, color: primaryColor }}>
                      {doc.branding?.companyName || 'Empresa Activa'}
                    </div>
                    {brandingContacts && (
                      <div style={{ fontSize: '0.74em', color: '#475569', marginTop: '2px' }}>
                        {brandingContacts}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.75em', color: '#475569', whiteSpace: 'nowrap' }}>
                  <div style={{ fontWeight: 800, color: primaryColor }}>
                    VERSÃO {doc.versionNumber || 1}
                  </div>
                  <div>{formatDatePt(doc.completedAt)}</div>
                </div>
              </header>

              {/* QUADRO DE METADADOS */}
              <section
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderLeft: `4px solid ${primaryColor}`,
                  borderRadius: '4px',
                  padding: '12px 16px',
                  marginBottom: '20px'
                }}
              >
                <div style={{ fontSize: '1.15em', fontWeight: 800, color: '#0f172a', marginBottom: '6px' }}>
                  {doc.title}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '4px 16px', fontSize: '0.82em', color: '#334155' }}>
                  <div>
                    <strong>Responsável:</strong>{' '}
                    {doc.customName ? `${doc.customName} (${doc.displayName})` : doc.displayName}
                  </div>
                  <div><strong>Departamento:</strong> {doc.department}</div>
                  <div><strong>Referência:</strong> {doc.taskId || doc.boqId || 'DOC-LOCAL'}</div>
                  <div><strong>Extensão:</strong> {doc.wordCount} palavras (~{doc.estimatedPages} pág.)</div>
                </div>
              </section>

              {/* CORPO DO DOCUMENTO */}
              <div>
                {blocks.map((blk, bi) => {
                  if (blk.type === 'heading') {
                    const style: React.CSSProperties =
                      blk.level === 1
                        ? { fontSize: '1.38em', fontWeight: 800, color: primaryColor, margin: '20px 0 8px', borderBottom: `1.5px solid ${primaryColor}33`, paddingBottom: '4px' }
                        : blk.level === 2
                          ? { fontSize: '1.14em', fontWeight: 800, color: primaryColor, margin: '16px 0 6px' }
                          : { fontSize: '1.02em', fontWeight: 700, color: '#0f172a', margin: '13px 0 5px' };
                    return (
                      <div key={bi} data-anchor={blk.anchorId} style={style}>
                        {renderInlineMarkdownNodes(blk.text)}
                      </div>
                    );
                  }
                  if (blk.type === 'hr') {
                    return <hr key={bi} style={{ border: 'none', borderTop: '1px solid #cbd5e1', margin: '16px 0' }} />;
                  }
                  if (blk.type === 'quote') {
                    return (
                      <blockquote
                        key={bi}
                        style={{
                          borderLeft: `3px solid ${primaryColor}`,
                          background: '#f8fafc',
                          padding: '9px 14px',
                          margin: '10px 0',
                          color: '#334155',
                          fontStyle: 'italic'
                        }}
                      >
                        {renderInlineMarkdownNodes(blk.text)}
                      </blockquote>
                    );
                  }
                  if (blk.type === 'ul') {
                    return (
                      <ul key={bi} style={{ margin: '6px 0 10px', paddingLeft: '22px' }}>
                        {blk.items.map((it, ii) => (
                          <li key={ii} style={{ marginBottom: '4px' }}>{renderInlineMarkdownNodes(it)}</li>
                        ))}
                      </ul>
                    );
                  }
                  if (blk.type === 'ol') {
                    return (
                      <ol key={bi} style={{ margin: '6px 0 10px', paddingLeft: '22px' }}>
                        {blk.items.map((it, ii) => (
                          <li key={ii} style={{ marginBottom: '4px' }}>{renderInlineMarkdownNodes(it)}</li>
                        ))}
                      </ol>
                    );
                  }
                  if (blk.type === 'code') {
                    return (
                      <pre
                        key={bi}
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '6px',
                          padding: '10px 12px',
                          fontSize: '0.84em',
                          overflowX: 'auto',
                          whiteSpace: 'pre-wrap'
                        }}
                      >
                        {blk.code}
                      </pre>
                    );
                  }
                  if (blk.type === 'table') {
                    return (
                      <div key={bi} style={{ overflowX: 'auto', margin: '12px 0' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86em' }}>
                          <thead>
                            <tr>
                              {blk.headers.map((h, hi) => (
                                <th
                                  key={hi}
                                  style={{
                                    background: primaryColor,
                                    color: '#ffffff',
                                    padding: '7px 10px',
                                    textAlign: 'left',
                                    border: `1px solid ${primaryColor}`,
                                    fontWeight: 700
                                  }}
                                >
                                  {renderInlineMarkdownNodes(h)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {blk.rows.map((row, ri) => (
                              <tr key={ri} style={{ background: ri % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                                {row.map((cell, ci) => (
                                  <td key={ci} style={{ padding: '6px 10px', border: '1px solid #cbd5e1', verticalAlign: 'top' }}>
                                    {renderInlineMarkdownNodes(cell)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  return (
                    <p key={bi} style={{ margin: '0 0 10px', textAlign: 'justify' }}>
                      {renderInlineMarkdownNodes(blk.text)}
                    </p>
                  );
                })}
              </div>

              {/* RODAPÉ */}
              <footer
                style={{
                  marginTop: '28px',
                  paddingTop: '10px',
                  borderTop: '1px solid #cbd5e1',
                  fontSize: '0.73em',
                  color: '#64748b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}
              >
                <span>{doc.branding?.footerText || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA'}</span>
                <span style={{ fontFamily: 'monospace' }}>{(doc.contentSha256 || '').slice(0, 28)}...</span>
              </footer>
            </article>
          ) : null}
        </section>

        {/* PAINEL DIREITO: SOLICITAR ALTERAÇÃO */}
        {source.kind === 'task' && showRevisionPanel && (
          <aside
            style={{
              width: '320px',
              flexShrink: 0,
              background: panelBg,
              borderLeft: `1px solid ${borderCol}`,
              padding: '14px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Edit3 size={14} color="#f59e0b" /> Solicitar Alteração
              </div>
              <button
                type="button"
                onClick={() => setShowRevisionPanel(false)}
                style={{ background: 'transparent', border: 'none', color: mutedText, cursor: 'pointer', padding: '2px' }}
              >
                <X size={14} />
              </button>
            </div>

            <div style={{ fontSize: '0.72rem', color: mutedText, lineHeight: 1.45 }}>
              Descreva as correcções pretendidas. O Funcionário de IA gera uma nova versão (<strong>v{(doc?.versionNumber || 1) + 1}</strong>) mantendo a versão anterior no histórico.
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, marginBottom: '4px' }}>
                Secção / Capítulo alvo
              </label>
              <select
                value={selectedSection}
                onChange={e => setSelectedSection(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  borderRadius: '7px',
                  border: `1px solid ${borderCol}`,
                  background: isDark ? '#1e293b' : '#ffffff',
                  color: mainText,
                  fontSize: '0.73rem'
                }}
              >
                <option value="">Documento inteiro</option>
                {(doc?.sections || []).map(sec => (
                  <option key={sec.anchorId} value={sec.title}>
                    {sec.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, marginBottom: '4px' }}>
                Alterações solicitadas
              </label>
              <textarea
                rows={6}
                value={revisionText}
                onChange={e => setRevisionText(e.target.value)}
                placeholder="Ex: Alterar o prazo de execução para 6 meses, rever o quadro financeiro e acrescentar recomendações fiscais..."
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '7px',
                  border: `1px solid ${borderCol}`,
                  background: isDark ? '#1e293b' : '#ffffff',
                  color: mainText,
                  fontSize: '0.75rem',
                  lineHeight: 1.45,
                  resize: 'vertical',
                  fontFamily: 'inherit'
                }}
              />
            </div>

            {pendingHitl && (
              <div
                style={{
                  padding: '10px',
                  borderRadius: '8px',
                  background: 'rgba(245,158,11,0.14)',
                  border: '1px solid rgba(245,158,11,0.45)',
                  fontSize: '0.72rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '7px'
                }}
              >
                <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px', color: isDark ? '#fcd34d' : '#92400e' }}>
                  <ShieldAlert size={14} /> Aprovação Humana Obrigatória (HITL)
                </div>
                <div style={{ color: isDark ? '#fde68a' : '#78350f' }}>
                  {pendingHitl.message || `Cargo protegido (${pendingHitl.riskLevel} / ${pendingHitl.approvalPolicy}).`}
                </div>
                <button
                  type="button"
                  disabled={revising}
                  onClick={() => { void handleApproveAndRunHitl(); }}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '7px',
                    border: 'none',
                    background: '#d97706',
                    color: '#ffffff',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    cursor: revising ? 'wait' : 'pointer'
                  }}
                >
                  {revising ? 'A executar...' : 'Aprovar e Executar Alteração'}
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={revising || !revisionText.trim() || !apiClient.getToken()}
              onClick={() => { void runRevision(revisionText.trim(), selectedSection || undefined); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontSize: '0.75rem',
                fontWeight: 800,
                cursor: revising || !revisionText.trim() ? 'not-allowed' : 'pointer',
                opacity: revising || !revisionText.trim() ? 0.6 : 1
              }}
            >
              {revising ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {revising ? 'A gerar nova versão...' : 'Aplicar Alteração Agora (IA)'}
            </button>

            {onSendRevisionToChat && (
              <button
                type="button"
                disabled={!revisionText.trim()}
                onClick={() => {
                  const targetTaskId = activeTaskId || source.taskId;
                  const prefix = selectedSection ? `[Secção: ${selectedSection}] ` : '';
                  onSendRevisionToChat(targetTaskId, `${prefix}${revisionText.trim()}`);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${borderCol}`,
                  background: 'transparent',
                  color: mainText,
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  cursor: !revisionText.trim() ? 'not-allowed' : 'pointer',
                  opacity: !revisionText.trim() ? 0.5 : 1
                }}
              >
                <MessageSquare size={13} /> Enviar para o Chat
              </button>
            )}
          </aside>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return shellContent;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visualização Integral de Documento"
      onClick={e => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      {shellContent}
    </div>
  );
};
