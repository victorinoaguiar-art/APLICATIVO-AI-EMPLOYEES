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
  const [listings, setListings] = useState<Array<Record<string, unknown>>>([]);
  const [roleKey, setRoleKey] = useState<string>('bank_reconciliation');
  const [context, setContext] = useState<string>('Distribuidora em Luanda com 3 contas bancárias AOA');
  const [customName, setCustomName] = useState<string>('Especialista Cobranças Luanda');
  const [voiceText, setVoiceText] = useState<string>('Preparar resumo semanal de cobranças pendentes');
  const [marketTitle, setMarketTitle] = useState<string>('Analista IVA Angola');
  const [msg, setMsg] = useState<string>('');

  const loadAll = useCallback(async () => {
    try {
      const [iv, ce, vs, mk] = await Promise.all([
        apiClient.listHiringInterviews(),
        apiClient.listCustomEmployees(),
        apiClient.listVoiceSessions(),
        apiClient.listMarketplaceListings()
      ]);
      setInterviews(iv.interviews || []);
      setCustoms(ce.employees || []);
      setVoices(vs.sessions || []);
      setListings(mk.listings || []);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao carregar estúdio de produto.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cardBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const border = isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid #cbd5e1';
  const textMain = isDark ? '#f8fafc' : '#0f172a';
  const textSub = isDark ? '#94a3b8' : '#475569';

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
      const res = await apiClient.createVoiceSession({ transcriptText: voiceText, voiceLocale: 'pt-PT' });
      setMsg(res.requiresVisualConfirmation ? 'Operação sensível detectada: exige confirmação visual obrigatória.' : 'Transcrição de voz registada (TEST_ADAPTER).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Confirmação visual necessária (HTTP 428) ou erro.');
      await loadAll();
    }
  };

  const handleListingCreate = async () => {
    try {
      await apiClient.createMarketplaceListing({
        title: marketTitle,
        category: 'Fiscalidade',
        summary: 'Especialista em revisão de mapas de IVA 14% em Angola.',
        monthlyPriceCentimos: 9500000
      });
      setMsg('Listagem submetida em estado RASCUNHO no Marketplace.');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Erro ao criar listagem.');
    }
  };

  return (
    <section data-testid="product-studio-panel" style={{ width: '100%', minWidth: 0 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: '1.25rem', color: textMain }}>Estúdio de Produto, Voz & Marketplace (M55–M59)</h2>
      <p style={{ margin: '0 0 14px', fontSize: '0.82rem', color: textSub }}>
        Contratação por entrevista, construtor visual de funcionários personalizados, consola de voz com confirmação visual e Marketplace.
      </p>

      {msg && <div style={{ padding: '10px 14px', borderRadius: '8px', background: isDark ? 'rgba(30,64,175,0.28)' : '#dbeafe', color: textMain, marginBottom: '12px', fontSize: '0.82rem', border }}>{msg}</div>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
        {([
          ['interview', `Entrevistas (${interviews.length})`],
          ['custom', `Personalizados (${customs.length})`],
          ['voice', `Voz (${voices.length})`],
          ['marketplace', `Marketplace (${listings.length})`]
        ] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} style={{ padding: '8px 14px', borderRadius: '8px', border, background: tab === k ? '#2563eb' : cardBg, color: tab === k ? '#fff' : textMain, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'interview' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <input value={roleKey} onChange={e => setRoleKey(e.target.value)} placeholder="roleKey" style={{ padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }} />
            <input value={context} onChange={e => setContext(e.target.value)} placeholder="Contexto empresarial" style={{ flex: 1, minWidth: '180px', padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }} />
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
            <input value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Nome do funcionário" style={{ flex: 1, minWidth: '180px', padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }} />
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
            <input value={voiceText} onChange={e => setVoiceText(e.target.value)} placeholder="Instrução por voz (transcrição teste)" style={{ flex: 1, minWidth: '180px', padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }} />
            <button onClick={() => void handleVoiceSend()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Enviar Transcrição</button>
          </div>
          {voices.map(v => (
            <div key={String(v.id)} style={{ padding: '8px 0', borderTop: border, fontSize: '0.8rem', color: textMain }}>
              “{String(v.transcript_text)}” — {String(v.status)} ({String(v.voice_provider_mode)})
            </div>
          ))}
        </div>
      )}

      {tab === 'marketplace' && (
        <div style={{ background: cardBg, border, borderRadius: '10px', padding: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <input value={marketTitle} onChange={e => setMarketTitle(e.target.value)} placeholder="Título do profissional" style={{ flex: 1, minWidth: '180px', padding: '7px 10px', borderRadius: '6px', border, background: isDark ? '#0f172a' : '#f8fafc', color: textMain }} />
            <button onClick={() => void handleListingCreate()} style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', background: '#0ea5e9', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Submeter Rascunho</button>
          </div>
          {listings.map(l => (
            <div key={String(l.id)} style={{ padding: '8px 0', borderTop: border, fontSize: '0.8rem', color: textMain }}>
              <strong>{String(l.title)}</strong> ({String(l.category)}) — <code>{String(l.status)}</code> · v{String(l.version)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
