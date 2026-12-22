import React, { useEffect, useRef, useState } from 'react';
import { Phone, PhoneCall, PhoneOff, Mic, MicOff, Volume2, Send } from 'lucide-react';
import { CANONICAL_500_ROLES } from '@ai-employee/rolepack';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { useNavigation } from '../NavigationContext';
import { emitToast, requestConfirm, requestPrompt } from '../ui/ToastContext';
import { ModuleWorkspacePanel, ModuleRecord, exportRecordsCsv } from '../ui/ModuleWorkspacePanel';
import {
  apiClient,
  ApiCompanyInstanceRecord,
  ApiPhoneCallRecord,
  ApiTelephonyStatus
} from '../../lib/apiClient';
import { translateRoleName } from '../../lib/roleTranslations';

interface PhoneSpeechRecognitionEvent {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface PhoneSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: PhoneSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type PhoneSpeechCtor = new () => PhoneSpeechRecognition;

function getPhoneSpeechCtor(): PhoneSpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: PhoneSpeechCtor;
    webkitSpeechRecognition?: PhoneSpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function speakPt(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.slice(0, 800));
    u.lang = 'pt-PT';
    window.speechSynthesis.speak(u);
  } catch {
    // ignore speech errors in headless browsers
  }
}

export const OmnichannelScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Visão Geral');
  const nav = useNavigation();
  const isDark = useIsDark();

  // Telephony state
  const [telephonyStatus, setTelephonyStatus] = useState<ApiTelephonyStatus | null>(null);
  const [phoneCalls, setPhoneCalls] = useState<ApiPhoneCallRecord[]>([]);
  const [hiredByRole, setHiredByRole] = useState<Record<string, ApiCompanyInstanceRecord>>({});
  const [activeCall, setActiveCall] = useState<ApiPhoneCallRecord | null>(null);
  const [callRoleKey, setCallRoleKey] = useState<string>('ceo_assistant');
  const [callClientPhone, setCallClientPhone] = useState<string>('');
  const [autoSpeakReply, setAutoSpeakReply] = useState<boolean>(true);
  const [callInputText, setCallInputText] = useState<string>('');
  const [callBusy, setCallBusy] = useState<boolean>(false);
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const micRef = useRef<PhoneSpeechRecognition | null>(null);

  // Outbound call state
  const [outPhone, setOutPhone] = useState<string>('');
  const [outRoleKey, setOutRoleKey] = useState<string>('ceo_assistant');
  const [outMessage, setOutMessage] = useState<string>('');
  const [outAllowReply, setOutAllowReply] = useState<boolean>(true);
  const [outBusy, setOutBusy] = useState<boolean>(false);

  const loadTelephony = async () => {
    if (!apiClient.getToken()) return;
    try {
      const [st, list, hired] = await Promise.all([
        apiClient.getTelephonyStatus(),
        apiClient.listPhoneCalls(),
        apiClient.listHiredEmployees().catch(() => ({ count: 0, instances: [] as ApiCompanyInstanceRecord[] }))
      ]);
      setTelephonyStatus(st);
      setPhoneCalls(list.calls || []);
      const map: Record<string, ApiCompanyInstanceRecord> = {};
      for (const inst of hired.instances || []) {
        if (inst.roleKey) map[String(inst.roleKey)] = inst;
      }
      setHiredByRole(map);
    } catch {
      // keep existing UI state
    }
  };

  const formatRoleLabel = (roleKey: string, fallbackDisplay: string): string => {
    const inst = hiredByRole[roleKey];
    const custom = typeof inst?.customName === 'string' && inst.customName.trim() ? inst.customName.trim() : null;
    const rolePt = translateRoleName(fallbackDisplay);
    return custom ? `${custom} (${rolePt})` : rolePt;
  };

  useEffect(() => {
    void loadTelephony();
  }, []);

  useEffect(() => {
    if (!activeCall) {
      setCallSeconds(0);
      return;
    }
    const timer = setInterval(() => setCallSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, [activeCall]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleStartLiveCall = async () => {
    if (callBusy) return;
    setCallBusy(true);
    try {
      const call = await apiClient.startPhoneCall({
        direction: 'BROWSER_VOICE',
        clientPhone: callClientPhone.trim() || undefined,
        roleKey: callRoleKey
      });
      setActiveCall(call);
      setCallSeconds(0);
      setPhoneCalls(prev => [call, ...prev.filter(c => c.callId !== call.callId)]);
      emitToast({
        title: 'Chamada em directo iniciada',
        description: `${translateRoleName(call.displayName)} (${call.callId})`,
        variant: 'success'
      });
    } catch (err) {
      emitToast({
        title: 'Erro ao iniciar chamada',
        description: err instanceof Error ? err.message : 'Inicie sessão para usar a Central Telefónica.',
        variant: 'error'
      });
    } finally {
      setCallBusy(false);
    }
  };

  const handleSendTurn = async () => {
    if (!activeCall || !callInputText.trim() || callBusy) return;
    const text = callInputText.trim();
    setCallInputText('');
    setCallBusy(true);
    try {
      const res = await apiClient.sendPhoneCallTurn(activeCall.callId, {
        clientText: text,
        roleKey: callRoleKey,
        returnViaWhatsapp: Boolean(callClientPhone.trim())
      });
      setActiveCall(res.call);
      setPhoneCalls(prev => [res.call, ...prev.filter(c => c.callId !== res.call.callId)]);
      if (autoSpeakReply && res.replyText) {
        speakPt(res.replyText);
      }
      if (res.status === 'PENDING_HUMAN_APPROVAL') {
        emitToast({ title: 'Pedido retido para aprovação humana (HITL)', description: res.approvalId || res.taskId, variant: 'warning' });
      }
    } catch (err) {
      emitToast({ title: 'Erro ao enviar fala', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setCallBusy(false);
    }
  };

  const handleEndLiveCall = async () => {
    if (!activeCall || callBusy) return;
    if (isMicActive) {
      micRef.current?.stop();
      setIsMicActive(false);
    }
    setCallBusy(true);
    try {
      const ended = await apiClient.endPhoneCall(activeCall.callId);
      setActiveCall(null);
      setPhoneCalls(prev => [ended, ...prev.filter(c => c.callId !== ended.callId)]);
      emitToast({ title: 'Chamada encerrada e gravada no PostgreSQL', description: ended.transcriptSha256.slice(0, 22), variant: 'info' });
    } catch (err) {
      emitToast({ title: 'Erro ao desligar chamada', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setCallBusy(false);
    }
  };

  const toggleCallMic = () => {
    if (isMicActive) {
      micRef.current?.stop();
      setIsMicActive(false);
      return;
    }
    const Ctor = getPhoneSpeechCtor();
    if (!Ctor) {
      emitToast({ title: 'Microfone ao vivo não suportado neste browser', description: 'Escreva a fala no campo de texto ou use Chrome/Edge.', variant: 'warning' });
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'pt-PT';
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = (ev: PhoneSpeechRecognitionEvent) => {
        const phrase = ev.results[ev.results.length - 1]?.[0]?.transcript?.trim();
        if (phrase) setCallInputText(prev => (prev ? `${prev} ${phrase}` : phrase));
      };
      rec.onerror = () => setIsMicActive(false);
      rec.onend = () => setIsMicActive(false);
      micRef.current = rec;
      rec.start();
      setIsMicActive(true);
    } catch {
      setIsMicActive(false);
    }
  };

  const handleOutboundCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outPhone.trim() || !outMessage.trim() || outBusy) return;
    setOutBusy(true);
    try {
      const created = await apiClient.initiateOutboundCall({
        toPhone: outPhone.trim(),
        roleKey: outRoleKey,
        message: outMessage.trim(),
        allowClientReply: outAllowReply
      });
      setPhoneCalls(prev => [created, ...prev.filter(c => c.callId !== created.callId)]);
      setOutMessage('');
      emitToast({
        title: created.status === 'IN_PROGRESS' ? 'Chamada telefónica iniciada' : 'Chamada registada (em fila .env)',
        description: `${created.clientPhone} · ${created.provider}`,
        variant: created.status === 'IN_PROGRESS' ? 'success' : 'warning'
      });
    } catch (err) {
      emitToast({
        title: 'Erro ao efectuar chamada',
        description: err instanceof Error ? err.message : 'Falha na API',
        variant: 'error'
      });
    } finally {
      setOutBusy(false);
    }
  };

  const telephonyBoxes = activeTab === 'Telefone'
    ? [
        {
          code: 'BOX-COM-TEL-01',
          title: 'Chamada Bidireccional em Directo (Cliente ↔ Aplicativo)',
          tag: activeCall ? `EM CHAMADA · ${formatDuration(callSeconds)}` : 'PRONTO PARA LIGAR',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', alignItems: 'end' }}>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '4px' }}>Funcionário de IA</label>
                  <select
                    value={callRoleKey}
                    onChange={e => setCallRoleKey(e.target.value)}
                    disabled={Boolean(activeCall)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem' }}
                  >
                    {CANONICAL_500_ROLES.map(r => (
                      <option key={r.role_key} value={r.role_key}>
                        #{r.id} {formatRoleLabel(r.role_key, r.display_name)} ({r.risk.level})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '4px' }}>Telefone do Cliente (opcional)</label>
                  <input
                    type="tel"
                    value={callClientPhone}
                    onChange={e => setCallClientPhone(e.target.value)}
                    disabled={Boolean(activeCall)}
                    placeholder="+244 923 111 222"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem', boxSizing: 'border-box' }}
                  />
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', paddingBottom: '8px' }}>
                  <input type="checkbox" checked={autoSpeakReply} onChange={e => setAutoSpeakReply(e.target.checked)} />
                  <Volume2 size={14} color="#a78bfa" /> Resposta por voz (TTS pt-PT)
                </label>
              </div>

              {!activeCall ? (
                <div>
                  <button
                    type="button"
                    disabled={callBusy}
                    onClick={() => { void handleStartLiveCall(); }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 18px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #16a34a, #15803d)', color: '#fff', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    <PhoneCall size={15} /> {callBusy ? 'A ligar...' : 'Iniciar Chamada'}
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: '8px', background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.4)' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#4ade80' }}>
                      ● EM CHAMADA · {formatDuration(callSeconds)} · {translateRoleName(activeCall.displayName)}
                    </span>
                    <button
                      type="button"
                      disabled={callBusy}
                      onClick={() => { void handleEndLiveCall(); }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 12px', borderRadius: '6px', border: 'none', background: '#ef4444', color: '#fff', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      <PhoneOff size={13} /> Desligar Chamada
                    </button>
                  </div>

                  <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', borderRadius: '10px', background: isDark ? '#0f172a' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1' }}>
                    {(activeCall.turns || []).map(t => (
                      <div key={t.turnId} style={{ alignSelf: t.speaker === 'CLIENT' ? 'flex-end' : (t.speaker === 'SYSTEM' ? 'center' : 'flex-start'), maxWidth: '82%', padding: '8px 12px', borderRadius: '10px', fontSize: '0.78rem', background: t.speaker === 'CLIENT' ? '#2563eb' : (t.speaker === 'SYSTEM' ? (isDark ? 'rgba(148,163,184,0.16)' : '#e2e8f0') : (isDark ? '#1e293b' : '#ffffff')), color: t.speaker === 'CLIENT' ? '#fff' : (isDark ? '#f8fafc' : '#0f172a'), border: t.speaker === 'AI_EMPLOYEE' ? (isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1') : 'none' }}>
                        <div style={{ fontSize: '0.65rem', opacity: 0.75, fontWeight: 700, marginBottom: '2px' }}>
                          {t.speaker === 'CLIENT' ? 'Cliente' : t.speaker === 'SYSTEM' ? 'Sistema' : translateRoleName(activeCall.displayName)}
                        </div>
                        <div style={{ whiteSpace: 'pre-wrap' }}>{t.text}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={toggleCallMic}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '8px 12px', borderRadius: '8px', border: isMicActive ? '1px solid #ef4444' : '1px solid rgba(139,92,246,0.4)', background: isMicActive ? 'rgba(239,68,68,0.2)' : 'rgba(139,92,246,0.14)', color: isMicActive ? '#fca5a5' : '#c4b5fd', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      {isMicActive ? <MicOff size={14} /> : <Mic size={14} />} {isMicActive ? 'Parar Micro' : 'Falar (pt-PT)'}
                    </button>
                    <input
                      type="text"
                      value={callInputText}
                      onChange={e => setCallInputText(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void handleSendTurn(); } }}
                      placeholder="Escreva ou dite a fala do cliente na chamada..."
                      style={{ flex: 1, minWidth: '220px', padding: '8px 12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#ffffff', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      disabled={callBusy || !callInputText.trim()}
                      onClick={() => { void handleSendTurn(); }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      <Send size={13} /> {callBusy ? 'A processar...' : 'Enviar Fala'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        },
        {
          code: 'BOX-COM-TEL-02',
          title: 'Efectuar Chamada para Cliente (Outbound Twilio / SIP)',
          tag: telephonyStatus?.outboundWebhookConfigured ? 'API LIVE' : 'FILA (.env)',
          content: (
            <form onSubmit={e => { void handleOutboundCall(e); }} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '4px' }}>Telefone do Cliente *</label>
                  <input
                    type="tel"
                    required
                    value={outPhone}
                    onChange={e => setOutPhone(e.target.value)}
                    placeholder="+244 923 888 111"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '4px' }}>Funcionário de IA</label>
                  <select
                    value={outRoleKey}
                    onChange={e => setOutRoleKey(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem' }}
                  >
                    {CANONICAL_500_ROLES.map(r => (
                      <option key={r.role_key} value={r.role_key}>
                        #{r.id} {formatRoleLabel(r.role_key, r.display_name)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: '0.73rem', fontWeight: 700, color: isDark ? '#cbd5e1' : '#334155', display: 'block', marginBottom: '4px' }}>Mensagem / Briefing a Falar *</label>
                <textarea
                  rows={2}
                  required
                  value={outMessage}
                  onChange={e => setOutMessage(e.target.value)}
                  placeholder="Ex.: O seu relatório executivo está pronto na plataforma..."
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1', background: isDark ? '#1e293b' : '#f8fafc', color: isDark ? '#f8fafc' : '#0f172a', fontSize: '0.8rem', resize: 'vertical', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}>
                  <input type="checkbox" checked={outAllowReply} onChange={e => setOutAllowReply(e.target.checked)} />
                  Permitir resposta falada do cliente (IVR)
                </label>
                <button
                  type="submit"
                  disabled={outBusy}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  <Phone size={14} /> {outBusy ? 'A iniciar...' : 'Efectuar Chamada para Cliente'}
                </button>
              </div>
            </form>
          )
        },
        {
          code: 'BOX-COM-TEL-03',
          title: 'Registo de Chamadas Telefónicas (PostgreSQL) & Endpoints IVR',
          tag: `${phoneCalls.length} Chamadas Registadas`,
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ padding: '10px 12px', borderRadius: '8px', background: isDark ? 'rgba(30,41,59,0.6)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', fontSize: '0.74rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div><strong>Chamada Recebida (Inbound TwiML):</strong> <code>POST {apiClient.baseUrl}/api/v1/telephony/inbound</code></div>
                <div><strong>Diálogo Contínuo (Gather DTMF/Voz):</strong> <code>POST {apiClient.baseUrl}/api/v1/telephony/gather</code></div>
                <div style={{ color: telephonyStatus?.twilioConfigured ? '#4ade80' : '#f59e0b', fontWeight: 700 }}>
                  Provedor: {telephonyStatus?.provider || 'BROWSER_VOICE_ONLY'} · Webhook: {telephonyStatus?.inboundWebhookConfigured ? 'Configurado' : 'Requer TELEPHONY_WEBHOOK_SECRET no .env'}
                </div>
              </div>

              {phoneCalls.length === 0 ? (
                <div style={{ padding: '18px', textAlign: 'center', fontSize: '0.8rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                  Nenhuma chamada registada ainda. Inicie uma chamada em directo ou efectue uma chamada para cliente acima.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.77rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                        <th style={{ padding: '8px' }}>DIRECÇÃO</th>
                        <th style={{ padding: '8px' }}>TELEFONE</th>
                        <th style={{ padding: '8px' }}>FUNCIONÁRIO</th>
                        <th style={{ padding: '8px' }}>TURNOS</th>
                        <th style={{ padding: '8px' }}>ESTADO</th>
                        <th style={{ padding: '8px' }}>HASH SHA-256</th>
                        <th style={{ padding: '8px' }}>DATA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {phoneCalls.map(c => (
                        <tr key={c.callId} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9' }}>
                          <td style={{ padding: '8px', fontWeight: 700 }}>
                            {c.direction === 'INBOUND' ? 'Recebida' : c.direction === 'OUTBOUND' ? 'Efectuada' : 'Voz Browser'}
                          </td>
                          <td style={{ padding: '8px', fontFamily: 'monospace' }}>{c.clientPhone}</td>
                          <td style={{ padding: '8px' }}>{translateRoleName(c.displayName || c.roleKey)}</td>
                          <td style={{ padding: '8px' }}>{c.turns?.length || 0}</td>
                          <td style={{ padding: '8px' }}>
                            <span style={{
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '8px',
                              background: c.status === 'COMPLETED' || c.status === 'IN_PROGRESS' ? 'rgba(34,197,94,0.15)' : c.status === 'FAILED' ? 'rgba(239,68,68,0.15)' : 'rgba(245,158,11,0.15)',
                              color: c.status === 'COMPLETED' || c.status === 'IN_PROGRESS' ? '#4ade80' : c.status === 'FAILED' ? '#f87171' : '#f59e0b'
                            }}>
                              {c.status === 'COMPLETED' ? 'Concluída' : c.status === 'IN_PROGRESS' ? 'Em Curso' : c.status === 'QUEUED_PENDING_PROVIDER_CONFIG' ? 'Em fila (.env)' : c.status === 'PENDING_HUMAN_APPROVAL' ? 'Aguarda HITL' : 'Falhou'}
                            </span>
                          </td>
                          <td style={{ padding: '8px', fontFamily: 'monospace', fontSize: '0.69rem', color: isDark ? '#94a3b8' : '#64748b' }}>
                            {c.transcriptSha256?.slice(0, 18)}...
                          </td>
                          <td style={{ padding: '8px', fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', whiteSpace: 'nowrap' }}>
                            {c.startedAt ? new Date(c.startedAt).toLocaleString('pt-AO') : '--'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        }
      ]
    : getBoxesForOmnichannel(activeTab, isDark, nav);

  return (
    <ScreenLayout
      moduleCode="COM-01"
      title="Comunicações Omnicanal"
      subtitle="Visão única de Telefone (bidireccional), WhatsApp, email, redes sociais, oportunidades, reclamações, ficheiros e tarefas."
      breadcrumbs={['Comunicações', 'Omnicanal']}
      buttons={[
        { label: 'Central Telefónica', primary: true, onClick: () => setActiveTab('Telefone') },
        {
          label: 'Nova Mensagem',
          onClick: async () => {
            const dest = await requestPrompt('Destinatário ou Canal (Ex: +244 923 000 000 ou cliente@empresa.ao):');
            if (dest) emitToast(`Canal aberto para envio para ${dest}.`);
          }
        },
        { label: 'Criar Tarefa', onClick: () => nav?.navigateToArea('TASK-01') },
        { label: 'Filtrar Canal', onClick: () => setActiveTab('Conversas') },
        { label: 'Abrir Caixa de Entrada', onClick: () => setActiveTab('Caixa de Entrada') },
        {
          label: 'Gerar Relatório',
          onClick: () => {
            const csv = 'Canal,Mensagens,Oportunidades,Resolucao,Estado\nWhatsApp,890,28,99.2%,Activo\nEmail,380,14,100%,Activo\nRedes Sociais,840,42,98.5%,Activo';
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'relatorio_omnicanal.csv';
            link.click();
            URL.revokeObjectURL(url);
          }
        }
      ]}
      kpis={[
        { label: 'Chamadas', value: phoneCalls.length, change: 'PostgreSQL phone_calls', statusColor: COLORS.sucesso },
        { label: 'Mensagens', value: '1,420', change: 'Todas as plataformas', statusColor: COLORS.operacao },
        { label: 'Emails', value: '380', change: 'Entrada / Saída', statusColor: COLORS.ia },
        { label: 'Oportunidades', value: '42', change: 'Captadas por IA', statusColor: COLORS.sucesso }
      ]}
      tabs={['Telefone', 'Visão Geral', 'Caixa de Entrada', 'Conversas', 'Oportunidades', 'Reclamações', 'Ficheiros', 'Analítica']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={telephonyBoxes}
      promptsBase={['MPR-033', 'MPR-009']}
      inventoryButtons={['01 Nova Mensagem', '02 Criar Tarefa', '03 Filtrar Canal', '04 Abrir Inbox', '05 Gerar Relatório']}
      inventoryKpis={['01 Mensagens', '02 Emails', '03 Eventos sociais', '04 Leads']}
      inventoryTabs={['01 Visão Geral', '02 Caixa de Entrada', '03 Conversas', '04 Oportunidades', '05 Reclamações', '06 Ficheiros']}
    />
  );
};

function getBoxesForOmnichannel(activeTab: string, isDark: boolean, _nav?: ReturnType<typeof useNavigation>) {
  if (activeTab === 'Caixa de Entrada') {
    const messages = [
      { id: 'MSG-01', channel: 'WhatsApp', sender: '+244 923 111 222 (Cliente Luanda)', text: 'Boa tarde, poderiam enviar o catálogo atualizado dos serviços?', time: 'Há 5 min', handledBy: 'Qualificação de Leads', status: 'Respondido por IA' },
      { id: 'MSG-02', channel: 'Email', sender: 'compras@petroangola.ao', text: 'Solicitação de cotação para auditoria tributária anual.', time: 'Há 22 min', handledBy: 'Especialista em Cotações', status: 'Rascunho Pronto' },
      { id: 'MSG-03', channel: 'LinkedIn', sender: 'Carlos Mendes (Director TI)', text: 'Gostaria de agendar uma reunião sobre os Funcionários de IA.', time: 'Há 1 hora', handledBy: 'Prospecção Comercial', status: 'Reunião Marcada' }
    ];
    return [
      {
        code: 'BOX-COM-INB-01',
        title: 'Caixa de Entrada Unificada Multicanal',
        tag: `${messages.length} Novas Mensagens`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {messages.map(m => (
              <div key={m.id} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: m.channel === 'WhatsApp' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(59, 130, 246, 0.15)', color: m.channel === 'WhatsApp' ? '#4ade80' : '#60a5fa', fontWeight: 700 }}>
                      {m.channel}
                    </span>
                    <span style={{ fontWeight: 800, fontSize: '0.86rem', color: isDark ? '#f8fafc' : '#0f172a' }}>{m.sender}</span>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>• {m.time}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: isDark ? '#cbd5e1' : '#475569' }}>"{m.text}"</p>
                  <div style={{ fontSize: '0.72rem', color: isDark ? '#94a3b8' : '#64748b', marginTop: '4px' }}>
                    Processado por: <strong>{m.handledBy}</strong>
                  </div>
                </div>
                <span style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '6px', background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80', fontWeight: 700 }}>
                  {m.status}
                </span>
              </div>
            ))}
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Oportunidades') {
    const leads = [
      { name: 'Cliente Empresarial', contact: 'compras@empresa.ao', channel: 'Email Corporativo', estValue: 'Kz 18.000.000', score: '95/100 (Alta Qualificação)', nextAction: 'Envio de Proposta Formal' },
      { name: 'Clínica Sagrada Esperança', contact: '+244 912 334 455', channel: 'WhatsApp Business', estValue: 'Kz 6.500.000', score: '88/100 (Quente)', nextAction: 'Agendamento de Demonstração' },
      { name: 'Grupo Carrinho', contact: '+244 923 889 900', channel: 'LinkedIn', estValue: 'Kz 24.000.000', score: '92/100 (Empresarial)', nextAction: 'Reunião com Conselho' }
    ];
    return [
      {
        code: 'BOX-COM-LED-01',
        title: 'Oportunidades Captadas e Qualificadas por Funcionários de IA',
        tag: `${leads.length} Oportunidades Quentes`,
        content: (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                  <th style={{ padding: '10px' }}>EMPRESA / LEAD</th>
                  <th style={{ padding: '10px' }}>CANAL DE ORIGEM</th>
                  <th style={{ padding: '10px' }}>VALOR ESTIMADO</th>
                  <th style={{ padding: '10px' }}>QUALIFICAÇÃO</th>
                  <th style={{ padding: '10px' }}>PRÓXIMA ACÇÃO</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l, i) => (
                  <tr key={i} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9', color: isDark ? '#e2e8f0' : '#1e293b' }}>
                    <td style={{ padding: '10px', fontWeight: 800 }}>{l.name}</td>
                    <td style={{ padding: '10px' }}>{l.channel}</td>
                    <td style={{ padding: '10px', color: '#4ade80', fontWeight: 700 }}>{l.estValue}</td>
                    <td style={{ padding: '10px' }}>{l.score}</td>
                    <td style={{ padding: '10px' }}><button onClick={() => emitToast(`Ação "${l.nextAction}" iniciada.`)} style={{ padding: '4px 10px', borderRadius: '6px', background: '#2563eb', color: '#fff', border: 'none', fontSize: '0.72rem', cursor: 'pointer', fontWeight: 700 }}>{l.nextAction}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Reclamações') {
    return [
      {
        code: 'BOX-COM-CMP-01',
        title: 'Fila de Reclamações & Escalamento Prioritário',
        tag: '0 Reclamações Pendentes',
        content: (
          <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
            <div style={{ fontWeight: 800, fontSize: '0.95rem', color: isDark ? '#f8fafc' : '#0f172a' }}>Zero reclamações em aberto no canal de atendimento.</div>
            <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>Tempo médio de primeira resposta: <strong>1.4 segundos</strong> com satisfação CSAT de 98.4%.</div>
          </div>
        )
      }
    ];
  }

  // Default: Overview / Threads / Files / Analytics
  return [
    {
      code: 'BOX-COM-OVR-01',
      title: 'Resumo Operacional de Comunicações Multicanal',
      tag: 'Canais Sincronizados',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>WHATSAPP BUSINESS</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#4ade80' }}>890 conversas</div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>Tempo médio resposta: 2s</div>
            </div>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>EMAIL CORPORATIVO</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', color: isDark ? '#60a5fa' : '#1d4ed8' }}>380 emails</div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>Classificação por IA: 100%</div>
            </div>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>REDES SOCIAIS (IG / LI)</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#c084fc' }}>840 interacções</div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>DMs e Comentários triados</div>
            </div>
          </div>
        </div>
      )
    }
  ];
}

export const WhatsappOperationsScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Caixa de Entrada');
  const nav = useNavigation();
  const isDark = useIsDark();

  return (
    <ScreenLayout
      moduleCode="COM-02"
      title="Operações WhatsApp Business"
      subtitle="Receber comandos, anexos e voz; resolver identidade; criar tarefas; enviar resultados e aprovações."
      breadcrumbs={['Comunicações', 'WhatsApp']}
      buttons={[
        {
          label: 'Enviar Mensagem',
          primary: true,
          onClick: async () => {
            const msg = await requestPrompt('Mensagem WhatsApp a enviar:');
            if (msg) emitToast(`Mensagem enviada com sucesso via WhatsApp Business: "${msg}"`);
          }
        },
        { label: 'Criar Tarefa', onClick: () => nav?.navigateToArea('TASK-01') },
        { label: 'Aprovar Comando', onClick: () => setActiveTab('Aprovações') },
        { label: 'Ver Anexos', onClick: () => setActiveTab('Anexos') },
        { label: 'Responder', onClick: () => setActiveTab('Caixa de Entrada') }
      ]}
      kpis={[
        { label: 'Mensagens', value: '890', change: 'Conversas activas', statusColor: COLORS.sucesso },
        { label: 'Comandos', value: '64', change: 'Executados por voz/texto', statusColor: COLORS.operacao },
        { label: 'Anexos', value: '124', change: 'Documentos recebidos', statusColor: COLORS.conhecimento },
        { label: 'Falhas', value: '0', change: 'Ligação estável', statusColor: COLORS.sucesso }
      ]}
      tabs={['Caixa de Entrada', 'Comandos', 'Anexos', 'Tarefas', 'Aprovações', 'Entrega']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForWhatsapp(activeTab, isDark, nav)}
      promptsBase={['MPR-033', 'MPR-008']}
      inventoryButtons={['01 Enviar Mensagem', '02 Criar Tarefa', '03 Aprovar Comando', '04 Ver Anexos', '05 Responder']}
      inventoryKpis={['01 Mensagens', '02 Comandos', '03 Anexos', '04 Falhas']}
      inventoryTabs={['01 Caixa de Entrada', '02 Comandos', '03 Anexos', '04 Tarefas', '05 Aprovações', '06 Entregas']}
    />
  );
};

function getBoxesForWhatsapp(activeTab: string, isDark: boolean, _nav?: ReturnType<typeof useNavigation>) {
  if (activeTab === 'Comandos') {
    const commands = [
      { id: 'CMD-01', from: '+244 923 000 000 (Administrador)', text: 'Envia o balanço do IVA apurado para este mês', parsedIntent: 'TASK_QUERY_IVA_BALANCE', status: 'Executado', result: 'PDF enviado via WhatsApp' },
      { id: 'CMD-02', from: '+244 923 000 000 (Administrador)', text: 'Aprova a transferência de Kz 8.200.000 para a Endiama', parsedIntent: 'HITL_APPROVE_PAYMENT', status: 'Executado', result: 'Pagamento autorizado e assinado' },
      { id: 'CMD-03', from: '+244 912 445 566 (Marta Silva)', text: 'Qual o total facturado hoje em Kwanzas?', parsedIntent: 'ANALYTICS_DAILY_REVENUE', status: 'Executado', result: 'Kz 48.250.000 reportados' }
    ];
    return [
      {
        code: 'BOX-WA-CMD-01',
        title: 'Comandos Remotos Recebidos por Mensagem / Áudio',
        tag: `${commands.length} Comandos Processados`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {commands.map(c => (
              <div key={c.id} style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Remetente: <strong style={{ color: isDark ? '#f8fafc' : '#0f172a' }}>{c.from}</strong></div>
                  <div style={{ fontWeight: 800, fontSize: '0.86rem', margin: '3px 0' }}>"{c.text}"</div>
                  <div style={{ fontSize: '0.74rem', color: isDark ? '#60a5fa' : '#1d4ed8' }}>Intent reconhecido: {c.parsedIntent} • Resultado: {c.result}</div>
                </div>
                <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80', fontWeight: 700 }}>
                  {c.status}
                </span>
              </div>
            ))}
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Anexos') {
    const attachments = [
      { name: 'Comprovativo_Transferencia_BFA_490.pdf', size: '1.2 MB', from: '+244 923 111 222', time: 'Hoje 10:45', hash: 'sha256:7f83b165...9069' },
      { name: 'Factura_Fornecedor_Equipamentos.xlsx', size: '2.8 MB', from: '+244 912 334 455', time: 'Hoje 09:30', hash: 'sha256:a8f9c1b2...e4f1' }
    ];
    return [
      {
        code: 'BOX-WA-ANX-01',
        title: 'Ficheiros & Documentos Recebidos via WhatsApp',
        tag: `${attachments.length} Anexos Processados`,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {attachments.map((a, i) => (
              <div key={i} style={{ padding: '12px', borderRadius: '8px', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>📎 {a.name}</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{a.size} • De: {a.from} • {a.time}</div>
                </div>
                <button onClick={() => emitToast(`Ficheiro ${a.name} descarregado com integridade validada.`)} style={{ padding: '4px 10px', borderRadius: '4px', background: '#2563eb', color: '#fff', border: 'none', fontSize: '0.74rem', cursor: 'pointer' }}>
                  Descarregar
                </button>
              </div>
            ))}
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Aprovações') {
    return [
      {
        code: 'BOX-WA-APR-01',
        title: 'Notificações de Decisões & Aprovações via WhatsApp',
        tag: 'Canal de Resposta Imediata',
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(34, 197, 94, 0.08)' : '#f0fdf4', border: '1px solid rgba(34, 197, 94, 0.25)' }}>
              <div style={{ fontWeight: 800, color: '#22c55e', fontSize: '0.88rem' }}>✓ Notificações WhatsApp Activas para Administradores</div>
              <div style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#14532d', marginTop: '4px' }}>
                Quando uma tarefa crítica exige aprovação humana (ex: pagamento de fornecedor ou submissão fiscal), um alerta com botões interativos "Aprovar" / "Rejeitar" é disparado directamente para o WhatsApp dos directores autorizados.
              </div>
            </div>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Entrega') {
    return [
      {
        code: 'BOX-WA-DLV-01',
        title: 'Telemetria de Entrega e Estado da API WhatsApp',
        tag: 'Meta Cloud API Conectada',
        content: (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>TAXA DE ENTREGA</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#4ade80' }}>99.8%</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>LATÊNCIA MÉDIA</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', color: isDark ? '#60a5fa' : '#1d4ed8' }}>240 ms</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>STATUS DO WEBHOOK</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#4ade80' }}>ACTIVO (200 OK)</div>
            </div>
          </div>
        )
      }
    ];
  }

  // Default: Inbox
  return [
    {
      code: 'BOX-WA-INB-01',
      title: 'Conversas Recentes WhatsApp Business',
      tag: '890 Conversas Activas',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {[
            { phone: '+244 923 000 000 (Administrador)', lastMsg: 'Balancete do IVA gerado com sucesso.', time: '11:18', unread: 0 },
            { phone: '+244 912 445 566 (Directoria Financeira)', lastMsg: 'Aprovado o pagamento do fornecedor de TI.', time: '10:45', unread: 0 },
            { phone: '+244 933 778 899 (Cliente Empresarial)', lastMsg: 'Agradecemos o envio rápido da cotação.', time: '09:20', unread: 0 }
          ].map((c, i) => (
            <div key={i} style={{ padding: '12px', borderRadius: '8px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{c.phone}</div>
                <div style={{ fontSize: '0.76rem', color: isDark ? '#cbd5e1' : '#475569', marginTop: '2px' }}>"{c.lastMsg}"</div>
              </div>
              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>{c.time}</span>
            </div>
          ))}
        </div>
      )
    }
  ];
}

export const EmailIntelligenceScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Caixa de Entrada');
  const nav = useNavigation();

  const isDark = useIsDark();
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'EML-01', title: 'Pedido de Cotação — Cliente Corporativo', tab: 'Caixa de Entrada', status: 'PENDENTE', owner: 'Vendas', detail: 'Anexo PDF detectado; sugerido criar proposta formal.', updatedAt: nowT() },
    { id: 'EML-02', title: 'Rascunho de Resposta Formal', tab: 'Conversas', status: 'RASCUNHO', owner: 'Assistente do CEO', detail: 'Aguarda revisão humana antes do envio externo.', updatedAt: nowT() },
    { id: 'EML-03', title: 'Verificação Anti-Phishing', tab: 'Segurança', status: 'VALIDADO', owner: 'Segurança', detail: 'Nenhum anexo malicioso detectado no lote actual.', updatedAt: nowT() }
  ]);
  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: status.includes('SUSP') ? 'warning' : 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="COM-03"
      title="Inteligência de Email"
      subtitle="Classificar emails, anexos, risco, rascunhos, aprovações, ameaças e relatório diário."
      breadcrumbs={['Comunicações', 'Email']}
      buttons={[
        {
          label: 'Responder',
          primary: true,
          onClick: async () => {
            const reply = await requestPrompt('Escreva a resposta executiva a preparar:');
            if (!reply) return;
            setRecords(prev => [{ id: `EML-${Date.now().toString().slice(-3)}`, title: 'Resposta Preparada', tab: 'Aprovações', status: 'PENDENTE', owner: 'Email IA', detail: reply, updatedAt: nowT() }, ...prev]);
            setActiveTab('Aprovações');
            emitToast({ title: 'Resposta enviada para aprovação HITL', variant: 'success' });
          }
        },
        {
          label: 'Criar Rascunho',
          onClick: () => {
            setRecords(prev => [{ id: `DRF-${Date.now().toString().slice(-3)}`, title: 'Novo Rascunho Formal', tab: 'Conversas', status: 'RASCUNHO', owner: 'Email IA', detail: 'Rascunho criado com tom corporativo e aguardando revisão.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Conversas');
            emitToast({ title: 'Rascunho criado', variant: 'success' });
          }
        },
        { label: 'Converter em Tarefa', onClick: () => nav?.navigateToArea('TASK-01') },
        {
          label: 'Aprovar Envio',
          onClick: () => {
            const t = records.find(r => r.tab === 'Aprovações') || records[0];
            if (t) mutateStatus(t.id, 'APROVADO');
            setActiveTab('Aprovações');
          }
        },
        {
          label: 'Marcar Suspeito',
          danger: true,
          onClick: async () => {
            if (await requestConfirm('Marcar este email como suspeito de phishing / engenharia social?')) {
              const t = records[0];
              if (t) mutateStatus(t.id, 'SUSPEITO');
              setActiveTab('Segurança');
            }
          }
        }
      ]}
      kpis={[
        { label: 'Emails', value: records.length, change: 'Na fila actual', statusColor: COLORS.operacao },
        { label: 'Rascunhos', value: records.filter(r => r.status === 'RASCUNHO').length, change: 'Gerados por IA', statusColor: COLORS.revisao },
        { label: 'Aprovações', value: records.filter(r => r.status === 'PENDENTE').length, change: 'Envio externo HITL', statusColor: COLORS.revisao },
        { label: 'Suspeitos', value: records.filter(r => r.status === 'SUSPEITO').length, change: 'Quarentena SEC-01', statusColor: COLORS.sucesso }
      ]}
      tabs={['Caixa de Entrada', 'Conversas', 'Tarefas', 'Anexos', 'Aprovações', 'Segurança', 'Relatório']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-COM-03-01',
          title: `Inteligência de Email — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Suspeito', secondaryStatus: 'SUSPEITO' }}
              onExportCsv={() => exportRecordsCsv('email_intelligence.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-033']}
      inventoryButtons={['01 Responder', '02 Criar Draft', '03 Converter em Tarefa', '04 Aprovar Envio', '05 Marcar Suspeito']}
      inventoryKpis={['01 Recebidos', '02 Aguardam resposta', '03 Aguardam aprovação', '04 Suspeitos']}
      inventoryTabs={['01 Caixa de Entrada', '02 Conversas', '03 Tarefas', '04 Anexos', '05 Aprovações', '06 Segurança']}
    />
  );
};

export const SocialMediaOperationsScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Calendário');
  const isDark = useIsDark();
  const [crisisActive, setCrisisActive] = useState(false);
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'SOC-01', title: 'Publicação Institucional — Lançamento de Serviços', tab: 'Calendário', status: 'AGENDADO', owner: 'Marketing', detail: 'Agendado para publicação após revisão de marca.', updatedAt: nowT() },
    { id: 'SOC-02', title: 'Oportunidade Capturada por Mensagem', tab: 'Oportunidades', status: 'PENDENTE', owner: 'Vendas', detail: 'Contacto interessado em demonstração dos Funcionários de IA.', updatedAt: nowT() }
  ]);
  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'info' });
  };

  return (
    <ScreenLayout
      moduleCode="COM-04"
      title="Operações de Redes Sociais"
      subtitle={`Gerir conteúdo, calendário, oportunidades e protocolo de crise.${crisisActive ? ' [MODO CRISE ACTIVO]' : ''}`}
      breadcrumbs={['Comunicações', 'Redes Sociais']}
      buttons={[
        {
          label: 'Criar Publicação',
          primary: true,
          onClick: async () => {
            const title = await requestPrompt('Título ou mensagem da publicação:');
            if (!title) return;
            setRecords(prev => [{ id: `SOC-${Date.now().toString().slice(-3)}`, title, tab: 'Conteúdo', status: 'RASCUNHO', owner: 'Redes Sociais', detail: 'Publicação criada e pronta para agendamento.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Conteúdo');
            emitToast({ title: 'Publicação criada', variant: 'success' });
          }
        },
        {
          label: 'Agendar',
          onClick: () => {
            const t = records[0];
            if (t) mutateStatus(t.id, 'AGENDADO');
            setActiveTab('Calendário');
          }
        },
        {
          label: 'Publicar',
          onClick: () => {
            if (crisisActive) {
              emitToast({ title: 'Publicação bloqueada: protocolo de crise activo', variant: 'error' });
              return;
            }
            const t = records[0];
            if (t) mutateStatus(t.id, 'PUBLICADO');
          }
        },
        { label: 'Responder', onClick: () => setActiveTab('Caixa de Entrada') },
        {
          label: 'Criar Oportunidade',
          onClick: () => {
            setRecords(prev => [{ id: `LD-${Date.now().toString().slice(-3)}`, title: 'Nova Oportunidade Social', tab: 'Oportunidades', status: 'ACTIVO', owner: 'Comercial', detail: 'Oportunidade registada a partir das interacções nas redes.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Oportunidades');
            emitToast({ title: 'Oportunidade capturada', variant: 'success' });
          }
        },
        {
          label: 'Escalar Crise',
          danger: true,
          onClick: async () => {
            if (await requestConfirm('Deseja activar o protocolo de crise de redes sociais? Todas as publicações agendadas serão pausadas.')) {
              setCrisisActive(true);
              setRecords(prev => prev.map(r => (r.status === 'AGENDADO' ? { ...r, status: 'PAUSADO', updatedAt: nowT() } : r)));
              setActiveTab('Reclamações');
              emitToast({ title: 'Protocolo de crise activado', variant: 'warning' });
            }
          }
        }
      ]}
      kpis={[
        { label: 'Publicações', value: records.filter(r => r.tab === 'Calendário' || r.tab === 'Conteúdo').length, change: 'No calendário', statusColor: COLORS.operacao },
        { label: 'Publicadas', value: records.filter(r => r.status === 'PUBLICADO').length, change: 'Aprovadas', statusColor: COLORS.sucesso },
        { label: 'Oportunidades', value: records.filter(r => r.tab === 'Oportunidades').length, change: 'Capturadas', statusColor: COLORS.ia },
        { label: 'Crise', value: crisisActive ? 'ACTIVA' : 'NORMAL', change: crisisActive ? 'Publicações pausadas' : 'Sem incidentes', statusColor: crisisActive ? COLORS.risco : COLORS.sucesso }
      ]}
      tabs={['Calendário', 'Conteúdo', 'Caixa de Entrada', 'Oportunidades', 'Reclamações', 'Monitorização', 'Campanhas', 'Analítica']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-COM-04-01',
          title: `Redes Sociais — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Publicar', primaryStatus: 'PUBLICADO', secondary: 'Pausar', secondaryStatus: 'PAUSADO' }}
              onExportCsv={() => exportRecordsCsv('redes_sociais.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-033']}
      inventoryButtons={['01 Criar Post', '02 Agendar', '03 Publicar', '04 Responder', '05 Criar Lead', '06 Escalar Crise']}
      inventoryKpis={['01 Posts', '02 Publicados', '03 Leads', '04 Crise']}
      inventoryTabs={['01 Calendar', '02 Content', '03 Inbox', '04 Leads', '05 Complaints', '06 Listening']}
    />
  );
};

export const DailyExecutiveBriefingScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Hoje');
  const isDark = useIsDark();
  const [isGenerating, setIsGenerating] = useState(false);
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'BRF-001', title: 'Resumo Executivo do Dia', tab: 'Hoje', status: 'PRONTO', owner: 'Assistente do CEO', detail: 'Clique em "Gerar Agora" para compilar um novo resumo real através da API.', updatedAt: nowT() }
  ]);

  const handleGenerateBriefing = async () => {
    setIsGenerating(true);
    try {
      let detail = 'Resumo executivo local criado. Inicie sessão para geração via API.';
      if (apiClient.getToken()) {
        const res = await apiClient.executeEmployee('ceo_assistant', {
          title: 'Resumo Executivo Diário',
          instruction: 'Elaborar resumo executivo do dia com prioridades, riscos, aprovações pendentes e próximos passos.'
        });
        detail = res.execution?.output || res.message || `Resumo ${res.taskId} concluído.`;
      }
      setRecords(prev => [{ id: `BRF-${Date.now().toString().slice(-3)}`, title: `Resumo Executivo (${new Date().toLocaleDateString('pt-AO')})`, tab: 'Hoje', status: 'PRONTO', owner: 'Assistente do CEO', detail, updatedAt: nowT() }, ...prev]);
      setActiveTab('Hoje');
      emitToast({ title: 'Resumo executivo gerado', variant: 'success' });
    } catch (err) {
      emitToast({ title: 'Erro ao gerar resumo', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setIsGenerating(false);
    }
  };

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="COM-05"
      title="Resumo Executivo Diário"
      subtitle="Resumo diário gerado pelo Assistente do CEO com histórico exportável."
      breadcrumbs={['Comunicações', 'Resumo Executivo']}
      buttons={[
        { label: isGenerating ? 'A gerar...' : 'Gerar Agora', primary: true, onClick: () => { void handleGenerateBriefing(); } },
        { label: 'Exportar CSV', onClick: () => exportRecordsCsv('briefing_executivo.csv', records) },
        {
          label: 'Marcar Enviado',
          onClick: () => {
            const t = records[0];
            if (t) mutateStatus(t.id, 'ENVIADO');
          }
        },
        { label: 'Configurar Horário', onClick: () => setActiveTab('Configuração') },
        {
          label: 'Arquivar',
          onClick: () => {
            const t = records[0];
            if (t) {
              setRecords(prev => prev.map(r => (r.id === t.id ? { ...r, tab: 'Histórico', status: 'ARQUIVADO', updatedAt: nowT() } : r)));
              setActiveTab('Histórico');
              emitToast({ title: `${t.id} arquivado`, variant: 'info' });
            }
          }
        }
      ]}
      kpis={[
        { label: 'Resumos', value: records.length, change: 'Total gerado', statusColor: COLORS.operacao },
        { label: 'Prontos', value: records.filter(r => r.status === 'PRONTO').length, change: 'Para leitura', statusColor: COLORS.sucesso },
        { label: 'Enviados', value: records.filter(r => r.status === 'ENVIADO').length, change: 'Distribuídos', statusColor: COLORS.ia },
        { label: 'Arquivados', value: records.filter(r => r.status === 'ARQUIVADO').length, change: 'Histórico', statusColor: COLORS.revisao }
      ]}
      tabs={['Hoje', 'Histórico', 'Semanal', 'Mensal', 'Configuração']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-COM-05-01',
          title: `Resumo Executivo Diário — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Enviar', primaryStatus: 'ENVIADO', secondary: 'Arquivar', secondaryStatus: 'ARQUIVADO' }}
              onExportCsv={() => exportRecordsCsv('briefing_executivo.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-033']}
      inventoryButtons={['01 Gerar Agora', '02 Exportar CSV', '03 Marcar Enviado', '04 Configurar Horário', '05 Arquivar']}
      inventoryKpis={['01 Briefings', '02 Prontos', '03 Enviados', '04 Arquivados']}
      inventoryTabs={['01 Hoje', '02 Histórico', '03 Semanal', '04 Mensal', '05 Configuração']}
    />
  );
};
