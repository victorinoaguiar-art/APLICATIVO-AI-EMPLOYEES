'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send, Paperclip, ShieldCheck, Database, FileText, Eye,
  AlertTriangle, Cpu, Lock, Mail, MessageCircle, Download,
  Copy, ThumbsUp, RotateCcw, PanelRightClose, PanelRightOpen, X, Sparkles, Search,
  Mic, MicOff, Video, Phone, Volume2, Upload, Pencil, Globe
} from 'lucide-react';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { getClientRolePlaybook } from '../../lib/rolePlaybook';
import { CANONICAL_500_ROLES } from '@ai-employee/rolepack';
import {
  apiClient,
  ApiChatMessageRecord,
  ApiCompanyInstanceRecord,
  ApiComplexDocumentProgress,
  ApiComplexDocumentTemplate,
  ApiDeliveryChannel,
  ApiDeliveryChannelsStatus,
  ApiDeliveryReceipt,
  ApiDeliveryTarget,
  ApiEmployeeEvaluationResponse,
  ApiExecuteEmployeeResponse,
  ApiIntakeChannel,
  ApiMultimodalChannelsStatus,
  ApiMultimodalMediaInput,
  ApiTaskAttachment,
  ApiUploadedDocumentRecord
} from '../../lib/apiClient';

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

async function fileToBase64(file: Blob): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
import { translateRoleName, translateDepartment, translateApprovalPolicy, translateToolKey } from '../../lib/roleTranslations';
import { useNavigation } from '../NavigationContext';
import { useToast, requestPrompt } from './ToastContext';

