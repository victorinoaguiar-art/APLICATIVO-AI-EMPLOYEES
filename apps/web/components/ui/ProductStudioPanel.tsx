'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiClient } from '../../lib/apiClient';

interface Props {
  isDark: boolean;
}

export function ProductStudioPanel({ isDark }: Props) {
  const [tab, setTab] = useState<'interview' | 'custom' | 'voice' | 'marketplace'>('interview');
  const [interviews, setInterviews] = useState<Array<Record<string, unknown>>>([]);
  const [customs, setCustoms] = useState<Array<Record<string, unknown>>>([]);
  const [voices, setVoices] = useState<Array<Record<string, unknown>>>([]);
  const [voiceCatalog, setVoiceCatalog] = useState<Array<Record<string, unknown>>>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>('pt-ao-executivo-neutro');
  const [listings, setListings] = useState<Array<Record<string, unknown>>>([]);
  const [marketSearch, setMarketSearch] = useState<string>('');
  const [roleKey, setRoleKey] = useState<string>('bank_reconciliation');
  const [context, setContext] = useState<string>('Distribuidora em Luanda com 3 contas bancárias AOA');
  const [customName, setCustomName] = useState<string>('Especialista Cobranças Luanda');
  const [voiceText, setVoiceText] = useState<string>('Preparar resumo semanal de cobranças pendentes');
  const [marketTitle, setMarketTitle] = useState<string>('Analista IVA Angola');
  const [msg, setMsg] = useState<string>('');

  const loadAll = useCallback(async () => {
    try {
      const [iv, ce, vs, vc, mk] = await Promise.all([
        apiClient.listHiringInterviews(),
        apiClient.listCustomEmployees(),
        apiClient.listVoiceSessions(),
        apiClient.getVoiceCatalog(),
        apiClient.searchMarketplaceListings({ q: marketSearch || undefined })
      ]);
      setInterviews(iv.interviews || []);
      setCustoms(ce.employees || []);
      setVoices(vs.sessions || []);
      setVoiceCatalog(vc.voices || []);
      setListings(mk.listings || []);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao carregar estúdio de produto.');
    }
  }, [marketSearch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const border = isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';
  const inputStyle: React.CSSProperties = { padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain };

  const handleInterview = async () => {
    try {
      await apiClient.createHiringInterview({ roleKey, businessContext: context });
      setMsg('Entrevista simulada criada (explicitamente marcada como não certificada).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao criar entrevista.');
    }
  };

  const handleCustomCreate = async () => {
    try {
      await apiClient.createCustomEmployee({
        name: customName,
        profession: 'Gestor de Cobranças',
        specialty: 'Contas correntes em AOA',
        department: 'Financeiro',
        originMode: 'MANUAL_CONFIG',
        mission: 'Acompanhar facturas vencidas e preparar planos de cobrança supervisionados em Luanda.',
        autonomyLevel: 'L1',
        financialLimitCentimos: 50000000,
        tools: ['excel_export', 'document_reader']
      });
      setMsg('Funcionário personalizado criado em rascunho v1 com validação estrutural.');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao criar funcionário personalizado.');
    }
  };

  const handleVoiceSend = async () => {
    try {
      const res = await apiClient.createVoiceSession({ transcriptText: voiceText, voiceLocale: 'pt-PT', selectedVoiceId: selectedVoice, roleKey });
      setMsg(res.requiresVisualConfirmation ? 'Operação sensível detectada: exige confirmação visual obrigatória.' : 'Transcrição de voz registada (TEST_ADAPTER / 0,00 Kz local).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Confirmação visual necessária (HTTP 428) ou erro.');
      await loadAll();
    }
  };

  const handleInterruptVoice = async (id: string) => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      await apiClient.interruptVoiceSession(id);
      setMsg(`Resposta de voz ${id} interrompida.`);
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao interromper voz.');
    }
  };

  const handleListingCreate = async () => {
    try {
      await apiClient.createMarketplaceListing({
        title: marketTitle,
        category: 'Fiscalidade',
        summary: 'Especialista em revisão de mapas de IVA 14% em Angola.',
        monthlyPriceCentimos: 9500000,
        declaredTools: ['excel_export', 'document_reader']
      });
      setMsg('Listagem submetida em estado RASCUNHO no Marketplace.');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao criar listagem.');
    }
  };

  const handleTryListing = async (id: string) => {
    try {
      const r = await apiClient.tryMarketplaceListing(id, 'Demonstrar revisão preliminar de IVA 14%');
      setMsg(String(r.sampleOutput || 'Demonstração sandbox executada.'));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro na demonstração sandbox.');
    }
  };

  return (
    <section data-testid="product-studio-panel" style={{ width: '100%', minWidth: 0 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: '1.25rem', color: textMain }}>Estúdio de Produto, Voz & Marketplace (M55–M59)</h2>
      <p style={{ margin: '0 0 14px', fontSize: '0.82rem', color: textSub }}>
        Contratação por entrevista, construtor visual de funcionários personalizados, consola de voz PT-AO/PT-PT com confirmação visual e Marketplace com sandbox.
      </p>

      {msg && <div style={{ padding: '10px 14px', borderRadius: '8px', background: isDark ? 'rgba(30,64,175,0.28)' : '#dbeafe', color: textMain, marginBottom: '12px', fontSize: '0.82rem', border }}>{msg}</div>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
        {([
          ['interview', `Entrevistas (${interviews.length})`],
          ['custom', `Personalizados (${customs.length})`],
          ['voice', `Voz (${voices.length})`],
          ['marketplace', `Marketplace (${listings.length})`]
        ] as const).map(([k, label]) => (
          <button key={k} data-testid={`studio-tab-${k}`} onClick={() => setTab(k)} style={{ padding: '8px 14px', borderRadius: '8px', border, background: tab === k ? '#2563eb' : cardBg, color: tab === k ? '#fff' : textMain, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'interview' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <input value={roleKey} onChange={e => setRoleKey(e.target.value)} placeholder="roleKey" style={inputStyle} />
            <input value={context} onChange={e => setContext(e.target.value)} placeholder="Contexto empresarial" style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
            <button onClick={() => void handleInterview()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Iniciar Entrevista</button>
          </div>
          {interviews.map(iv => (
            <div key={String(iv.id)} style={{ padding: '8px 0', borderTop: border, fontSize: '0.8rem', color: textMain }}>
              <strong>{String(iv.role_key)}</strong> — {String(iv.status)} · Simulada: {iv.is_simulated_interview ? 'Sim (não certificada)' : 'Não'}
            </div>
          ))}
        </div>
      )}

      {tab === 'custom' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <input value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Nome do funcionário" style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
            <button onClick={() => void handleCustomCreate()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Criar Personalizado</button>
          </div>
          {customs.map(ce => (
            <div key={String(ce.id)} style={{ padding: '8px 0', borderTop: border, fontSize: '0.8rem', color: textMain }}>
              <strong>{String(ce.name)}</strong> ({String(ce.department)}) — v{String(ce.current_version)} · {String(ce.status)}
            </div>
          ))}
        </div>
      )}

      {tab === 'voice' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <select value={selectedVoice} onChange={e => setSelectedVoice(e.target.value)} style={inputStyle}>
              {voiceCatalog.map(vc => (
                <option key={String(vc.voiceId)} value={String(vc.voiceId)}>{String(vc.label)}</option>
              ))}
            </select>
            <input value={voiceText} onChange={e => setVoiceText(e.target.value)} placeholder="Instrução por voz (transcrição teste)" style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
            <button onClick={() => void handleVoiceSend()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Enviar Transcrição</button>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: '0.74rem', color: textSub }}>
            Pagamentos e operações críticas nunca são autorizados exclusivamente por voz (exige confirmação visual explícita).
          </p>
          {voices.map(v => (
            <div key={String(v.id)} style={{ padding: '8px 0', borderTop: border, fontSize: '0.8rem', color: textMain, display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <span>“{String(v.transcript_text)}” — <code>{String(v.status)}</code> ({String(v.voice_provider_mode)})</span>
              <button onClick={() => void handleInterruptVoice(String(v.id))} style={{ padding: '3px 8px', borderRadius: '5px', border, background: 'transparent', color: textMain, fontSize: '0.72rem', cursor: 'pointer' }}>
                Interromper Resposta
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'marketplace' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <input value={marketSearch} onChange={e => setMarketSearch(e.target.value)} placeholder="Pesquisar no Marketplace..." style={{ ...inputStyle, minWidth: '180px' }} />
            <input value={marketTitle} onChange={e => setMarketTitle(e.target.value)} placeholder="Título do profissional" style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
            <button onClick={() => void handleListingCreate()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#0ea5e9', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Submeter Rascunho</button>
          </div>
          {listings.map(l => (
            <div key={String(l.id)} style={{ padding: '8px 0', borderTop: border, fontSize: '0.8rem', color: textMain, display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <span><strong>{String(l.title)}</strong> ({String(l.category)}) — <code>{String(l.status)}</code> · v{String(l.version)}</span>
              <button onClick={() => void handleTryListing(String(l.id))} style={{ padding: '3px 8px', borderRadius: '5px', border, background: 'transparent', color: textMain, fontSize: '0.72rem', cursor: 'pointer' }}>
                Experimentar (Sandbox)
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