interface ChatMessage {
  id: string;
  sender: 'user' | 'employee' | 'system' | 'approval';
  text: string;
  timestamp: string;
  type?: 'text' | 'event' | 'approval' | 'output';
  taskId?: string;
  deliveries?: ApiDeliveryReceipt[];
  contextMetadata?: ApiExecuteEmployeeResponse['contextMetadata'];
  feedbackRating?: 'APPROVED' | 'REVISION_REQUESTED';
  approvalId?: string;
  originalInstruction?: string;
  originalDocumentIds?: string[];
  originalComplexTemplateKey?: string;
  originalComplexMaxSections?: number;
  originalComplexSections?: string[];
  approvalState?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

interface ChatboxWorkspaceProps {
  isDark?: boolean;
  employeeName?: string;
  employeeCode?: string;
  employeeRole?: string;
  roleKey?: string;
  tenantName?: string;
}

const DEFAULT_QUICK_PROMPTS = [
  'Elaborar resumo executivo das prioridades desta semana.',
  'Verificar riscos, controlos e aprovações pendentes.',
  'Propor próximos passos com responsáveis e prazos.'
];

const FALLBACK_COMPLEX_TEMPLATES: ApiComplexDocumentTemplate[] = [
  { key: 'RELATORIO_GESTAO', label: 'Relatório Executivo de Gestão', description: 'Desempenho, KPIs, finanças e plano de acção.', defaultFormat: 'PDF', recommendedDepartments: [], sections: ['Sumário Executivo', 'Desempenho e KPIs', 'Análise Financeira', 'Riscos e Conformidade', 'Plano de Acção'] },
  { key: 'ESTUDO_VIABILIDADE', label: 'Estudo de Viabilidade Económico-Financeira', description: 'Mercado, operação, investimento e recomendação.', defaultFormat: 'PDF', recommendedDepartments: [], sections: ['Enquadramento', 'Análise de Mercado', 'Modelo Operacional', 'Análise Financeira', 'Riscos e Recomendação'] },
  { key: 'CONTRATO_COMERCIAL', label: 'Minuta de Contrato Comercial', description: 'Cláusulas contratuais completas sujeitas a validação jurídica.', defaultFormat: 'DOCX', recommendedDepartments: [], sections: ['Partes e Objecto', 'Obrigações e SLA', 'Preço e Pagamento', 'Confidencialidade', 'Vigência e Rescisão'] },
  { key: 'CADERNO_ENCARGOS', label: 'Caderno de Encargos Técnico', description: 'Requisitos técnicos e critérios de avaliação para aquisição.', defaultFormat: 'DOCX', recommendedDepartments: [], sections: ['Objecto', 'Especificações Técnicas', 'Prazos e Entregáveis', 'Critérios de Avaliação', 'Condições e Garantias'] },
  { key: 'POLITICA_CORPORATIVA', label: 'Política Corporativa e SOP', description: 'Norma interna auditável com papéis e controlos.', defaultFormat: 'DOCX', recommendedDepartments: [], sections: ['Objectivo e Âmbito', 'Princípios Legais', 'Papéis e Responsabilidades', 'Procedimentos e Controlos', 'Monitorização e Revisão'] },
  { key: 'MEMORIA_DESCRITIVA', label: 'Memória Descritiva e Justificativa', description: 'Arquitectura e Engenharia com soluções construtivas, normas e termo HITL.', defaultFormat: 'DOCX', recommendedDepartments: [], sections: ['Enquadramento e Localização', 'Programa e Solução Construtiva', 'Especificações de Materiais e Sistemas', 'Conformidade e Normas Técnicas', 'Orçamento, Prazo e Termo HITL'] },
  { key: 'AUTO_MEDICAO', label: 'Auto de Medição e Controlo de Obra', description: 'Medições mensais, desvios, retenções, IVA 14% e valor líquido.', defaultFormat: 'XLSX', recommendedDepartments: [], sections: ['Identificação da Empreitada', 'Trabalhos Medidos vs Acumulado', 'Desvios e Trabalhos a Mais', 'Retenções, IVA 14% e Líquido', 'Conformidade e Assinaturas HITL'] },
  { key: 'PLANO_HSE', label: 'Plano de Segurança, Saúde e Ambiente (HSE)', description: 'Matriz de riscos, EPI/EPC, plano de emergência e monitorização HSE.', defaultFormat: 'PDF', recommendedDepartments: [], sections: ['Política HSE e Legislação', 'Perigos e Matriz de Riscos', 'Medidas Preventivas, EPI e EPC', 'Plano de Emergência e Ambiente', 'Auditorias, Incidentes e Formação'] },
  { key: 'PARECER_FISCALIZACAO', label: 'Parecer Técnico de Fiscalização de Obra', description: 'Qualidade construtiva, Curva S, não-conformidades e recomendações HITL.', defaultFormat: 'PDF', recommendedDepartments: [], sections: ['Objecto da Vistoria', 'Qualidade Construtiva e Ensaios', 'Prazo (Curva S) e Desvios', 'Não-Conformidades e Acções', 'Conclusão e Aprovação HITL'] },
  { key: 'PERSONALIZADO', label: 'Documento Complexo Personalizado', description: 'Estrutura multi-capítulo adaptada ao tema.', defaultFormat: 'PDF', recommendedDepartments: [], sections: ['Contextualização', 'Diagnóstico', 'Proposta', 'Conclusões'] }
];

const LONG_FORM_EXPANSION_CHAPTERS = [
  'Contexto Macroeconómico e Enquadramento Sectorial',
  'Diagnóstico Operacional Detalhado',
  'Análise Competitiva e Posicionamento de Mercado',
  'Arquitectura Técnica, Processos e Sistemas',
  'Plano de Recursos Humanos e Capacitação',
  'Modelo Financeiro Plurianual (3–5 Anos)',
  'Análise de Sensibilidade e Cenários',
  'Conformidade Legal, Fiscal e Regulatória',
  'Governação, KPIs e Controlo Interno',
  'Plano de Contingência e Continuidade de Negócio',
  'Cronograma Detalhado por Marcos e Entregáveis',
  'Gestão da Qualidade e Auditoria Independente',
  'Estratégia Comercial, Preço e Comunicação',
  'Impacto Ambiental, Social e ESG',
  'Anexos Técnicos e Premissas Detalhadas',
  'Glossário e Referências Documentais'
];

function pickTemplateChapters(template: ApiComplexDocumentTemplate, count: number): string[] {
  const base = template.sections && template.sections.length > 0
    ? template.sections
    : ['Enquadramento e Objectivo', 'Análise Principal', 'Proposta e Recomendações', 'Conclusões'];
  const clamped = Math.max(2, Math.min(20, Math.round(count)));
  if (clamped === base.length) {
    return [...base];
  }
  if (clamped > base.length) {
    const picked: string[] = base.slice(0, Math.max(1, base.length - 1));
    const existingLower = new Set(base.map(s => s.toLowerCase()));
    for (const exp of LONG_FORM_EXPANSION_CHAPTERS) {
      if (picked.length >= clamped - 1) break;
      if (!existingLower.has(exp.toLowerCase())) {
        picked.push(exp);
        existingLower.add(exp.toLowerCase());
      }
    }
    picked.push(base[base.length - 1]);
    return picked;
  }
  const picked: string[] = [base[0]];
  const middlePool = base.slice(1, base.length - 1);
  const middleNeeded = clamped - 2;
  for (let i = 0; i < middleNeeded && i < middlePool.length; i++) {
    picked.push(middlePool[i]);
  }
  picked.push(base[base.length - 1]);
  return picked;
}

function formatDeliveryStatusPt(status: ApiDeliveryReceipt['status']): { label: string; color: string; bg: string } {
  if (status === 'DELIVERED') {
    return { label: 'Entregue', color: '#4ade80', bg: 'rgba(34, 197, 94, 0.14)' };
  }
  if (status === 'QUEUED_PENDING_PROVIDER_CONFIG') {
    return { label: 'Em fila (falta chave .env)', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)' };
  }
  return { label: 'Falhou', color: '#f87171', bg: 'rgba(239, 68, 68, 0.15)' };
}

function formatChannelLabelPt(channel: ApiDeliveryChannel): string {
  if (channel === 'EMAIL') return 'Email';
  if (channel === 'WHATSAPP') return 'WhatsApp';
  return 'Na App';
}

function downloadTextResult(taskId: string, text: string, roleName: string) {
  const content = `Tarefa: ${taskId}\nFuncionário: ${roleName}\nData: ${new Date().toISOString()}\n\n${text}`;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `resultado_${taskId}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

export const ChatboxWorkspace: React.FC<ChatboxWorkspaceProps> = ({
  isDark = true,
  employeeCode = 'AEI-500',
  roleKey = 'ceo_assistant',
  tenantName = 'Empresa Activa'
}) => {
  const nav = useNavigation();
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeRoleKey, setActiveRoleKey] = useState<string>(nav?.selectedChatRoleKey || roleKey);
  const [roleSearch, setRoleSearch] = useState<string>('');
  const [hiredTeam, setHiredTeam] = useState<ApiCompanyInstanceRecord[]>([]);
  const [evalData, setEvalData] = useState<ApiEmployeeEvaluationResponse | null>(null);
  const [showInspector, setShowInspector] = useState<boolean>(false);
  const [previewTask, setPreviewTask] = useState<{ taskId: string; title?: string; text: string } | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [selectedTask, setSelectedTask] = useState('Nova Tarefa Operacional');
  const [priority, setPriority] = useState('NORMAL');
  const [sendAs, setSendAs] = useState('mensagem');
  const [selectedOutput, setSelectedOutput] = useState('PDF');
  const [docTemplates, setDocTemplates] = useState<ApiComplexDocumentTemplate[]>(FALLBACK_COMPLEX_TEMPLATES);
  const [complexTemplateKey, setComplexTemplateKey] = useState<string>('RELATORIO_GESTAO');
  const [complexMaxSections, setComplexMaxSections] = useState<number>(4);
  const [complexChapters, setComplexChapters] = useState<string[]>(() =>
    pickTemplateChapters(FALLBACK_COMPLEX_TEMPLATES[0], 4)
  );
  const [showChapterEditor, setShowChapterEditor] = useState<boolean>(false);
  const [complexProgress, setComplexProgress] = useState<ApiComplexDocumentProgress | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    };
  }, []);

  const [attachments, setAttachments] = useState<ApiTaskAttachment[]>([]);
  const [uploadedDocs, setUploadedDocs] = useState<ApiUploadedDocumentRecord[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(false);
  const [revisionOfTaskId, setRevisionOfTaskId] = useState<string | null>(null);

  const [sendByEmail, setSendByEmail] = useState(false);
  const [deliveryEmail, setDeliveryEmail] = useState('');
  const [sendByWhatsapp, setSendByWhatsapp] = useState(false);
  const [deliveryWhatsapp, setDeliveryWhatsapp] = useState('');
  const [channelsStatus, setChannelsStatus] = useState<ApiDeliveryChannelsStatus | null>(null);
  const [deliveringKey, setDeliveringKey] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [feedbackBusyId, setFeedbackBusyId] = useState<string | null>(null);

  // Multimodal (Voz, Vídeo, Telefone) state
  const [mmStatus, setMmStatus] = useState<ApiMultimodalChannelsStatus | null>(null);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [showVoiceBar, setShowVoiceBar] = useState<boolean>(false);
  const [voiceMedia, setVoiceMedia] = useState<ApiMultimodalMediaInput | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const [showVideoModal, setShowVideoModal] = useState<boolean>(false);
  const [videoTranscript, setVideoTranscript] = useState<string>('');
  const [videoMedia, setVideoMedia] = useState<ApiMultimodalMediaInput | null>(null);
  const [isRecordingVideo, setIsRecordingVideo] = useState<boolean>(false);
  const [videoRecorderError, setVideoRecorderError] = useState<string | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [showPhoneModal, setShowPhoneModal] = useState<boolean>(false);
  const [phoneModalTab, setPhoneModalTab] = useState<'call' | 'ivr'>('call');
  const [callerPhone, setCallerPhone] = useState<string>('');
  const [phoneTranscript, setPhoneTranscript] = useState<string>('');
  const [returnViaWhatsapp, setReturnViaWhatsapp] = useState<boolean>(true);
  const [mmSubmitting, setMmSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (nav?.selectedChatRoleKey && nav.selectedChatRoleKey !== activeRoleKey) {
      setActiveRoleKey(nav.selectedChatRoleKey);
    }
  }, [nav?.selectedChatRoleKey, activeRoleKey]);

  useEffect(() => {
    if (nav?.pendingChatPrompt) {
      setInputMessage(nav.pendingChatPrompt);
      nav.clearPendingChatPrompt?.();
    }
  }, [nav?.pendingChatPrompt, nav]);

  const handleSelectRole = (nextRoleKey: string) => {
    setActiveRoleKey(nextRoleKey);
    nav?.setSelectedChatRoleKey?.(nextRoleKey);
    setRevisionOfTaskId(null);
  };

  const activeRole = CANONICAL_500_ROLES.find(r => r.role_key === activeRoleKey) || CANONICAL_500_ROLES[0];
  const activeHiredInstance = hiredTeam.find(i => i.roleKey === activeRoleKey);
  const customEmployeeName =
    typeof activeHiredInstance?.customName === 'string' && activeHiredInstance.customName.trim()
      ? activeHiredInstance.customName.trim()
      : null;
  const canonicalEmployeeName = activeRole ? translateRoleName(activeRole.display_name) : activeRoleKey;
  const displayEmployeeName = customEmployeeName || canonicalEmployeeName;
  const companyLabel = nav?.activeCompanyName || tenantName;

  const handleRenameActiveEmployee = async () => {
    const instId = activeHiredInstance?.instanceId || activeHiredInstance?.id;
    if (!instId) return;
    const answer = await requestPrompt(
      `Atribuir nome personalizado para "${canonicalEmployeeName}" (vazio repõe o nome da função):`,
      customEmployeeName || ''
    );
    if (answer === null) return;
    const normalized = answer.trim() ? answer.trim().slice(0, 80) : null;
    try {
      const updated = await apiClient.renameHiredEmployee(String(instId), normalized);
      setHiredTeam(prev =>
        prev.map(i =>
          String(i.instanceId || i.id) === String(instId)
            ? { ...i, customName: updated.customName ?? normalized, updatedAt: updated.updatedAt }
            : i
        )
      );
      notify({
        title: normalized ? 'Funcionário renomeado' : 'Nome personalizado removido',
        description: normalized ? `${normalized} (${canonicalEmployeeName})` : canonicalEmployeeName,
        variant: 'success'
      });
    } catch (err) {
      notify({
        title: 'Erro ao renomear funcionário',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    }
  };

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return CANONICAL_500_ROLES;
    const matches = CANONICAL_500_ROLES.filter(r =>
      translateRoleName(r.display_name).toLowerCase().includes(q) ||
      translateDepartment(r.department).toLowerCase().includes(q) ||
      r.role_key.toLowerCase().includes(q) ||
      r.display_name.toLowerCase().includes(q)
    );
    if (matches.some(r => r.role_key === activeRoleKey)) return matches;
    return activeRole ? [activeRole, ...matches] : matches;
  }, [roleSearch, activeRoleKey, activeRole]);

  const quickPrompts = useMemo(() => {
    const steps = evalData?.sop?.steps;
    if (steps && steps.length > 0) {
      return steps.slice(0, 3).map(step => `${step} para ${companyLabel}.`);
    }
    return DEFAULT_QUICK_PROMPTS;
  }, [evalData?.sop?.steps, companyLabel]);

  const buildDeliveryTarget = (): ApiDeliveryTarget => {
    const channels: ApiDeliveryChannel[] = ['IN_APP'];
    if (sendByEmail && deliveryEmail.trim()) channels.push('EMAIL');
    if (sendByWhatsapp && deliveryWhatsapp.trim()) channels.push('WHATSAPP');
    const attachFormat: ApiDeliveryTarget['attachFormat'] =
      selectedOutput === 'XLSX' ? 'xlsx' : selectedOutput === 'DOCX' ? 'docx' : 'pdf';
    return {
      channels,
      attachFormat,
      ...(sendByEmail && deliveryEmail.trim() ? { email: deliveryEmail.trim() } : {}),
      ...(sendByWhatsapp && deliveryWhatsapp.trim() ? { whatsapp: deliveryWhatsapp.trim() } : {})
    };
  };

  useEffect(() => {
    if (!apiClient.getToken()) {
      setChannelsStatus(null);
      setHiredTeam([]);
      return;
    }
    apiClient.getDeliveryChannelsStatus()
      .then(res => setChannelsStatus(res))
      .catch(() => setChannelsStatus(null));
    apiClient.listHiredEmployees()
      .then(res => setHiredTeam(res.instances || []))
      .catch(() => setHiredTeam([]));
    apiClient.getMultimodalChannelsStatus()
      .then(res => setMmStatus(res))
      .catch(() => setMmStatus(null));
    apiClient.listDocumentTemplates()
      .then(res => {
        if (Array.isArray(res.templates) && res.templates.length > 0) {
          setDocTemplates(res.templates);
          const matched = res.templates.find(t => t.key === 'RELATORIO_GESTAO') || res.templates[0];
          if (matched) {
            setComplexChapters(pickTemplateChapters(matched, 4));
          }
        }
      })
      .catch(() => { /* fallback local mantém-se activo */ });
  }, []);

  useEffect(() => {
    let active = true;
    if (!apiClient.getToken()) {
      setEvalData(null);
      return;
    }
    apiClient.getEmployeeEvaluation(activeRoleKey)
      .then(res => {
        if (active) setEvalData(res);
      })
      .catch(() => {
        if (active) setEvalData(null);
      });
  return () => {
      active = false;
    };
  }, [activeRoleKey]);

  useEffect(() => {
    let mounted = true;
    const loadHistory = async () => {
      const welcomeMsg: ChatMessage = {
        id: `welcome_${activeRoleKey}`,
        sender: 'system',
        text: `[sistema] Sessão ligada à API (${apiClient.baseUrl}) para "${displayEmployeeName}" (${activeRole?.risk?.level || 'R2'} / ${translateApprovalPolicy(activeRole?.approval_policy || 'AP.NONE')}).`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: 'event'
      };
      if (!apiClient.getToken()) {
        if (mounted) setMessages([welcomeMsg]);
        return;
      }
      try {
        const resp = await apiClient.listChatMessages(activeRoleKey);
        if (!mounted) return;
        const sortedRaw = [...(resp.messages || [])].sort((a, b) => {
          const ta = Date.parse(String(a.createdAt || '')) || 0;
          const tb = Date.parse(String(b.createdAt || '')) || 0;
          if (ta !== tb) return ta - tb;
          const sa = a.sender === 'user' ? 0 : 1;
          const sb = b.sender === 'user' ? 0 : 1;
          if (sa !== sb) return sa - sb;
          return String(a.id || '').localeCompare(String(b.id || ''));
        });
        const history: ChatMessage[] = sortedRaw.map((m: ApiChatMessageRecord) => ({
          id: m.id,
          sender: m.sender === 'user' ? 'user' : 'employee',
          text: m.text,
          timestamp: m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
          type: 'text',
          taskId: m.taskId,
          ...(m.isComplexDocument
            ? {
                contextMetadata: {
                  isComplexDocument: true,
                  sectionsCount: m.sectionsCount,
                  templateLabel: m.templateLabel
                }
              }
            : {})
        }));
        setMessages(history.length > 0 ? history : [welcomeMsg]);
      } catch {
        if (mounted) setMessages([welcomeMsg]);
      }
    };
    void loadHistory();
  return () => {
      mounted = false;
    };
  }, [activeRoleKey, displayEmployeeName, activeRole?.risk?.level, activeRole?.approval_policy]);

  const processSelectedFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).slice(0, 5);
    if (files.length === 0) return;

    const maxBytes = 10 * 1024 * 1024; // 10 MB
    const token = apiClient.getToken();

    setUploadingDoc(true);
    try {
      for (const file of files) {
        if (file.size > maxBytes) {
          notify({
            title: 'Ficheiro demasiado grande',
            description: `"${file.name}" excede o limite de 10 MB.`,
            variant: 'warning'
          });
          continue;
        }

        if (token) {
          try {
            const base64Data = await fileToBase64(file);
            const saved = await apiClient.uploadDocument({
              name: file.name,
              mimeType: file.type || undefined,
              base64Data
            });
            setUploadedDocs(prev => [...prev.filter(d => d.name !== saved.name), saved].slice(0, 5));
            notify({
              title: `${saved.kind} carregado (${Math.max(1, Math.round(saved.sizeBytes / 1024))} KB)`,
              description: `${saved.name} · ${saved.summary}`,
              variant: 'success'
            });
          } catch (err) {
            notify({
              title: `Erro ao carregar "${file.name}"`,
              description: err instanceof Error ? err.message : 'Formato inválido ou falha na API',
              variant: 'error'
            });
          }
        } else {
          const isText = /\.(txt|csv|tsv|md|json|xml|log)$/i.test(file.name);
          if (!isText) {
            notify({
              title: 'Inicie sessão para PDF / Excel / Word / Imagens',
              description: 'O envio e extracção binária requer autenticação na API.',
              variant: 'warning'
            });
            continue;
          }
          const content = await file.text();
          setAttachments(prev => [
            ...prev.filter(a => a.name !== file.name),
            { name: file.name, content, mimeType: file.type || 'text/plain' }
          ].slice(0, 5));
          notify({ title: 'Anexo de texto adicionado localmente', description: file.name, variant: 'info' });
        }
      }
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    await processSelectedFiles(files);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const userPrompt = inputMessage.trim();
    if (!userPrompt || isSending) return;

    const currentAttachments = [...attachments];
    const currentDocs = [...uploadedDocs];
    const currentDocIds = currentDocs.map(d => d.documentId);
    const currentRevisionId = revisionOfTaskId;
    const isComplexMode = sendAs === 'complex';
    const activeTemplate = docTemplates.find(t => t.key === complexTemplateKey) || docTemplates[0];
    const cleanChapters = complexChapters.map(s => s.trim()).filter(Boolean).slice(0, 20);
    const effectiveChaptersCount = cleanChapters.length >= 2 ? cleanChapters.length : complexMaxSections;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const allNames = [
      ...currentDocs.map(d => `${d.name} [${d.kind}]`),
      ...currentAttachments.map(a => a.name)
    ];
    const attachmentNote = allNames.length > 0
      ? `\n\n📎 Documentos (${allNames.length}): ${allNames.join(', ')}`
      : '';
    const modePrefix = isComplexMode
      ? `[Documento Complexo · ${activeTemplate?.label || complexTemplateKey} · ${effectiveChaptersCount} capítulos]\n`
      : '';

    setMessages(prev => [
      ...prev,
      {
        id: `u_${Date.now()}`,
        sender: 'user',
        text: `${modePrefix}${userPrompt}${attachmentNote}`,
        timestamp: nowLabel,
        type: 'text'
      }
    ]);
    setInputMessage('');
    setAttachments([]);
    setUploadedDocs([]);
    setRevisionOfTaskId(null);
    setIsSending(true);

    const stopProgressPolling = () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    };
    let progressId: string | undefined;
    if (isComplexMode && apiClient.getToken()) {
      progressId = `cprog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const trackedId = progressId;
      setComplexProgress({
        progressId: trackedId,
        taskId: '',
        roleKey: activeRoleKey,
        templateKey: complexTemplateKey,
        templateLabel: activeTemplate?.label || complexTemplateKey,
        status: 'INITIALIZING',
        currentChapter: 0,
        totalChapters: effectiveChaptersCount,
        currentTitle: cleanChapters[0] || '',
        percent: 4,
        chapters: (cleanChapters.length >= 2 ? cleanChapters : pickTemplateChapters(activeTemplate, effectiveChaptersCount)).map((title, idx) => ({
          index: idx + 1,
          title,
          status: 'PENDING'
        })),
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      stopProgressPolling();
      progressTimerRef.current = setInterval(() => {
        apiClient.getComplexDocumentProgress(trackedId)
          .then(st => {
            setComplexProgress(st);
            if (st.status === 'COMPLETED' || st.status === 'FAILED' || st.status === 'PENDING_HUMAN_APPROVAL') {
              stopProgressPolling();
            }
          })
          .catch(() => { /* ignora 404 inicial durante os primeiros ms */ });
      }, 1000);
    }

    let keepSendingForAsync = false;
    try {
      const delivery = buildDeliveryTarget();
      const shouldAsync = isComplexMode && effectiveChaptersCount > 6;
      const result = isComplexMode
        ? await apiClient.executeComplexDocument(activeRoleKey, {
            title: selectedTask !== 'Nova Tarefa Operacional' ? selectedTask : activeTemplate?.label,
            instruction: userPrompt,
            templateKey: complexTemplateKey,
            ...(cleanChapters.length >= 2 ? { sections: cleanChapters } : {}),
            maxSections: effectiveChaptersCount,
            outputFormat: selectedOutput,
            ...(progressId ? { progressId } : {}),
            asyncMode: shouldAsync,
            depthMode: shouldAsync ? 'LONG_FORM' : 'STANDARD',
            delivery,
            ...(currentAttachments.length > 0 ? { attachments: currentAttachments } : {}),
            ...(currentDocIds.length > 0 ? { documentIds: currentDocIds } : {}),
            enableWebSearch
          })
        : await apiClient.executeEmployee(activeRoleKey, {
            title: selectedTask,
            instruction: userPrompt,
            delivery,
            ...(currentAttachments.length > 0 ? { attachments: currentAttachments } : {}),
            ...(currentDocIds.length > 0 ? { documentIds: currentDocIds } : {}),
            ...(currentRevisionId ? { revisionOfTaskId: currentRevisionId } : {}),
            outputFormat: selectedOutput,
            enableWebSearch
          });

      const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      if (result.status === 'ACCEPTED_ASYNC' && (result.progressId || progressId)) {
        keepSendingForAsync = true;
        const asyncProgressId = result.progressId || progressId!;
        stopProgressPolling();
        progressTimerRef.current = setInterval(() => {
          apiClient.getComplexDocumentProgress(asyncProgressId)
            .then(st => {
              setComplexProgress(st);
              if (st.status === 'COMPLETED' && st.result) {
                stopProgressPolling();
                setComplexProgress(null);
                setIsSending(false);
                const finalRes = st.result;
                setMessages(prev => [
                  ...prev,
                  {
                    id: `e_${Date.now()}`,
                    sender: 'employee',
                    type: 'text',
                    taskId: finalRes.taskId,
                    deliveries: finalRes.deliveries || [],
                    contextMetadata: finalRes.contextMetadata,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    text: finalRes.execution?.output || `Relatório longo concluído (${finalRes.taskId}).`
                  }
                ]);
                notify({
                  title: 'Relatório Longo Concluído',
                  description: `${st.totalChapters} capítulos · Tarefa ${finalRes.taskId}`,
                  variant: 'success'
                });
              } else if (st.status === 'FAILED') {
                stopProgressPolling();
                setComplexProgress(null);
                setIsSending(false);
                notify({
                  title: 'Falha no relatório longo',
                  description: st.error || 'Erro durante geração em segundo plano.',
                  variant: 'error'
                });
              }
            })
            .catch(() => { /* ignora erro transitório */ });
        }, 1500);
        notify({
          title: 'Geração assíncrona iniciada',
          description: `${result.totalChapters || effectiveChaptersCount} capítulos em segundo plano (sem limite de 120s).`,
          variant: 'info'
        });
      } else if (result.status === 'PENDING_HUMAN_APPROVAL') {
        setMessages(prev => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            sender: 'approval',
            type: 'approval',
            approvalId: result.approvalId,
            originalInstruction: userPrompt,
            originalDocumentIds: currentDocIds,
            ...(isComplexMode
              ? {
                  originalComplexTemplateKey: complexTemplateKey,
                  originalComplexMaxSections: effectiveChaptersCount,
                  ...(cleanChapters.length >= 2 ? { originalComplexSections: cleanChapters } : {})
                }
              : {}),
            approvalState: 'PENDING',
            timestamp: ts,
            text: result.message || `Execução retida (${result.riskLevel} / ${result.approvalPolicy}). Aprovação humana obrigatória antes de concluir.`
          }
        ]);
        notify({
          title: 'Aprovação Humana Necessária',
          description: `ID: ${result.approvalId || result.taskId}`,
          variant: 'warning'
        });
      } else {
        setMessages(prev => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            sender: 'employee',
            type: 'text',
            taskId: result.taskId,
            deliveries: result.deliveries || [],
            contextMetadata: result.contextMetadata,
            timestamp: ts,
            text: result.execution?.output || `Tarefa ${result.taskId} concluída com sucesso (${result.execution?.provider || 'API'}).`
          }
        ]);
        const extCount = (result.deliveries || []).filter(d => d.channel !== 'IN_APP').length;
        notify({
          title: 'Execução Concluída',
          description: extCount > 0 ? `Tarefa ${result.taskId} · ${extCount} entrega(s) externa(s) registada(s)` : `Tarefa ${result.taskId}`,
          variant: 'success'
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha na comunicação com a API';
      setMessages(prev => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: 'system',
          type: 'event',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: `[erro] ${message}. Verifique a sessão SSO / Teste Local na barra superior.`
        }
      ]);
      notify({
        title: 'Erro ao Executar Instrução',
        description: message,
        variant: 'error'
      });
    } finally {
      if (!keepSendingForAsync) {
        stopProgressPolling();
        setComplexProgress(null);
        setIsSending(false);
      }
    }
  };

  const handleApproveAndRun = async (msg: ChatMessage) => {
    if (!msg.approvalId || !msg.originalInstruction || isSending) return;
    setIsSending(true);
    const stopProgressPolling = () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    };
    let progressId: string | undefined;
    if (msg.originalComplexTemplateKey && apiClient.getToken()) {
      const tpl = docTemplates.find(t => t.key === msg.originalComplexTemplateKey) || docTemplates[0];
      const secList = msg.originalComplexSections && msg.originalComplexSections.length >= 2
        ? msg.originalComplexSections
        : pickTemplateChapters(tpl, msg.originalComplexMaxSections || 4);
      progressId = `cprog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const trackedId = progressId;
      setComplexProgress({
        progressId: trackedId,
        taskId: '',
        roleKey: activeRoleKey,
        templateKey: msg.originalComplexTemplateKey,
        templateLabel: tpl?.label || msg.originalComplexTemplateKey,
        status: 'INITIALIZING',
        currentChapter: 0,
        totalChapters: secList.length,
        currentTitle: secList[0] || '',
        percent: 4,
        chapters: secList.map((title, idx) => ({ index: idx + 1, title, status: 'PENDING' })),
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      stopProgressPolling();
      progressTimerRef.current = setInterval(() => {
        apiClient.getComplexDocumentProgress(trackedId)
          .then(st => {
            setComplexProgress(st);
            if (st.status === 'COMPLETED' || st.status === 'FAILED') {
              stopProgressPolling();
            }
          })
          .catch(() => { /* ignora 404 inicial */ });
      }, 1000);
    }
    let keepSendingForAsync = false;
    try {
      await apiClient.decideApproval(msg.approvalId, 'APPROVED');
      setMessages(prev => prev.map(m => (m.id === msg.id ? { ...m, approvalState: 'APPROVED' } : m)));
      const secCount = msg.originalComplexSections?.length || msg.originalComplexMaxSections || 4;
      const shouldAsync = Boolean(msg.originalComplexTemplateKey && secCount > 6);
      const result = msg.originalComplexTemplateKey
        ? await apiClient.executeComplexDocument(activeRoleKey, {
            title: selectedTask !== 'Nova Tarefa Operacional' ? selectedTask : undefined,
            instruction: msg.originalInstruction,
            templateKey: msg.originalComplexTemplateKey,
            ...(msg.originalComplexSections && msg.originalComplexSections.length >= 2
              ? { sections: msg.originalComplexSections }
              : {}),
            maxSections: msg.originalComplexMaxSections || 4,
            ...(progressId ? { progressId } : {}),
            asyncMode: shouldAsync,
            depthMode: shouldAsync ? 'LONG_FORM' : 'STANDARD',
            approvalId: msg.approvalId,
            delivery: buildDeliveryTarget(),
            ...(msg.originalDocumentIds && msg.originalDocumentIds.length > 0
              ? { documentIds: msg.originalDocumentIds }
              : {}),
            outputFormat: selectedOutput,
            enableWebSearch
          })
        : await apiClient.executeEmployee(activeRoleKey, {
            title: selectedTask,
            instruction: msg.originalInstruction,
            approvalId: msg.approvalId,
            delivery: buildDeliveryTarget(),
            ...(msg.originalDocumentIds && msg.originalDocumentIds.length > 0
              ? { documentIds: msg.originalDocumentIds }
              : {}),
            outputFormat: selectedOutput,
            enableWebSearch
          });
      if (result.status === 'ACCEPTED_ASYNC' && (result.progressId || progressId)) {
        keepSendingForAsync = true;
        const asyncProgressId = result.progressId || progressId!;
        stopProgressPolling();
        progressTimerRef.current = setInterval(() => {
          apiClient.getComplexDocumentProgress(asyncProgressId)
            .then(st => {
              setComplexProgress(st);
              if (st.status === 'COMPLETED' && st.result) {
                stopProgressPolling();
                setComplexProgress(null);
                setIsSending(false);
                const finalRes = st.result;
                setMessages(prev => [
                  ...prev,
                  {
                    id: `e_${Date.now()}`,
                    sender: 'employee',
                    type: 'text',
                    taskId: finalRes.taskId,
                    deliveries: finalRes.deliveries || [],
                    contextMetadata: finalRes.contextMetadata,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    text: finalRes.execution?.output || `Execução aprovada e concluída (${finalRes.taskId}).`
                  }
                ]);
                notify({ title: 'Relatório longo aprovado e concluído', description: `Tarefa ${finalRes.taskId}`, variant: 'success' });
              } else if (st.status === 'FAILED') {
                stopProgressPolling();
                setComplexProgress(null);
                setIsSending(false);
                notify({ title: 'Erro na execução assíncrona', description: st.error || 'Falha na API', variant: 'error' });
              }
            })
            .catch(() => { /* ignora */ });
        }, 1500);
        notify({ title: 'Aprovado · Geração em segundo plano', description: `${result.totalChapters || secCount} capítulos iniciados.`, variant: 'info' });
      } else {
        setMessages(prev => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            sender: 'employee',
            type: 'text',
            taskId: result.taskId,
            deliveries: result.deliveries || [],
            contextMetadata: result.contextMetadata,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            text: result.execution?.output || `Execução aprovada e concluída (${result.taskId}).`
          }
        ]);
        notify({ title: 'Aprovado e executado', description: `Tarefa ${result.taskId}`, variant: 'success' });
      }
    } catch (err) {
      notify({ title: 'Erro ao aprovar', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      if (!keepSendingForAsync) {
        stopProgressPolling();
        setComplexProgress(null);
        setIsSending(false);
      }
    }
  };

  const handleRejectApproval = async (msg: ChatMessage) => {
    if (!msg.approvalId) return;
    try {
      await apiClient.decideApproval(msg.approvalId, 'REJECTED');
      setMessages(prev => prev.map(m => (m.id === msg.id ? { ...m, approvalState: 'REJECTED' } : m)));
      notify({ title: 'Execução rejeitada', description: `Aprovação ${msg.approvalId} cancelada.`, variant: 'warning' });
    } catch (err) {
      notify({ title: 'Erro ao rejeitar', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    }
  };

  const handleDeliverOnDemand = async (msg: ChatMessage, channel: 'EMAIL' | 'WHATSAPP') => {
    if (!msg.taskId) return;
    let recipient = channel === 'EMAIL' ? deliveryEmail.trim() : deliveryWhatsapp.trim();
    if (!recipient) {
      const promptLabel = channel === 'EMAIL'
        ? 'Indique o endereço de Email de destino:'
        : 'Indique o número WhatsApp internacional (ex: +244 923 111 222):';
      const entered = await requestPrompt(promptLabel);
      if (!entered || !entered.trim()) return;
      recipient = entered.trim();
      if (channel === 'EMAIL') setDeliveryEmail(recipient);
      else setDeliveryWhatsapp(recipient);
    }

    const busyKey = `${msg.id}_${channel}`;
    setDeliveringKey(busyKey);
    try {
      const attachFormat: ApiDeliveryTarget['attachFormat'] =
        selectedOutput === 'XLSX' ? 'xlsx' : selectedOutput === 'DOCX' ? 'docx' : 'pdf';
      const res = await apiClient.deliverTaskResult(msg.taskId, {
        channels: [channel],
        attachFormat,
        ...(channel === 'EMAIL' ? { email: recipient } : { whatsapp: recipient })
      });
      if (res.channelsStatus) setChannelsStatus(res.channelsStatus);
      setMessages(prev => prev.map(m => (
        m.id === msg.id
          ? { ...m, deliveries: [...(m.deliveries || []), ...(res.deliveries || [])] }
          : m
      )));
      const first = res.deliveries?.[0];
      const st = first ? formatDeliveryStatusPt(first.status) : { label: 'Registado' };
      const attNote = first?.attachmentFileName ? ` · Anexo: ${first.attachmentFileName}` : '';
      notify({
        title: `${formatChannelLabelPt(channel)}: ${st.label}`,
        description: `${first?.reason || `Destino: ${first?.recipient || recipient}`}${attNote}`,
        variant: first?.status === 'DELIVERED' ? 'success' : first?.status === 'FAILED' ? 'error' : 'warning'
      });
    } catch (err) {
      notify({
        title: `Erro ao entregar por ${formatChannelLabelPt(channel)}`,
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setDeliveringKey(null);
    }
  };

  const handleExportTask = async (msg: ChatMessage, format: 'pdf' | 'xlsx' | 'docx' | 'txt') => {
    if (!msg.taskId) return;
    if (!apiClient.getToken()) {
      downloadTextResult(msg.taskId, msg.text, displayEmployeeName);
      return;
    }
    const key = `${msg.id}_${format}`;
    setExportingKey(key);
    try {
      const exported = await apiClient.exportTaskFile(msg.taskId, format);
      notify({
        title: `Ficheiro ${format.toUpperCase()} gerado com sucesso`,
        description: `${exported.fileName} (${Math.max(1, Math.round(exported.sizeBytes / 1024))} KB)${exported.sha256 ? ` · ${exported.sha256.slice(0, 18)}...` : ''}`,
        variant: 'success'
      });
    } catch (err) {
      notify({
        title: `Erro ao exportar ${format.toUpperCase()}`,
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setExportingKey(null);
    }
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify({ title: 'Texto copiado para a área de transferência', variant: 'success' });
    } catch {
      notify({ title: 'Não foi possível copiar automaticamente', variant: 'warning' });
    }
  };

  const handleFeedback = async (msg: ChatMessage, rating: 'APPROVED' | 'REVISION_REQUESTED') => {
    if (!msg.taskId) return;
    let comment: string | undefined;
    if (rating === 'REVISION_REQUESTED') {
      const note = await requestPrompt('Indique o que pretende ajustar ou complementar neste resultado:');
      if (!note || !note.trim()) return;
      comment = note.trim();
    }

    setFeedbackBusyId(`${msg.id}_${rating}`);
    try {
      await apiClient.submitTaskFeedback(msg.taskId, { rating, comment });
      setMessages(prev => prev.map(m => (m.id === msg.id ? { ...m, feedbackRating: rating } : m)));
      if (rating === 'APPROVED') {
        notify({ title: 'Avaliação positiva registada', description: `Tarefa ${msg.taskId}`, variant: 'success' });
      } else {
        setRevisionOfTaskId(msg.taskId);
        setInputMessage(`[Revisão de ${msg.taskId}] ${comment}`);
        notify({ title: 'Pedido de revisão preparado', description: 'Reveja o texto no campo abaixo e clique Enviar.', variant: 'info' });
      }
    } catch (err) {
      notify({
        title: 'Erro ao registar feedback',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setFeedbackBusyId(null);
    }
  };

  const handleSpeakResult = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      notify({ title: 'Leitura por voz não suportada neste browser', variant: 'warning' });
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 1200));
      utterance.lang = 'pt-PT';
      window.speechSynthesis.speak(utterance);
      notify({ title: 'A reproduzir resultado por voz...', variant: 'info' });
    } catch {
      notify({ title: 'Não foi possível iniciar a reprodução de áudio', variant: 'warning' });
    }
  };

  const stopCameraStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
  };

  const toggleVoiceDictation = (target: 'composer' | 'phone' = 'composer') => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    if (target === 'composer') setShowVoiceBar(true);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      notify({
        title: 'Ditado ao vivo indisponível neste browser',
        description: 'Use Chrome/Edge para ditado por microfone ou carregue um ficheiro de áudio.',
        variant: 'warning'
      });
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'pt-PT';
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = (ev: BrowserSpeechRecognitionEvent) => {
        const lastIdx = ev.results.length - 1;
        const phrase = ev.results[lastIdx]?.[0]?.transcript?.trim();
        if (!phrase) return;
        if (target === 'phone') {
          setPhoneTranscript(prev => (prev ? `${prev} ${phrase}` : phrase));
        } else {
          setInputMessage(prev => (prev ? `${prev} ${phrase}` : phrase));
        }
      };
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      notify({ title: 'Microfone activo (pt-PT)', description: 'Fale a instrução para transcrever automaticamente.', variant: 'info' });
    } catch {
      setIsListening(false);
      notify({ title: 'Não foi possível aceder ao microfone', variant: 'error' });
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      notify({ title: 'Ficheiro de áudio acima de 4 MB', variant: 'warning' });
      return;
    }
    try {
      const base64Data = await fileToBase64(file);
      setVoiceMedia({
        fileName: file.name,
        mimeType: file.type || 'audio/webm',
        sizeBytes: file.size,
        base64Data
      });
      setShowVoiceBar(true);
      notify({ title: 'Áudio carregado', description: `${file.name} (${Math.round(file.size / 1024)} KB)`, variant: 'success' });
    } catch {
      notify({ title: 'Falha ao ler ficheiro de áudio', variant: 'error' });
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      notify({ title: 'Ficheiro de vídeo acima de 6 MB', variant: 'warning' });
      return;
    }
    try {
      const base64Data = await fileToBase64(file);
      setVideoMedia({
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        sizeBytes: file.size,
        base64Data
      });
      notify({ title: 'Vídeo carregado', description: `${file.name} (${Math.round(file.size / 1024)} KB)`, variant: 'success' });
    } catch {
      notify({ title: 'Falha ao ler ficheiro de vídeo', variant: 'error' });
    }
  };

  const handleStartVideoRecording = async () => {
    setVideoRecorderError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVideoRecorderError('Câmara indisponível neste browser. Carregue um ficheiro de vídeo (.mp4, .webm, .mov).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      mediaStreamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        await videoPreviewRef.current.play().catch(() => {});
      }
      videoChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = ev => {
        if (ev.data.size > 0) videoChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(videoChunksRef.current, { type: 'video/webm' });
        const base64Data = await fileToBase64(blob);
        setVideoMedia({
          fileName: `gravacao_video_${Date.now()}.webm`,
          mimeType: 'video/webm',
          sizeBytes: blob.size,
          base64Data
        });
        stopCameraStream();
        setIsRecordingVideo(false);
        notify({ title: 'Gravação de vídeo concluída', description: `${Math.round(blob.size / 1024)} KB`, variant: 'success' });
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVideo(true);
    } catch {
      setVideoRecorderError('Não foi possível abrir a câmara/microfone (permissão negada ou sem dispositivo). Use o carregamento de ficheiro.');
      stopCameraStream();
      setIsRecordingVideo(false);
    }
  };

  const handleStopVideoRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopCameraStream();
      setIsRecordingVideo(false);
    }
  };

  const submitMultimodalChannel = async (
    channel: ApiIntakeChannel,
    payload: { transcript: string; callerPhone?: string; returnViaWhatsapp?: boolean; media?: ApiMultimodalMediaInput }
  ) => {
    if (mmSubmitting) return;
    setMmSubmitting(true);
    const labelPt = channel === 'VOICE' ? 'Voz' : channel === 'VIDEO' ? 'Vídeo' : 'Telefone';
    const userPreview = [
      `[Entrada via ${labelPt}]`,
      payload.callerPhone ? `Tel: ${payload.callerPhone}` : '',
      payload.media?.fileName ? `Ficheiro: ${payload.media.fileName}` : ''
    ].filter(Boolean).join(' · ');

    setMessages(prev => [
      ...prev,
      {
        id: `u_mm_${Date.now()}`,
        sender: 'user',
        text: `${userPreview}\n${payload.transcript || '(a transcrever ficheiro multimédia no servidor...)'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: 'text'
      }
    ]);

    try {
      const result = await apiClient.submitMultimodalIntake({
        channel,
        roleKey: activeRoleKey,
        title: selectedTask,
        transcript: payload.transcript,
        callerPhone: payload.callerPhone,
        returnViaWhatsapp: payload.returnViaWhatsapp,
        delivery: buildDeliveryTarget(),
        media: payload.media
      });

      const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (result.status === 'PENDING_HUMAN_APPROVAL') {
        setMessages(prev => [
          ...prev,
          {
            id: `a_mm_${Date.now()}`,
            sender: 'approval',
            type: 'approval',
            approvalId: result.approvalId,
            originalInstruction: payload.transcript,
            approvalState: 'PENDING',
            timestamp: ts,
            text: result.message || 'Entrada multimodal registada; aprovação humana obrigatória.'
          }
        ]);
        notify({ title: `Tarefa por ${labelPt} retida (HITL)`, description: result.approvalId || result.taskId, variant: 'warning' });
      } else {
        setMessages(prev => [
          ...prev,
          {
            id: `e_mm_${Date.now()}`,
            sender: 'employee',
            type: 'text',
            taskId: result.taskId,
            deliveries: result.deliveries || [],
            contextMetadata: result.contextMetadata,
            timestamp: ts,
            text: result.execution?.output || `Tarefa ${result.taskId} concluída.`
          }
        ]);
        notify({ title: `Tarefa atribuída por ${labelPt}`, description: `${result.taskId} · ${result.intake.mediaSha256.slice(0, 18)}...`, variant: 'success' });
      }

      if (channel === 'VOICE') {
        setVoiceMedia(null);
        setInputMessage('');
        setShowVoiceBar(false);
      } else if (channel === 'VIDEO') {
        setVideoMedia(null);
        setVideoTranscript('');
        stopCameraStream();
        setShowVideoModal(false);
      } else {
        setPhoneTranscript('');
        setShowPhoneModal(false);
      }
    } catch (err) {
      const msgErr = err instanceof Error ? err.message : 'Falha na entrada multimodal';
      notify({ title: `Erro na entrada por ${labelPt}`, description: msgErr, variant: 'error' });
      setMessages(prev => [
        ...prev,
        {
          id: `err_mm_${Date.now()}`,
          sender: 'system',
          type: 'event',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: `[erro ${labelPt}] ${msgErr}`
        }
      ]);
    } finally {
      setMmSubmitting(false);
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: 'clamp(480px, 66vh, 640px)',
      minHeight: '480px',
      background: isDark ? 'rgba(8, 13, 28, 0.84)' : '#ffffff',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
      border: isDark ? '1px solid rgba(148, 163, 184, 0.16)' : '1px solid rgba(15, 23, 42, 0.1)',
      borderRadius: '20px',
      overflow: 'hidden',
      boxShadow: isDark ? '0 20px 56px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)' : '0 12px 36px rgba(15,23,42,0.07)'
    }}>
      {/* HEADER DO CHATBOX */}
      <div style={{
        padding: '14px 18px',
        borderBottom: isDark ? '1px solid rgba(148, 163, 184, 0.12)' : '1px solid #e2e8f0',
        background: isDark ? 'linear-gradient(90deg, rgba(16, 25, 48, 0.9) 0%, rgba(10, 16, 32, 0.88) 100%)' : '#f8fafc',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 55%, #7c3aed 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            flexShrink: 0,
            boxShadow: '0 0 20px rgba(99, 102, 241, 0.42)'
          }}>
            <Cpu size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: '0.98rem', color: isDark ? '#f8fafc' : '#0f172a' }}>{displayEmployeeName}</span>
              {customEmployeeName && (
                <span style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', background: isDark ? 'rgba(56, 189, 248, 0.14)' : '#e0f2fe', color: isDark ? '#7dd3fc' : '#0369a1', fontWeight: 700 }}>
                  {canonicalEmployeeName}
                </span>
              )}
              {activeHiredInstance && (
                <button
                  type="button"
                  onClick={() => { void handleRenameActiveEmployee(); }}
                  title="Renomear este funcionário"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    border: isDark ? '1px solid rgba(56,189,248,0.35)' : '1px solid #bae6fd',
                    background: isDark ? 'rgba(56,189,248,0.1)' : '#f0f9ff',
                    color: isDark ? '#7dd3fc' : '#0369a1',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  <Pencil size={11} /> Renomear
                </button>
              )}
              <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '6px', background: isDark ? 'rgba(59, 130, 246, 0.2)' : '#dbeafe', color: isDark ? '#60a5fa' : '#1d4ed8', fontWeight: 700 }}>
                {activeRole ? `#${activeRole.id}` : employeeCode} · {activeRole?.risk?.level || 'R2'}
              </span>
              {activeRole?.approval_policy === 'AP.HUMAN_REQUIRED' && (
                <span style={{ fontSize: '0.67rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(234,179,8,0.2)', color: isDark ? '#fef08a' : '#854d0e', fontWeight: 700 }}>
                  HITL Obrigatório
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.75rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span>{companyLabel}</span>
              <span>•</span>
              <span>{activeRole ? translateDepartment(activeRole.department) : 'Operações'}</span>
              <span>•</span>
              <span style={{ color: '#10b981', fontWeight: 700 }}>● API</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 8px',
            borderRadius: '8px',
            border: isDark ? '1px solid rgba(255,255,255,0.14)' : '1px solid #cbd5e1',
            background: isDark ? '#0f172a' : '#ffffff'
          }}>
            <Search size={13} color="#64748b" />
            <input
              type="text"
              value={roleSearch}
              onChange={e => setRoleSearch(e.target.value)}
              placeholder="Filtrar 500 funções..."
              aria-label="Filtrar funções"
              style={{
                width: '130px',
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: isDark ? '#f8fafc' : '#0f172a',
                fontSize: '0.75rem'
              }}
            />
          </div>

          <select
            value={activeRoleKey}
            onChange={e => handleSelectRole(e.target.value)}
            aria-label="Seleccionar Funcionário de IA"
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1',
              background: isDark ? '#1e293b' : '#ffffff',
              color: isDark ? '#f8fafc' : '#0f172a',
              fontSize: '0.76rem',
              fontWeight: 600,
              maxWidth: '260px',
              outline: 'none'
            }}
          >
            {filteredRoles.map(role => (
              <option key={role.role_key} value={role.role_key}>
                #{role.id} {translateRoleName(role.display_name)} ({role.risk.level}{role.approval_policy === 'AP.HUMAN_REQUIRED' ? ' · HITL' : ''})
              </option>
            ))}
          </select>

          <select
            value={selectedTask}
            onChange={e => setSelectedTask(e.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1',
              background: isDark ? '#1e293b' : '#ffffff',
              color: isDark ? '#f8fafc' : '#0f172a',
              fontSize: '0.76rem',
              fontWeight: 600,
              outline: 'none'
            }}
          >
            <option value="Nova Tarefa Operacional">Nova Tarefa Operacional</option>
            <option value="Análise e Relatório Executivo">Análise e Relatório Executivo</option>
            <option value="Validação de Conformidade">Validação de Conformidade</option>
          </select>

          <select
            data-testid="chat-comm-style-select"
            aria-label="Estilo de comunicação (M08)"
            defaultValue="EXECUTIVO"
            onChange={e => {
              const style = e.target.value;
              void apiClient.upsertCommunicationProfile(activeRoleKey, { style }).catch(() => {
                // Silencioso em modo offline/demo sem PG
              });
              notify({ title: `Estilo de comunicação definido para ${style} (M08).`, variant: 'info' });
            }}
            style={{
              padding: '6px 8px',
              borderRadius: '8px',
              border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1',
              background: isDark ? '#1e293b' : '#ffffff',
              color: isDark ? '#f8fafc' : '#0f172a',
              fontSize: '0.74rem',
              fontWeight: 600,
              outline: 'none'
            }}
          >
            <option value="EXECUTIVO">Estilo: Executivo</option>
            <option value="FORMAL">Estilo: Formal</option>
            <option value="TECNICO">Estilo: Técnico</option>
            <option value="DIDACTICO">Estilo: Didáctico</option>
            <option value="SIMPLIFICADO">Estilo: Simplificado</option>
            <option value="CONSULTIVO">Estilo: Consultivo</option>
          </select>

          <button
            type="button"
            onClick={() => setShowInspector(prev => !prev)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 10px',
              borderRadius: '8px',
              border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1',
              background: showInspector ? (isDark ? 'rgba(59,130,246,0.18)' : '#dbeafe') : 'transparent',
              color: isDark ? '#e2e8f0' : '#0f172a',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {showInspector ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            Painel Contexto
          </button>
        </div>
      </div>

      {/* BARRA MINHA EQUIPA (TROCA RÁPIDA ENTRE CONTRATADOS) */}
      {hiredTeam.length > 0 && (
        <div style={{
          padding: '8px 18px',
          borderBottom: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
          background: isDark ? 'rgba(15,23,42,0.85)' : '#f1f5f9',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          overflowX: 'auto'
        }}>
          <span style={{ fontSize: '0.68rem', fontWeight: 800, color: isDark ? '#94a3b8' : '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
            Minha Equipa ({hiredTeam.length}):
          </span>
          {hiredTeam.map(inst => {
            const rk = String(inst.roleKey || '');
            const isSelected = rk === activeRoleKey;
            const isPaused = inst.status === 'PAUSED';
  return (
              <button
                key={String(inst.instanceId || inst.id || rk)}
                type="button"
                onClick={() => handleSelectRole(rk)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  border: isSelected
                    ? '1px solid #3b82f6'
                    : (isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #cbd5e1'),
                  background: isSelected
                    ? (isDark ? 'rgba(37,99,235,0.28)' : '#dbeafe')
                    : (isDark ? 'rgba(30,41,59,0.7)' : '#ffffff'),
                  color: isSelected
                    ? (isDark ? '#bfdbfe' : '#1d4ed8')
                    : (isDark ? '#cbd5e1' : '#334155'),
                  fontSize: '0.73rem',
                  fontWeight: isSelected ? 800 : 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <span style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: isPaused ? '#f87171' : '#4ade80'
                }} />
                {typeof inst.customName === 'string' && inst.customName.trim()
                  ? `${inst.customName.trim()} · ${translateRoleName(inst.displayName || rk)}`
                  : translateRoleName(inst.displayName || rk)}
              </button>
            );
          })}
        </div>
      )}

      {/* ÁREA PRINCIPAL 2 COLUNAS */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <div style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          borderRight: showInspector ? (isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0') : 'none',
          background: isDark ? 'rgba(15, 23, 42, 0.4)' : '#ffffff'
        }}>
          <div data-testid="chat-messages-list" style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {messages.map(msg => {
              if (msg.type === 'event') {
  return (
                  <div key={msg.id} style={{
                    alignSelf: 'center',
                    padding: '8px 14px',
                    borderRadius: '8px',
                    background: isDark ? 'rgba(30, 41, 59, 0.7)' : '#f1f5f9',
                    border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                    fontSize: '0.75rem',
                    color: isDark ? '#94a3b8' : '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <Database size={14} color="#3b82f6" />
                    <span>{msg.text}</span>
                    <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>{msg.timestamp}</span>
                  </div>
                );
              }

              if (msg.type === 'approval') {
  return (
                  <div key={msg.id} style={{
                    alignSelf: 'center',
                    width: '100%',
                    maxWidth: '580px',
                    padding: '12px 16px',
                    borderRadius: '12px',
                    background: msg.approvalState === 'APPROVED'
                      ? 'rgba(34, 197, 94, 0.14)'
                      : msg.approvalState === 'REJECTED'
                        ? 'rgba(239, 68, 68, 0.14)'
                        : (isDark ? 'rgba(234, 179, 8, 0.12)' : '#fef9c3'),
                    border: msg.approvalState === 'APPROVED'
                      ? '1px solid rgba(34, 197, 94, 0.4)'
                      : msg.approvalState === 'REJECTED'
                        ? '1px solid rgba(239, 68, 68, 0.4)'
                        : '1px solid rgba(234, 179, 8, 0.35)',
                    fontSize: '0.8rem',
                    color: isDark ? '#f8fafc' : '#0f172a',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                      <AlertTriangle size={16} color={msg.approvalState === 'APPROVED' ? '#22c55e' : msg.approvalState === 'REJECTED' ? '#ef4444' : '#eab308'} />
                      <span>
                        {msg.approvalState === 'APPROVED'
                          ? 'Aprovado e Executado'
                          : msg.approvalState === 'REJECTED'
                            ? 'Execução Rejeitada'
                            : 'Gate de Aprovação Humana Necessário'}
                      </span>
                    </div>
                    <div>{msg.text}</div>
                    {msg.approvalState === 'PENDING' && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                        <button
                          type="button"
                          data-testid="chat-approve-inline-btn"
                          disabled={isSending}
                          onClick={() => { void handleApproveAndRun(msg); }}
                          style={{ padding: '5px 12px', borderRadius: '6px', background: '#16a34a', color: '#fff', fontWeight: 700, border: 'none', fontSize: '0.75rem', cursor: 'pointer' }}
                        >
                          Aprovar & Executar
                        </button>
                        <button
                          type="button"
                          disabled={isSending}
                          onClick={() => { void handleRejectApproval(msg); }}
                          style={{ padding: '5px 12px', borderRadius: '6px', background: 'transparent', color: isDark ? '#fca5a5' : '#b91c1c', border: '1px solid rgba(239, 68, 68, 0.45)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Rejeitar
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const isUser = msg.sender === 'user';
  return (
                <div key={msg.id} style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isUser ? 'flex-end' : 'flex-start'
                }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginBottom: '4px',
                    fontSize: '0.72rem',
                    color: isDark ? '#94a3b8' : '#64748b'
                  }}>
                    <span>{isUser ? companyLabel : displayEmployeeName}</span>
                    <span>•</span>
                    <span>{msg.timestamp}</span>
                  </div>
                  <div style={{
                    maxWidth: '84%',
                    padding: '12px 16px',
                    borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                    background: isUser
                      ? 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)'
                      : (isDark ? 'rgba(14, 22, 42, 0.9)' : '#f4f7fc'),
                    color: isUser ? '#ffffff' : (isDark ? '#f1f5f9' : '#0b1120'),
                    border: isUser ? '1px solid rgba(56,189,248,0.35)' : (isDark ? '1px solid rgba(148,163,184,0.16)' : '1px solid #cbd5e1'),
                    borderLeft: isUser ? undefined : '3px solid #38bdf8',
                    fontSize: '0.85rem',
                    lineHeight: '1.52',
                    whiteSpace: 'pre-wrap',
                    boxShadow: isUser ? '0 6px 20px rgba(56,189,248,0.2)' : '0 4px 16px rgba(0,0,0,0.08)'
                  }}>
                    {msg.text}
                  </div>
                  {!isUser && msg.taskId && (
                    <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px', maxWidth: '84%' }}>
                      {msg.contextMetadata && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '0.66rem', color: isDark ? '#94a3b8' : '#475569' }}>
                          {msg.contextMetadata.sopTitle && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: isDark ? 'rgba(59,130,246,0.12)' : '#eff6ff', color: isDark ? '#93c5fd' : '#1d4ed8' }}>
                              SOP: {msg.contextMetadata.sopTitle.replace(/^SOP — /, '')}
                            </span>
                          )}
                          <span style={{ padding: '2px 7px', borderRadius: '6px', background: isDark ? 'rgba(20,184,166,0.12)' : '#f0fdfa', color: isDark ? '#5eead4' : '#0f766e' }}>
                            RAG: {msg.contextMetadata.knowledgeSourcesUsed?.length || 0}
                          </span>
                          <span style={{ padding: '2px 7px', borderRadius: '6px', background: isDark ? 'rgba(139,92,246,0.12)' : '#f5f3ff', color: isDark ? '#c4b5fd' : '#6d28d9' }}>
                            Memória: {msg.contextMetadata.historyMessagesUsed || 0} msgs
                          </span>
                          {(msg.contextMetadata.memoriesUsed?.length || 0) > 0 && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(14,165,233,0.14)', color: isDark ? '#7dd3fc' : '#0369a1', fontWeight: 600 }}>
                              M01: {msg.contextMetadata.memoriesUsed?.length}
                            </span>
                          )}
                          {(msg.contextMetadata.learningRulesApplied?.length || 0) > 0 && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(34,197,94,0.14)', color: isDark ? '#86efac' : '#15803d', fontWeight: 600 }}>
                              M02: {msg.contextMetadata.learningRulesApplied?.length} regras
                            </span>
                          )}
                          {(msg.contextMetadata.trainingPassagesUsed?.length || 0) > 0 && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(234,179,8,0.14)', color: isDark ? '#fde047' : '#a16207', fontWeight: 600 }}>
                              M03: {msg.contextMetadata.trainingPassagesUsed?.length} pass.
                            </span>
                          )}
                          {(msg.contextMetadata.citationsRecorded || 0) > 0 && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(99,102,241,0.14)', color: isDark ? '#a5b4fc' : '#4338ca', fontWeight: 600 }}>
                              M07: {msg.contextMetadata.citationsRecorded} cit.
                            </span>
                          )}
                          <span style={{ padding: '2px 7px', borderRadius: '6px', background: isDark ? 'rgba(148,163,184,0.12)' : '#f1f5f9', color: isDark ? '#cbd5e1' : '#334155' }}>
                            Anexos: {msg.contextMetadata.attachmentsUsed?.length || 0}
                          </span>
                          {msg.contextMetadata.isComplexDocument && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(99,102,241,0.18)', color: isDark ? '#a5b4fc' : '#4338ca', fontWeight: 700 }}>
                              Multi-Secção ({msg.contextMetadata.sectionsCount || 0} caps)
                            </span>
                          )}
                          {msg.contextMetadata.webSearchUsed && (
                            <span style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(16,185,129,0.16)', color: '#4ade80', fontWeight: 700 }}>
                              Web Grounding ✓ ({msg.contextMetadata.groundingSources?.length || 0})
                            </span>
                          )}
                          {!msg.contextMetadata.webSearchUsed && msg.contextMetadata.webSearchFallbackReason && (
                            <span title={msg.contextMetadata.webSearchFallbackReason} style={{ padding: '2px 7px', borderRadius: '6px', background: 'rgba(245,158,11,0.16)', color: '#fbbf24', fontWeight: 600 }}>
                              Web indisponível (RAG interno)
                            </span>
                          )}
                        </div>
                      )}

                      {msg.contextMetadata?.groundingSources && msg.contextMetadata.groundingSources.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', fontSize: '0.66rem' }}>
                          <span style={{ color: isDark ? '#94a3b8' : '#475569', fontWeight: 700 }}>Fontes web:</span>
                          {msg.contextMetadata.groundingSources.map((src, si) => (
                            <a
                              key={si}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: '#38bdf8', textDecoration: 'underline' }}
                            >
                              {src.title}
                            </a>
                          ))}
                        </div>
                      )}

                      {msg.deliveries && msg.deliveries.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {msg.deliveries.map(d => {
                            const st = formatDeliveryStatusPt(d.status);
  return (
                              <span
                                key={d.deliveryId}
                                title={d.reason || `Recibo ${d.contentSha256}`}
                                style={{
                                  fontSize: '0.67rem',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '10px',
                                  background: st.bg,
                                  color: st.color
                                }}
                              >
                                {formatChannelLabelPt(d.channel)}: {st.label}{d.attachmentFormat ? ` (+${d.attachmentFormat.toUpperCase()})` : ''}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewTask({
                              taskId: msg.taskId!,
                              title: selectedTask !== 'Nova Tarefa Operacional' ? selectedTask : displayEmployeeName,
                              text: msg.text
                            })
                          }
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: '1px solid rgba(56,189,248,0.55)',
                            background: isDark ? 'rgba(56,189,248,0.18)' : '#e0f2fe',
                            color: isDark ? '#7dd3fc' : '#0369a1',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          <Eye size={12} /> Visualizar Documento
                        </button>
                        <button
                          type="button"
                          onClick={() => { void handleCopyText(msg.text); }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
                            background: 'transparent',
                            color: isDark ? '#cbd5e1' : '#334155',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <Copy size={12} /> Copiar
                        </button>
                        <button
                          type="button"
                          disabled={feedbackBusyId === `${msg.id}_APPROVED`}
                          onClick={() => { void handleFeedback(msg, 'APPROVED'); }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: msg.feedbackRating === 'APPROVED' ? '1px solid #22c55e' : (isDark ? '1px solid rgba(34,197,94,0.35)' : '1px solid #bbf7d0'),
                            background: msg.feedbackRating === 'APPROVED' ? 'rgba(34,197,94,0.25)' : (isDark ? 'rgba(34,197,94,0.1)' : '#f0fdf4'),
                            color: isDark ? '#86efac' : '#15803d',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <ThumbsUp size={12} /> {msg.feedbackRating === 'APPROVED' ? 'Útil ✓' : 'Útil'}
                        </button>
                        <button
                          type="button"
                          disabled={feedbackBusyId === `${msg.id}_REVISION_REQUESTED`}
                          onClick={() => { void handleFeedback(msg, 'REVISION_REQUESTED'); }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: msg.feedbackRating === 'REVISION_REQUESTED' ? '1px solid #f59e0b' : (isDark ? '1px solid rgba(245,158,11,0.35)' : '1px solid #fde68a'),
                            background: msg.feedbackRating === 'REVISION_REQUESTED' ? 'rgba(245,158,11,0.24)' : (isDark ? 'rgba(245,158,11,0.1)' : '#fffbeb'),
                            color: isDark ? '#fcd34d' : '#b45309',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <RotateCcw size={12} /> Pedir Revisão
                        </button>
                        <button
                          type="button"
                          data-testid="chat-propose-correction-btn"
                          onClick={async () => {
                            const corr = await requestPrompt('Propor Correcção (M02) — indique a regra pretendida (sujeita a aprovação humana):');
                            if (!corr?.trim()) return;
                            try {
                              await apiClient.createLearningProposal({
                                roleKey: activeRoleKey,
                                taskId: msg.taskId || null,
                                applicationScope: 'EMPLOYEE',
                                originalOutputExcerpt: msg.text.slice(0, 300),
                                correctedContent: corr.trim(),
                                rationale: 'Correcção proposta a partir da conversa (M02).'
                              });
                              notify({ title: 'Proposta de aprendizagem (M02) registada para aprovação humana.', variant: 'success' });
                            } catch (err) {
                              notify({ title: err instanceof Error ? err.message : 'Erro ao registar proposta M02.', variant: 'error' });
                            }
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(168,85,247,0.4)' : '1px solid #d8b4fe',
                            background: isDark ? 'rgba(168,85,247,0.14)' : '#faf5ff',
                            color: isDark ? '#d8b4fe' : '#7e22ce',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <Pencil size={12} /> Propor Correcção (M02)
                        </button>
                        <button
                          type="button"
                          disabled={deliveringKey === `${msg.id}_EMAIL`}
                          onClick={() => { void handleDeliverOnDemand(msg, 'EMAIL'); }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(59,130,246,0.35)' : '1px solid #bfdbfe',
                            background: isDark ? 'rgba(59,130,246,0.14)' : '#eff6ff',
                            color: isDark ? '#93c5fd' : '#1d4ed8',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <Mail size={12} /> {deliveringKey === `${msg.id}_EMAIL` ? 'A enviar...' : 'Enviar por Email'}
                        </button>
                        <button
                          type="button"
                          disabled={deliveringKey === `${msg.id}_WHATSAPP`}
                          onClick={() => { void handleDeliverOnDemand(msg, 'WHATSAPP'); }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(34,197,94,0.35)' : '1px solid #bbf7d0',
                            background: isDark ? 'rgba(34,197,94,0.14)' : '#f0fdf4',
                            color: isDark ? '#86efac' : '#15803d',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <MessageCircle size={12} /> {deliveringKey === `${msg.id}_WHATSAPP` ? 'A enviar...' : 'Enviar por WhatsApp'}
                        </button>
                        {([
                          { fmt: 'pdf', label: 'PDF', color: '#f87171', border: 'rgba(248,113,113,0.4)' },
                          { fmt: 'xlsx', label: 'Excel (.xlsx)', color: '#4ade80', border: 'rgba(74,222,128,0.4)' },
                          { fmt: 'docx', label: 'Word (.docx)', color: '#60a5fa', border: 'rgba(96,165,250,0.4)' },
                          { fmt: 'txt', label: 'TXT', color: isDark ? '#cbd5e1' : '#334155', border: isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1' }
                        ] as const).map(opt => {
                          const isPreferred = selectedOutput.toLowerCase() === opt.fmt || (selectedOutput === 'TEXT' && opt.fmt === 'txt');
                          const isBusy = exportingKey === `${msg.id}_${opt.fmt}`;
                          return (
                            <button
                              key={opt.fmt}
                              type="button"
                              disabled={isBusy}
                              onClick={() => { void handleExportTask(msg, opt.fmt); }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 9px',
                                borderRadius: '6px',
                                border: `1px solid ${opt.border}`,
                                background: isPreferred ? `${opt.color}22` : 'transparent',
                                color: opt.color,
                                fontSize: '0.7rem',
                                fontWeight: isPreferred ? 800 : 700,
                                cursor: isBusy ? 'wait' : 'pointer',
                                opacity: isBusy ? 0.7 : 1
                              }}
                            >
                              <Download size={12} /> {isBusy ? 'A gerar...' : opt.label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => handleSpeakResult(msg.text)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(139,92,246,0.35)' : '1px solid #ddd6fe',
                            background: isDark ? 'rgba(139,92,246,0.14)' : '#f5f3ff',
                            color: isDark ? '#c4b5fd' : '#6d28d9',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <Volume2 size={12} /> Ouvir
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isSending && (
              complexProgress ? (
                <div style={{
                  alignSelf: 'flex-start',
                  width: '100%',
                  maxWidth: '560px',
                  padding: '12px 14px',
                  borderRadius: '14px 14px 14px 4px',
                  background: isDark ? 'rgba(99,102,241,0.12)' : '#eef2ff',
                  border: isDark ? '1px solid rgba(99,102,241,0.4)' : '1px solid #c7d2fe',
                  fontSize: '0.77rem',
                  color: isDark ? '#e0e7ff' : '#1e1b4b',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontWeight: 700 }}>
                    <span>
                      {displayEmployeeName} · {complexProgress.status === 'CONSOLIDATING' ? 'A consolidar índice e documento final...' : `Capítulo ${Math.max(1, complexProgress.currentChapter)} de ${complexProgress.totalChapters}`}
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', color: isDark ? '#a5b4fc' : '#4338ca' }}>
                      {complexProgress.percent}%
                    </span>
                  </div>
                  <div style={{ height: '6px', borderRadius: '999px', background: isDark ? 'rgba(15,23,42,0.7)' : '#e0e7ff', overflow: 'hidden' }}>
                    <div style={{
                      width: `${Math.max(4, Math.min(100, complexProgress.percent))}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #6366f1 0%, #38bdf8 100%)',
                      transition: 'width 0.35s ease'
                    }} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem' }}>
                    {complexProgress.chapters.map(ch => {
                      const icon = ch.status === 'DONE' ? '✓' : ch.status === 'IN_PROGRESS' ? '●' : '○';
                      const color = ch.status === 'DONE' ? '#4ade80' : ch.status === 'IN_PROGRESS' ? '#38bdf8' : (isDark ? '#64748b' : '#94a3b8');
                      return (
                        <div key={ch.index} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <span style={{ color: ch.status === 'PENDING' ? (isDark ? '#94a3b8' : '#64748b') : (isDark ? '#f8fafc' : '#0f172a'), fontWeight: ch.status === 'IN_PROGRESS' ? 700 : 500 }}>
                            <span style={{ color, marginRight: '6px', fontWeight: 800 }}>{icon}</span>
                            {ch.index}. {ch.title}
                          </span>
                          {ch.status === 'DONE' && typeof ch.chars === 'number' && (
                            <span style={{ fontSize: '0.67rem', color: isDark ? '#94a3b8' : '#64748b', whiteSpace: 'nowrap' }}>
                              {ch.chars} chars · {ch.latencyMs ? `${(ch.latencyMs / 1000).toFixed(1)}s` : 'OK'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div style={{
                  alignSelf: 'flex-start',
                  padding: '10px 14px',
                  borderRadius: '14px 14px 14px 2px',
                  background: isDark ? 'rgba(37,99,235,0.14)' : '#eff6ff',
                  border: isDark ? '1px solid rgba(59,130,246,0.3)' : '1px solid #bfdbfe',
                  fontSize: '0.78rem',
                  color: isDark ? '#93c5fd' : '#1d4ed8',
                  fontWeight: 600
                }}>
                  {sendAs === 'complex'
                    ? `${displayEmployeeName} está a redigir documento complexo multi-secção (${complexChapters.length || complexMaxSections} capítulos) com coerência entre secções...`
                    : `${displayEmployeeName} está a analisar o SOP, histórico e documentos da empresa...`}
                </div>
              )
            )}
          </div>

          <form
            onSubmit={e => { void handleSendMessage(e); }}
            onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={e => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer?.files?.length) {
                void processSelectedFiles(e.dataTransfer.files);
              }
            }}
            style={{
              padding: '12px 16px',
              borderTop: isDragOver ? '2px dashed #38bdf8' : (isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0'),
              background: isDragOver ? (isDark ? 'rgba(14, 165, 233, 0.12)' : '#e0f2fe') : (isDark ? 'rgba(30, 41, 59, 0.6)' : '#f8fafc'),
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              transition: 'border-color 0.15s ease, background 0.15s ease'
            }}
          >
            {/* TAREFAS PRONTAS DO PLAYBOOK & MOTOR DETERMINÍSTICO */}
            {(() => {
              const pb = activeRole ? getClientRolePlaybook(activeRole) : null;
              const chipPrompts = pb?.quickTasks?.length ? pb.quickTasks : quickPrompts;
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.68rem', fontWeight: 700, color: isDark ? '#94a3b8' : '#475569' }}>
                    <Sparkles size={12} color="#3b82f6" /> Tarefas prontas:
                  </span>
                  {chipPrompts.map((promptText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setInputMessage(promptText)}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '999px',
                        border: isDark ? '1px solid rgba(59,130,246,0.3)' : '1px solid #bfdbfe',
                        background: isDark ? 'rgba(30,41,59,0.75)' : '#eff6ff',
                        color: isDark ? '#bfdbfe' : '#1d4ed8',
                        fontSize: '0.69rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        maxWidth: '280px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={promptText}
                    >
                      {promptText}
                    </button>
                  ))}
                  {pb?.linkedEngine && (
                    <button
                      type="button"
                      onClick={() => {
                        const eng = pb.linkedEngine!;
                        if (eng.targetTab === 'document_studio' && eng.subTab && nav?.openDocumentStudioTab) {
                          nav.openDocumentStudioTab(eng.subTab);
                        } else if (eng.targetTab === 'knowledge_center' && eng.subTab && nav?.openKnowledgeTab) {
                          nav.openKnowledgeTab(eng.subTab);
                        } else {
                          nav?.setActiveTab(eng.targetTab);
                        }
                      }}
                      style={{
                        marginLeft: 'auto',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 10px',
                        borderRadius: '999px',
                        border: '1px solid rgba(74,222,128,0.5)',
                        background: 'rgba(34,197,94,0.14)',
                        color: isDark ? '#86efac' : '#15803d',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      Abrir Motor: {pb.linkedEngine.label}
                    </button>
                  )}
                </div>
              );
            })()}

            {/* CHIPS DE ANEXOS E REVISÃO */}
            {(uploadedDocs.length > 0 || attachments.length > 0 || revisionOfTaskId || uploadingDoc) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                {uploadingDoc && (
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 9px',
                    borderRadius: '6px',
                    background: 'rgba(56,189,248,0.16)',
                    color: '#38bdf8',
                    fontSize: '0.69rem',
                    fontWeight: 700
                  }}>
                    A processar e calcular SHA-256...
                  </span>
                )}
                {revisionOfTaskId && (
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 8px',
                    borderRadius: '6px',
                    background: 'rgba(245,158,11,0.18)',
                    color: '#fbbf24',
                    fontSize: '0.69rem',
                    fontWeight: 700
                  }}>
                    Revisão de {revisionOfTaskId}
                    <button
                      type="button"
                      onClick={() => setRevisionOfTaskId(null)}
                      style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', display: 'inline-flex', padding: 0 }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                {uploadedDocs.map(doc => {
                  const badgeColor =
                    doc.kind === 'PDF' ? '#f87171' :
                    doc.kind === 'EXCEL' ? '#4ade80' :
                    doc.kind === 'WORD' ? '#60a5fa' :
                    doc.kind === 'IMAGE' ? '#c084fc' : '#38bdf8';
                  return (
                    <span
                      key={doc.documentId}
                      title={`SHA-256: ${doc.sha256} · ${doc.summary}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '3px 9px',
                        borderRadius: '7px',
                        background: isDark ? 'rgba(15,23,42,0.85)' : '#ffffff',
                        border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1',
                        color: isDark ? '#e2e8f0' : '#0f172a',
                        fontSize: '0.69rem',
                        fontWeight: 600
                      }}
                    >
                      <span style={{ fontSize: '0.6rem', fontWeight: 800, padding: '1px 5px', borderRadius: '4px', background: `${badgeColor}22`, color: badgeColor }}>
                        {doc.kind}
                      </span>
                      <span>{doc.name}</span>
                      <span style={{ color: isDark ? '#94a3b8' : '#64748b', fontSize: '0.65rem' }}>
                        ({doc.summary})
                      </span>
                      <button
                        type="button"
                        onClick={() => setUploadedDocs(prev => prev.filter(d => d.documentId !== doc.documentId))}
                        style={{ background: 'transparent', border: 'none', color: isDark ? '#94a3b8' : '#64748b', cursor: 'pointer', display: 'inline-flex', padding: 0 }}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
                {attachments.map(att => (
                  <span
                    key={att.name}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: isDark ? 'rgba(59,130,246,0.18)' : '#dbeafe',
                      color: isDark ? '#93c5fd' : '#1d4ed8',
                      fontSize: '0.69rem',
                      fontWeight: 600
                    }}
                  >
                    <Paperclip size={11} /> {att.name} ({(att.content || '').length} chars)
                    <button
                      type="button"
                      onClick={() => setAttachments(prev => prev.filter(a => a.name !== att.name))}
                      style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', display: 'inline-flex', padding: 0 }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* BARRA DE VOZ (GRAVAÇÃO / UPLOAD DE ÁUDIO) */}
            {(showVoiceBar || voiceMedia) && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                padding: '6px 10px',
                borderRadius: '8px',
                background: isDark ? 'rgba(139,92,246,0.12)' : '#f5f3ff',
                border: isDark ? '1px solid rgba(139,92,246,0.3)' : '1px solid #ddd6fe',
                fontSize: '0.72rem'
              }}>
                <span style={{ fontWeight: 700, color: isDark ? '#c4b5fd' : '#6d28d9' }}>
                  {isListening ? '● A ouvir microfone (pt-PT)...' : 'Entrada por Voz'}
                </span>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*"
                  onChange={e => { void handleAudioUpload(e); }}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '6px', border: '1px solid rgba(139,92,246,0.4)', background: 'transparent', color: isDark ? '#e9d5ff' : '#5b21b6', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  <Upload size={11} /> Carregar Áudio
                </button>
                {voiceMedia?.fileName && (
                  <span style={{ color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}>{voiceMedia.fileName}</span>
                )}
                <button
                  type="button"
                  disabled={mmSubmitting || (!inputMessage.trim() && !voiceMedia)}
                  onClick={() => {
                    void submitMultimodalChannel('VOICE', {
                      transcript: inputMessage.trim(),
                      media: voiceMedia || undefined
                    });
                  }}
                  style={{ marginLeft: 'auto', padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#7c3aed', color: '#fff', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  {mmSubmitting ? 'A enviar...' : 'Enviar por Voz'}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowVoiceBar(false); setVoiceMedia(null); if (isListening) toggleVoiceDictation('composer'); }}
                  style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'inline-flex', padding: 0 }}
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.73rem' }}>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.xlsx,.xls,.docx,.csv,.tsv,.txt,.md,.json,.xml,.log,.png,.jpg,.jpeg,.webp"
                onChange={e => { void handleAttachFile(e); }}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                disabled={uploadingDoc}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: isDark ? '#1e293b' : '#e2e8f0',
                  border: isDark ? '1px solid rgba(56,189,248,0.3)' : '1px solid #cbd5e1',
                  color: isDark ? '#e2e8f0' : '#0f172a',
                  padding: '3px 9px',
                  borderRadius: '6px',
                  fontSize: '0.71rem',
                  fontWeight: 700,
                  cursor: uploadingDoc ? 'wait' : 'pointer',
                  opacity: uploadingDoc ? 0.7 : 1
                }}
              >
                <Paperclip size={12} color="#38bdf8" /> {uploadingDoc ? 'A carregar...' : 'Anexar (PDF/Excel/Word)'}
              </button>
              <button
                type="button"
                onClick={() => toggleVoiceDictation('composer')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: isListening ? 'rgba(239,68,68,0.2)' : (isDark ? 'rgba(139,92,246,0.16)' : '#f5f3ff'),
                  border: isListening ? '1px solid #ef4444' : (isDark ? '1px solid rgba(139,92,246,0.35)' : '1px solid #ddd6fe'),
                  color: isListening ? '#fca5a5' : (isDark ? '#c4b5fd' : '#6d28d9'),
                  padding: '3px 8px',
                  borderRadius: '6px',
                  fontSize: '0.71rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {isListening ? <MicOff size={12} /> : <Mic size={12} />} Voz
              </button>
              <button
                type="button"
                onClick={() => { setShowVideoModal(true); setVideoRecorderError(null); }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: isDark ? 'rgba(59,130,246,0.16)' : '#eff6ff',
                  border: isDark ? '1px solid rgba(59,130,246,0.35)' : '1px solid #bfdbfe',
                  color: isDark ? '#93c5fd' : '#1d4ed8',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  fontSize: '0.71rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <Video size={12} /> Vídeo
              </button>
              <button
                type="button"
                onClick={() => { setShowPhoneModal(true); setPhoneModalTab('call'); }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: isDark ? 'rgba(34,197,94,0.14)' : '#f0fdf4',
                  border: isDark ? '1px solid rgba(34,197,94,0.35)' : '1px solid #bbf7d0',
                  color: isDark ? '#86efac' : '#15803d',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  fontSize: '0.71rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <Phone size={12} /> Telefone
              </button>
              <button
                type="button"
                onClick={() => setEnableWebSearch(prev => !prev)}
                title="Activar pesquisa web em tempo real via Google Search Grounding no Gemini"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: enableWebSearch ? 'rgba(16,185,129,0.22)' : (isDark ? 'rgba(148,163,184,0.12)' : '#f1f5f9'),
                  border: enableWebSearch ? '1px solid #10b981' : (isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1'),
                  color: enableWebSearch ? '#4ade80' : (isDark ? '#cbd5e1' : '#334155'),
                  padding: '3px 8px',
                  borderRadius: '6px',
                  fontSize: '0.71rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <Globe size={12} /> {enableWebSearch ? 'Pesquisa Web: ON' : 'Pesquisa Web'}
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Saída:</span>
                <select value={selectedOutput} onChange={e => setSelectedOutput(e.target.value)} style={{ padding: '2px 6px', borderRadius: '4px', border: 'none', background: isDark ? '#1e293b' : '#cbd5e1', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.71rem', fontWeight: 700 }}>
                  <option value="PDF">PDF</option>
                  <option value="XLSX">XLSX</option>
                  <option value="DOCX">DOCX</option>
                  <option value="TEXT">TEXTO</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Prioridade:</span>
                <select value={priority} onChange={e => setPriority(e.target.value)} style={{ padding: '2px 6px', borderRadius: '4px', border: 'none', background: isDark ? '#1e293b' : '#cbd5e1', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.71rem', fontWeight: 700 }}>
                  <option value="NORMAL">NORMAL</option>
                  <option value="HIGH">ALTA</option>
                  <option value="CRITICAL">CRÍTICA</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: 'auto' }}>
                <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Entrega:</span>
                <span style={{ padding: '2px 7px', borderRadius: '4px', background: isDark ? 'rgba(37,99,235,0.2)' : '#dbeafe', color: isDark ? '#93c5fd' : '#1d4ed8', fontSize: '0.68rem', fontWeight: 700 }}>
                  App{sendByEmail && deliveryEmail.trim() ? ' + Email' : ''}{sendByWhatsapp && deliveryWhatsapp.trim() ? ' + WhatsApp' : ''}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>Modo:</span>
                <select value={sendAs} onChange={e => setSendAs(e.target.value)} style={{ padding: '2px 6px', borderRadius: '4px', border: 'none', background: isDark ? '#2563eb' : '#bfdbfe', color: isDark ? '#ffffff' : '#1e3a8a', fontSize: '0.71rem', fontWeight: 700 }}>
                  <option value="mensagem">Mensagem Directa</option>
                  <option value="task">Nova Tarefa</option>
                  <option value="complex">Documento Complexo (Multi-Secção)</option>
                </select>
              </div>
            </div>

            {sendAs === 'complex' && (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '8px',
                background: isDark ? 'rgba(99,102,241,0.12)' : '#eef2ff',
                border: isDark ? '1px solid rgba(99,102,241,0.35)' : '1px solid #c7d2fe',
                fontSize: '0.72rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, color: isDark ? '#a5b4fc' : '#4338ca' }}>
                    <FileText size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    Modelo Multi-Secção:
                  </span>
                  <select
                    value={complexTemplateKey}
                    onChange={e => {
                      const nextKey = e.target.value;
                      setComplexTemplateKey(nextKey);
                      const tpl = docTemplates.find(t => t.key === nextKey);
                      if (tpl?.defaultFormat) setSelectedOutput(tpl.defaultFormat);
                      if (tpl) setComplexChapters(pickTemplateChapters(tpl, complexMaxSections));
                    }}
                    aria-label="Modelo de documento complexo"
                    style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      border: isDark ? '1px solid rgba(99,102,241,0.4)' : '1px solid #a5b4fc',
                      background: isDark ? '#1e293b' : '#ffffff',
                      color: isDark ? '#f8fafc' : '#0f172a',
                      fontSize: '0.72rem',
                      fontWeight: 700
                    }}
                  >
                    {docTemplates.map(tpl => (
                      <option key={tpl.key} value={tpl.key}>{tpl.label}</option>
                    ))}
                  </select>
                  <span style={{ color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}>Capítulos:</span>
                  <select
                    value={complexMaxSections}
                    onChange={e => {
                      const nextCount = Number(e.target.value);
                      setComplexMaxSections(nextCount);
                      const tpl = docTemplates.find(t => t.key === complexTemplateKey) || docTemplates[0];
                      if (tpl) setComplexChapters(pickTemplateChapters(tpl, nextCount));
                    }}
                    aria-label="Número de capítulos"
                    style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      border: isDark ? '1px solid rgba(99,102,241,0.4)' : '1px solid #a5b4fc',
                      background: isDark ? '#1e293b' : '#ffffff',
                      color: isDark ? '#f8fafc' : '#0f172a',
                      fontSize: '0.72rem',
                      fontWeight: 700
                    }}
                  >
                    <option value={3}>3 capítulos</option>
                    <option value={4}>4 capítulos</option>
                    <option value={5}>5 capítulos</option>
                    <option value={6}>6 capítulos</option>
                    <option value={10}>10 capítulos (15–25 págs · Assíncrono)</option>
                    <option value={15}>15 capítulos (25–35 págs · Assíncrono)</option>
                    <option value={20}>20 capítulos (35–50 págs · Assíncrono)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowChapterEditor(prev => !prev)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 9px',
                      borderRadius: '6px',
                      border: showChapterEditor ? '1px solid #6366f1' : (isDark ? '1px solid rgba(99,102,241,0.45)' : '1px solid #a5b4fc'),
                      background: showChapterEditor ? (isDark ? 'rgba(99,102,241,0.32)' : '#c7d2fe') : 'transparent',
                      color: isDark ? '#e0e7ff' : '#3730a3',
                      fontSize: '0.71rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    <Pencil size={11} /> Editar Capítulos ({complexChapters.length})
                  </button>
                  <span style={{ color: isDark ? '#94a3b8' : '#475569', fontSize: '0.68rem' }}>
                    Gera índice automático e exporta em PDF, Word (.docx), Excel (.xlsx) ou TXT com papel timbrado.
                  </span>
                </div>

                {showChapterEditor && (
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    paddingTop: '6px',
                    borderTop: isDark ? '1px solid rgba(99,102,241,0.25)' : '1px solid #c7d2fe'
                  }}>
                    {complexChapters.map((title, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '20px', fontWeight: 800, color: isDark ? '#a5b4fc' : '#4338ca', textAlign: 'right' }}>
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={title}
                          aria-label={`Título do capítulo ${idx + 1}`}
                          onChange={e => {
                            const nextVal = e.target.value;
                            setComplexChapters(prev => prev.map((item, i) => (i === idx ? nextVal : item)));
                          }}
                          style={{
                            flex: 1,
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1',
                            background: isDark ? '#0f172a' : '#ffffff',
                            color: isDark ? '#f8fafc' : '#0f172a',
                            fontSize: '0.72rem',
                            outline: 'none'
                          }}
                        />
                        {complexChapters.length > 2 && (
                          <button
                            type="button"
                            title="Remover capítulo"
                            aria-label={`Remover capítulo ${idx + 1}`}
                            onClick={() => setComplexChapters(prev => prev.filter((_, i) => i !== idx))}
                            style={{
                              padding: '3px 6px',
                              borderRadius: '5px',
                              border: 'none',
                              background: 'rgba(239,68,68,0.16)',
                              color: isDark ? '#fca5a5' : '#b91c1c',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                      {complexChapters.length < 20 && (
                        <button
                          type="button"
                          onClick={() => setComplexChapters(prev => [...prev, `Capítulo ${prev.length + 1}`])}
                          style={{
                            padding: '3px 9px',
                            borderRadius: '6px',
                            border: isDark ? '1px solid rgba(56,189,248,0.4)' : '1px solid #93c5fd',
                            background: isDark ? 'rgba(56,189,248,0.14)' : '#eff6ff',
                            color: isDark ? '#7dd3fc' : '#1d4ed8',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          + Adicionar capítulo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const tpl = docTemplates.find(t => t.key === complexTemplateKey) || docTemplates[0];
                          if (tpl) setComplexChapters(pickTemplateChapters(tpl, complexMaxSections));
                        }}
                        style={{
                          padding: '3px 9px',
                          borderRadius: '6px',
                          border: isDark ? '1px solid rgba(148,163,184,0.3)' : '1px solid #cbd5e1',
                          background: 'transparent',
                          color: isDark ? '#cbd5e1' : '#334155',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Repor modelo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <textarea
                data-testid="chat-input-textarea"
                value={inputMessage}
                onChange={e => setInputMessage(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder={`Escreva a instrução para ${displayEmployeeName}...`}
                rows={2}
                style={{
                  flex: '1 1 220px',
                  minWidth: '200px',
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: isDark ? '1px solid rgba(255, 255, 255, 0.15)' : '1px solid #cbd5e1',
                  background: isDark ? '#0f172a' : '#ffffff',
                  color: isDark ? '#f8fafc' : '#0f172a',
                  fontSize: '0.84rem',
                  resize: 'none',
                  outline: 'none'
                }}
              />
              <button
                type="submit"
                data-testid="chat-send-button"
                disabled={isSending}
                style={{
                  padding: '10px 18px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                  color: '#ffffff',
                  fontWeight: 700,
                  border: 'none',
                  cursor: isSending ? 'wait' : 'pointer',
                  opacity: isSending ? 0.7 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
                  fontSize: '0.82rem',
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                <Send size={15} /> {isSending ? 'A enviar...' : 'Enviar'}
              </button>
            </div>
          </form>
        </div>

        {/* COLUNA DIREITA: CONTEXTO DO ROLEPACK ACTIVO (RECOLHÍVEL) */}
        {showInspector && (
          <div style={{
            width: '250px',
            minWidth: '220px',
            flexShrink: 0,
            background: isDark ? 'rgba(30, 41, 59, 0.4)' : '#f8fafc',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            overflowY: 'auto',
            fontSize: '0.78rem'
          }}>
            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: isDark ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Contexto da Execução
              </div>
              <div style={{ padding: '10px', borderRadius: '10px', background: isDark ? '#0f172a' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontWeight: 700, color: isDark ? '#f8fafc' : '#0f172a' }}>{selectedTask}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px', color: isDark ? '#94a3b8' : '#64748b', fontSize: '0.73rem' }}>
                  <span>Risco: <b style={{ color: '#eab308' }}>{activeRole?.risk?.level || 'R2'}</b></span>
                  <span>Autonomia: <b>{activeRole?.autonomy?.default || 'L3'}</b></span>
                </div>
                {evalData?.sop && (
                  <div style={{ borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9', paddingTop: '6px', fontSize: '0.71rem', color: isDark ? '#cbd5e1' : '#334155', lineHeight: 1.4 }}>
                    <div style={{ fontWeight: 700, color: isDark ? '#93c5fd' : '#1d4ed8' }}>{evalData.sop.title}</div>
                    <div style={{ color: isDark ? '#94a3b8' : '#64748b', marginTop: '2px' }}>{evalData.sop.regulatoryFramework}</div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: isDark ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Ferramentas Autorizadas
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {(activeRole?.tools.required || []).map(tool => (
                  <div key={tool} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 10px', borderRadius: '6px', background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0', fontSize: '0.73rem' }}>
                    <ShieldCheck size={14} color="#10b981" style={{ flexShrink: 0 }} />
                    <span style={{ color: isDark ? '#cbd5e1' : '#334155' }}>{translateToolKey(tool)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: isDark ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Canais de Entrega
              </div>
              <div style={{ padding: '10px', borderRadius: '10px', background: isDark ? '#0f172a' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px', fontSize: '0.73rem' }}>
                  <strong>App + SHA-256</strong>
                  <span style={{ color: '#4ade80', fontWeight: 700, fontSize: '0.65rem', whiteSpace: 'nowrap' }}>SEMPRE ACTIVO</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9', paddingTop: '8px' }}>
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px', fontSize: '0.73rem', cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                      <input type="checkbox" checked={sendByEmail} onChange={e => setSendByEmail(e.target.checked)} />
                      <Mail size={12} color="#60a5fa" /> Email
                    </span>
                    <span style={{ fontSize: '0.65rem', fontWeight: 700, whiteSpace: 'nowrap', color: channelsStatus?.EMAIL?.configured ? '#4ade80' : '#f59e0b' }}>
                      {channelsStatus?.EMAIL?.configured ? 'API Live' : 'Fila (.env)'}
                    </span>
                  </label>
                  {sendByEmail && (
                    <input
                      type="email"
                      placeholder="direcao@empresa.ao"
                      value={deliveryEmail}
                      onChange={e => setDeliveryEmail(e.target.value)}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.74rem', outline: 'none', boxSizing: 'border-box' }}
                    />
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', borderTop: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #f1f5f9', paddingTop: '8px' }}>
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px', fontSize: '0.73rem', cursor: 'pointer' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                      <input type="checkbox" checked={sendByWhatsapp} onChange={e => setSendByWhatsapp(e.target.checked)} />
                      <MessageCircle size={12} color="#4ade80" /> WhatsApp
                    </span>
                    <span style={{ fontSize: '0.65rem', fontWeight: 700, whiteSpace: 'nowrap', color: channelsStatus?.WHATSAPP?.configured ? '#4ade80' : '#f59e0b' }}>
                      {channelsStatus?.WHATSAPP?.configured ? 'API Live' : 'Fila (.env)'}
                    </span>
                  </label>
                  {sendByWhatsapp && (
                    <input
                      type="tel"
                      placeholder="+244 923 111 222"
                      value={deliveryWhatsapp}
                      onChange={e => setDeliveryWhatsapp(e.target.value)}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: isDark ? '1px solid rgba(255,255,255,0.15)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.74rem', outline: 'none', boxSizing: 'border-box' }}
                    />
                  )}
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: isDark ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
                Política de Aprovação
              </div>
              <div style={{ padding: '8px 10px', borderRadius: '6px', background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#ffffff', border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={14} color="#3b82f6" style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.73rem', fontWeight: 600 }}>{translateApprovalPolicy(activeRole?.approval_policy || 'AP.NONE')}</span>
              </div>
            </div>

            <div style={{ marginTop: 'auto', padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(16, 185, 129, 0.1)' : '#ecfdf5', border: '1px solid rgba(16, 185, 129, 0.3)', fontSize: '0.7rem', color: isDark ? '#6ee7b7' : '#047857' }}>
              <div style={{ fontWeight: 700, marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Lock size={12} /> Persistência Auditada
              </div>
              <div>
                Histórico, anexos, feedback e entregas gravados no PostgreSQL.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: ATRIBUIÇÃO DE TAREFA POR VÍDEO */}
      {showVideoModal && (
        <div
          onClick={() => { stopCameraStream(); setShowVideoModal(false); }}
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1100, background: 'rgba(15,23,42,0.68)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '22px', width: '100%', maxWidth: '560px', display: 'flex', flexDirection: 'column', gap: '14px', boxShadow: '0 24px 48px rgba(0,0,0,0.45)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '1.02rem' }}>
                <Video size={18} color="#3b82f6" /> Atribuir Tarefa por Vídeo
              </div>
              <button type="button" onClick={() => { stopCameraStream(); setShowVideoModal(false); }} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ borderRadius: '10px', overflow: 'hidden', background: '#020617', border: '1px solid rgba(255,255,255,0.1)', minHeight: '170px', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
              <video ref={videoPreviewRef} muted playsInline style={{ width: '100%', maxHeight: '220px', objectFit: 'cover', display: isRecordingVideo ? 'block' : 'none' }} />
              {!isRecordingVideo && (
                <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: '0.78rem' }}>
                  {videoMedia?.fileName
                    ? `Vídeo pronto: ${videoMedia.fileName} (${Math.round((videoMedia.sizeBytes || 0) / 1024)} KB)`
                    : 'Grave um vídeo pela câmara ou carregue um ficheiro (.mp4, .webm, .mov).'}
                </div>
              )}
            </div>

            {videoRecorderError && (
              <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(245,158,11,0.15)', color: '#fbbf24', fontSize: '0.74rem' }}>
                {videoRecorderError}
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {!isRecordingVideo ? (
                <button type="button" onClick={() => { void handleStartVideoRecording(); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                  <Video size={13} /> Gravar da Câmara
                </button>
              ) : (
                <button type="button" onClick={handleStopVideoRecording} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '8px', border: 'none', background: '#ef4444', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                  Parar Gravação
                </button>
              )}
              <input ref={videoInputRef} type="file" accept=".mp4,.webm,.mov,video/*" onChange={e => { void handleVideoFileUpload(e); }} style={{ display: 'none' }} />
              <button type="button" onClick={() => videoInputRef.current?.click()} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.2)' : '1px solid #cbd5e1', background: 'transparent', color: isDark ? '#e2e8f0' : '#0f172a', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                <Upload size={13} /> Carregar Ficheiro de Vídeo
              </button>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '5px' }}>
                Instrução / Notas do Vídeo {mmStatus?.VIDEO?.configured ? '(opcional com GEMINI_API_KEY)' : '*'}
              </label>
              <textarea
                rows={3}
                value={videoTranscript}
                onChange={e => setVideoTranscript(e.target.value)}
                placeholder="Descreva o pedido mostrado no vídeo (ex.: validar este mapa de facturação e preparar resumo executivo)..."
                style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', resize: 'vertical', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => { stopCameraStream(); setShowVideoModal(false); }} style={{ padding: '8px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: 'transparent', color: isDark ? '#cbd5e1' : '#475569', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={mmSubmitting || (!videoTranscript.trim() && !videoMedia)}
                onClick={() => {
                  void submitMultimodalChannel('VIDEO', {
                    transcript: videoTranscript.trim(),
                    media: videoMedia || undefined
                  });
                }}
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
              >
                {mmSubmitting ? 'A enviar...' : 'Atribuir Tarefa por Vídeo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ATRIBUIÇÃO DE TAREFA PELO TELEFONE */}
      {showPhoneModal && (
        <div
          onClick={() => setShowPhoneModal(false)}
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1100, background: 'rgba(15,23,42,0.68)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: isDark ? '#0f172a' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', borderRadius: '16px', padding: '22px', width: '100%', maxWidth: '560px', display: 'flex', flexDirection: 'column', gap: '14px', boxShadow: '0 24px 48px rgba(0,0,0,0.45)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '1.02rem' }}>
                <Phone size={18} color="#22c55e" /> Atribuir Tarefa pelo Telefone
              </div>
              <button type="button" onClick={() => setShowPhoneModal(false)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" onClick={() => setPhoneModalTab('call')} style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: phoneModalTab === 'call' ? '1px solid #22c55e' : (isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #cbd5e1'), background: phoneModalTab === 'call' ? 'rgba(34,197,94,0.16)' : 'transparent', color: phoneModalTab === 'call' ? '#4ade80' : (isDark ? '#cbd5e1' : '#334155'), fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                Chamada / Telefone
              </button>
              <button type="button" onClick={() => setPhoneModalTab('ivr')} style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: phoneModalTab === 'ivr' ? '1px solid #3b82f6' : (isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #cbd5e1'), background: phoneModalTab === 'ivr' ? 'rgba(59,130,246,0.16)' : 'transparent', color: phoneModalTab === 'ivr' ? '#93c5fd' : (isDark ? '#cbd5e1' : '#334155'), fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                Telefonia IVR & Telemóvel
              </button>
            </div>

            {phoneModalTab === 'call' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '5px' }}>Número de Telefone de Origem *</label>
                  <input
                    type="tel"
                    placeholder="+244 923 111 222"
                    value={callerPhone}
                    onChange={e => setCallerPhone(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.84rem', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155' }}>Instrução Falada / Transcrita *</label>
                    <button type="button" onClick={() => toggleVoiceDictation('phone')} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '6px', border: '1px solid rgba(139,92,246,0.4)', background: 'rgba(139,92,246,0.12)', color: '#c4b5fd', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}>
                      {isListening ? <MicOff size={11} /> : <Mic size={11} />} {isListening ? 'Parar Ditado' : 'Ditar'}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={phoneTranscript}
                    onChange={e => setPhoneTranscript(e.target.value)}
                    placeholder="Ex.: Enviar resumo de tesouraria para a direcção..."
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.82rem', resize: 'vertical', boxSizing: 'border-box' }}
                  />
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
                  <input type="checkbox" checked={returnViaWhatsapp} onChange={e => setReturnViaWhatsapp(e.target.checked)} />
                  Devolver resultado por WhatsApp para este número
                </label>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button type="button" onClick={() => setShowPhoneModal(false)} style={{ padding: '8px 14px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: 'transparent', color: isDark ? '#cbd5e1' : '#475569', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={mmSubmitting || !phoneTranscript.trim()}
                    onClick={() => {
                      void submitMultimodalChannel('PHONE_CALL', {
                        transcript: phoneTranscript.trim(),
                        callerPhone: callerPhone.trim() || undefined,
                        returnViaWhatsapp
                      });
                    }}
                    style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #16a34a, #15803d)', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {mmSubmitting ? 'A processar...' : 'Atribuir Tarefa via Telefone'}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.78rem' }}>
                <div style={{ padding: '12px', borderRadius: '10px', background: isDark ? '#1e293b' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1' }}>
                  <div style={{ fontWeight: 700, marginBottom: '4px' }}>Endpoint Webhook (Twilio / Central IVR):</div>
                  <code style={{ fontSize: '0.74rem', color: '#60a5fa', wordBreak: 'break-all' }}>
                    POST /api/v1/intake/phone/webhook
                  </code>
                  <div style={{ marginTop: '6px', color: mmStatus?.PHONE_CALL?.configured ? '#4ade80' : '#f59e0b', fontWeight: 700 }}>
                    Estado: {mmStatus?.PHONE_CALL?.configured ? `Configurado (${mmStatus?.PHONE_CALL?.provider || 'webhook'})` : 'Em espera — defina TELEPHONY_WEBHOOK_SECRET no .env'}
                  </div>
                </div>
                <div style={{ padding: '10px', borderRadius: '8px', background: isDark ? 'rgba(59,130,246,0.12)' : '#eff6ff', fontSize: '0.74rem', color: isDark ? '#bfdbfe' : '#1e3a8a' }}>
                  Suporta cabeçalho <code>x-telephony-secret</code>, JSON ou formulário Twilio (<code>From</code>, <code>SpeechResult</code>, <code>TranscriptionText</code>, <code>RecordingUrl</code>, <code>CallSid</code>) e resposta TwiML em <code>pt-PT</code>.
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPhoneModal(false);
                      nav?.setActiveTab('omnichannel');
                    }}
                    style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.14)', color: '#4ade80', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Abrir Central Telefónica
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const mobileUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001';
                      void navigator.clipboard?.writeText(mobileUrl);
                      notify({ title: 'Link mobile copiado', description: mobileUrl, variant: 'success' });
                    }}
                    style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Copiar Link Mobile
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {previewTask && (
        <DocumentPreviewModal
          source={{
            kind: 'task',
            taskId: previewTask.taskId,
            fallbackTitle: previewTask.title,
            fallbackText: previewTask.text,
            fallbackEmployee: displayEmployeeName
          }}
          isDark={isDark}
          onClose={() => setPreviewTask(null)}
          onRevised={rev => {
            const outputText = rev.output;
            if (rev.status !== 'REVISED' || !outputText) return;
            setMessages(prev => [
              ...prev,
              {
                id: `rev_${rev.taskId}`,
                sender: 'employee',
                type: 'text',
                taskId: rev.taskId,
                contextMetadata: rev.contextMetadata,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                text: outputText
              }
            ]);
            setPreviewTask({
              taskId: rev.taskId,
              title: rev.title || previewTask.title,
              text: outputText
            });
          }}
          onSendRevisionToChat={(tId, instruction) => {
            setRevisionOfTaskId(tId);
            setInputMessage(`[Revisão de ${tId}] ${instruction}`);
            setPreviewTask(null);
            notify({
              title: 'Pedido de alteração preparado no chat',
              description: 'Reveja o texto abaixo e clique Enviar.',
              variant: 'info'
            });
          }}
        />
      )}
    </div>
  );
};
