import React, { useEffect, useState } from 'react';
import { ScreenLayout, COLORS, useIsDark } from '../ui/DesignSystem';
import { useNavigation } from '../NavigationContext';
import { useToast, emitToast, requestConfirm, requestPrompt } from '../ui/ToastContext';
import { apiClient, ApiBillingInvoice, ApiReferencePayment, ApiBankTransferInstruction } from '../../lib/apiClient';
import { ModuleWorkspacePanel, ModuleRecord, exportRecordsCsv } from '../ui/ModuleWorkspacePanel';

export const PlansSubscriptionsScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Planos');
  const nav = useNavigation();
  const isDark = useIsDark();
  const [currentTier, setCurrentTier] = useState<string>('Business 25');
  const [subStatus, setSubStatus] = useState<string>('ACTIVA');

  return (
    <ScreenLayout
      moduleCode="COMMERCE-01"
      title="Planos, Subscrições e Receita"
      subtitle={`Plano actual: ${currentTier} (${subStatus}) — gestão de planos, direitos e facturação.`}
      breadcrumbs={['Comercial', 'Planos e Subscrições']}
      buttons={[
        {
          label: 'Novo Plano',
          primary: true,
          onClick: async () => {
            const planName = await requestPrompt('Nome do novo plano corporativo (Ex: Empresarial Plus):');
            if (planName) {
              setCurrentTier(planName);
              setSubStatus('ACTIVA');
              emitToast(`Plano "${planName}" seleccionado e adicionado ao catálogo comercial.`);
            }
          }
        },
        { label: 'Contratar', onClick: () => nav?.navigateToArea('WF-02') },
        {
          label: 'Subir Plano',
          onClick: () => {
            setCurrentTier('Enterprise 500');
            setSubStatus('ACTIVA');
            emitToast('Plano actualizado: Enterprise 500 activo.');
          }
        },
        {
          label: 'Reduzir Plano',
          onClick: () => {
            setCurrentTier('Starter 5');
            setSubStatus('EM REVISÃO');
            emitToast('Redução agendada para Starter 5.');
          }
        },
        {
          label: 'Cancelar',
          danger: true,
          onClick: async () => {
            if (await requestConfirm('Tem a certeza que deseja cancelar a subscrição activa?')) {
              setSubStatus('CANCELAMENTO AGENDADO');
              emitToast('Cancelamento programado para o final do ciclo de facturação corrente.');
            }
          }
        },
        {
          label: 'Emitir Cotação',
          onClick: () => {
            const csv = 'Item,Preco,Quantidade,Total\nFuncionário de IA Contabilista PGC,$400,1,$400\nFuncionário de IA Fiscal IVA,$450,1,$450\nPlataforma Principal Empresarial,$1200,1,$1200';
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'cotacao_comercial.csv';
            link.click();
            URL.revokeObjectURL(url);
          }
        }
      ]}
      kpis={[
        { label: 'MRR', value: '$14,200', change: '+18% MoM', statusColor: COLORS.sucesso },
        { label: 'ARR', value: '$170,400', change: 'Receita Anual Runrate', statusColor: COLORS.sucesso },
        { label: 'Subscrições activas', value: '48', change: 'Clientes pagantes', statusColor: COLORS.operacao },
        { label: 'Margem', value: '78%', change: 'Unit Economics Positivo', statusColor: COLORS.sucesso }
      ]}
      tabs={['Planos', 'Subscrições', 'Consumo', 'Receita', 'Custos', 'Contratos', 'Economia']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForPlans(activeTab, isDark, nav)}
      promptsBase={['MPR-026', 'MPR-027']}
      inventoryButtons={['01 Novo Plano', '02 Contratar', '03 Upgrade', '04 Downgrade', '05 Cancelar', '06 Emitir Cotação']}
      inventoryKpis={['01 MRR', '02 ARR', '03 Subscrições activas', '04 Margem']}
      inventoryTabs={['01 Planos', '02 Subscrições', '03 Usage', '04 Receita', '05 Custos', '06 Contratos']}
    />
  );
};

function getBoxesForPlans(activeTab: string, isDark: boolean, nav: ReturnType<typeof useNavigation>) {
  if (activeTab === 'Subscrições') {
    const subscriptions = [
      { client: 'Empresa Activa', plan: 'Enterprise 50', employees: '18 / 50', value: '$1,850 / mês', status: 'Activa', renewal: '01/10/2026' },
      { client: 'Cliente Sector Público', plan: 'Enterprise 50', employees: '42 / 50', value: '$2,200 / mês', status: 'Activa', renewal: '15/10/2026' },
      { client: 'Cliente Sector Energia', plan: 'Custom 500', employees: '24 / 100', value: '$4,500 / mês', status: 'Activa', renewal: '20/10/2026' },
      { client: 'BANCO COMERCIAL ANGOLANO', plan: 'Pro 20', employees: '6 / 20', value: '$800 / mês', status: 'Em Setup', renewal: '01/11/2026' }
    ];
    return [
      {
        code: 'BOX-PLN-SUB-01',
        title: 'Subscrições Corporativas Activas & Contratos Recorrentes',
        tag: `${subscriptions.length} Subscrições`,
        content: (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                  <th style={{ padding: '10px' }}>CLIENTE / EMPRESA</th>
                  <th style={{ padding: '10px' }}>PLANO</th>
                  <th style={{ padding: '10px' }}>FUNCIONÁRIOS</th>
                  <th style={{ padding: '10px' }}>VALOR MENSAL</th>
                  <th style={{ padding: '10px' }}>RENOVAÇÃO</th>
                  <th style={{ padding: '10px' }}>ESTADO</th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.map((s, i) => (
                  <tr key={i} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9', color: isDark ? '#e2e8f0' : '#1e293b' }}>
                    <td style={{ padding: '10px', fontWeight: 800 }}>{s.client}</td>
                    <td style={{ padding: '10px' }}><span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.15)', color: isDark ? '#60a5fa' : '#1d4ed8', fontWeight: 700 }}>{s.plan}</span></td>
                    <td style={{ padding: '10px' }}>{s.employees}</td>
                    <td style={{ padding: '10px', fontWeight: 700, color: '#4ade80' }}>{s.value}</td>
                    <td style={{ padding: '10px' }}>{s.renewal}</td>
                    <td style={{ padding: '10px' }}><span style={{ padding: '2px 6px', borderRadius: '4px', background: s.status === 'Activa' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(234, 179, 8, 0.15)', color: s.status === 'Activa' ? '#4ade80' : '#facc15', fontWeight: 700 }}>{s.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Economia' || activeTab === 'Custos') {
    return [
      {
        code: 'BOX-PLN-ECO-01',
        title: 'Economia Unitária e Comparador de Custo: Funcionário de IA vs Custo Humano',
        tag: 'Margem Bruta 78%',
        content: (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
            <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>CUSTO MÉDIO POR TAREFA EXECUTADA</div>
              <div style={{ fontWeight: 800, fontSize: '1.4rem', color: '#4ade80', margin: '4px 0' }}>$0.0012</div>
              <div style={{ fontSize: '0.76rem', color: isDark ? '#cbd5e1' : '#475569' }}>Inferência Gemini 2.5 Flash + Roteamento Inteligente</div>
            </div>
            <div style={{ padding: '16px', borderRadius: '12px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>POUPANÇA CLIENTE ESTIMADA</div>
              <div style={{ fontWeight: 800, fontSize: '1.4rem', color: isDark ? '#60a5fa' : '#1d4ed8', margin: '4px 0' }}>94.2%</div>
              <div style={{ fontSize: '0.76rem', color: isDark ? '#cbd5e1' : '#475569' }}>Comparado a salários + encargos fiscais tradicionais</div>
            </div>
          </div>
        )
      }
    ];
  }

  // Default: Planos
  const plans = [
    { name: 'STARTER 5', price: '$250', period: '/ mês', desc: 'Até 5 Funcionários de IA dedicados para pequenas empresas e escritórios.', feats: ['5 Funcionários de IA à escolha', 'Até 2.000 tarefas/mês', 'Conector WhatsApp e Email', 'Suporte em horário comercial'] },
    { name: 'PRO 20', price: '$800', period: '/ mês', desc: 'Para empresas em crescimento que precisam de equipas multidisciplinares.', feats: ['20 Funcionários de IA à escolha', 'Até 10.000 tarefas/mês', 'Conector ERP Primavera e Bancos', 'Motor de Auditoria SHA-256', 'SLA < 15 minutos'] },
    { name: 'ENTERPRISE 50', price: '$1,850', period: '/ mês', desc: 'Força de trabalho digital completa com governação corporativa.', feats: ['50 Funcionários de IA à escolha', 'Tarefas ilimitadas', 'Conectores locais e nuvem híbrida', 'Controlo humano e segregação de funções', 'Gestor de Contas Dedicado'] }
  ];
  return [
    {
      code: 'BOX-PLN-CRD-01',
      title: 'Planos de Subscrição Corporativa Disponíveis',
      tag: 'Tabela de Preços Activa',
      content: (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
          {plans.map((p, i) => (
            <div key={i} style={{ padding: '20px', borderRadius: '14px', background: isDark ? 'rgba(30, 41, 59, 0.5)' : '#ffffff', border: isDark ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid #bfdbfe', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '1.1rem', color: isDark ? '#60a5fa' : '#1d4ed8' }}>{p.name}</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', margin: '8px 0' }}>
                  <span style={{ fontSize: '1.6rem', fontWeight: 800 }}>{p.price}</span>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>{p.period}</span>
                </div>
                <p style={{ fontSize: '0.78rem', color: isDark ? '#cbd5e1' : '#475569', margin: '0 0 12px 0' }}>{p.desc}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.76rem' }}>
                  {p.feats.map((f, fi) => (
                    <div key={fi}>✓ {f}</div>
                  ))}
                </div>
              </div>
              <button onClick={() => nav?.navigateToArea('WF-02')} style={{ padding: '9px 16px', borderRadius: '8px', background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', border: 'none', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
                Subscrever Plano
              </button>
            </div>
          ))}
        </div>
      )
    }
  ];
}

export const BillingPaymentsScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Facturas');
  const isDark = useIsDark();
  const { notify } = useToast();
  const [invoices, setInvoices] = useState<ApiBillingInvoice[]>([]);
  const [lastRef, setLastRef] = useState<ApiReferencePayment | null>(null);
  const [lastBank, setLastBank] = useState<ApiBankTransferInstruction | null>(null);

  const loadInvoices = async () => {
    try {
      const resp = await apiClient.listInvoices();
      setInvoices(resp.invoices || []);
    } catch {
      // Unauthenticated or API offline — keep empty list without throwing
    }
  };

  useEffect(() => {
    void loadInvoices();
  }, []);

  const handleEmitInvoice = async () => {
    try {
      const created = await apiClient.createInvoice({
        planId: 'plan_business',
        amount: 150000,
        currency: 'AOA',
        jurisdiction: 'AO',
        regime: 'REGIME_GERAL'
      });
      setInvoices(prev => [created, ...prev]);
      notify({ title: `Factura ${created.invoiceId} emitida`, description: 'Persistida na base de dados.', variant: 'success' });
      setActiveTab('Facturas');
    } catch (err) {
      notify({ title: 'Falha ao emitir factura', description: err instanceof Error ? err.message : 'Erro na API', variant: 'error' });
    }
  };

  const handleGenerateReference = async () => {
    const targetId = invoices[0]?.invoiceId;
    if (!targetId) {
      notify({ title: 'Emita primeiro uma factura', description: 'Clique em "Emitir Factura" antes de gerar a referência Multicaixa.', variant: 'warning' });
      return;
    }
    try {
      const refData = await apiClient.createReferencePayment({ invoiceId: targetId });
      setLastRef(refData);
      notify({ title: 'Referência Multicaixa gerada', description: `Entidade ${refData.entity || refData.entityCode || '—'} · Ref ${refData.referenceNumber || refData.reference || '—'}`, variant: 'success' });
      setActiveTab('Pagamentos');
    } catch (err) {
      notify({ title: 'Falha ao gerar referência', description: err instanceof Error ? err.message : 'Erro na API', variant: 'error' });
    }
  };

  const handleGenerateBankTransfer = async () => {
    const targetId = invoices[0]?.invoiceId;
    if (!targetId) {
      notify({ title: 'Emita primeiro uma factura', description: 'Emita uma factura antes de obter o IBAN/SWIFT.', variant: 'warning' });
      return;
    }
    try {
      const instr = await apiClient.createBankTransfer({ invoiceId: targetId });
      setLastBank(instr);
      notify({ title: 'Instrução bancária pronta', description: `IBAN: ${instr.iban || 'N/A'}`, variant: 'success' });
      setActiveTab('Pagamentos');
    } catch (err) {
      notify({ title: 'Falha na transferência', description: err instanceof Error ? err.message : 'Erro na API', variant: 'error' });
    }
  };

  return (
    <ScreenLayout
      moduleCode="COMMERCE-02"
      title="Facturação e Pagamentos"
      subtitle="Facturação real ligada à API: Facturas, Referência Multicaixa, Transferência Bancária e Reconciliação."
      breadcrumbs={['Comercial', 'Facturação e Pagamentos']}
      buttons={[
        { label: 'Emitir Factura', primary: true, onClick: () => { void handleEmitInvoice(); } },
        { label: 'Gerar Referência Multicaixa', onClick: () => { void handleGenerateReference(); } },
        { label: 'Transferência Bancária (IBAN)', onClick: () => { void handleGenerateBankTransfer(); } },
        { label: 'Reconciliar', onClick: () => setActiveTab('Reconciliação') },
        {
          label: 'Actualizar',
          onClick: () => { void loadInvoices(); notify({ title: 'Facturas actualizadas', variant: 'info' }); }
        }
      ]}
      kpis={[
        { label: 'Facturas (API)', value: invoices.length, change: 'Persistidas na BD', statusColor: COLORS.operacao },
        { label: 'Referência activa', value: lastRef?.referenceNumber || lastRef?.reference || '—', change: lastRef?.entity || lastRef?.entityCode || 'Sem referência gerada', statusColor: COLORS.sucesso },
        { label: 'IBAN activo', value: lastBank?.iban ? 'Pronto' : '—', change: lastBank?.bankName || 'Gerar instrução', statusColor: COLORS.revisao },
        { label: 'Em atraso', value: 'Kz 0', change: 'Monitorizado', statusColor: COLORS.sucesso }
      ]}
      tabs={['Facturas', 'Pagamentos', 'Reconciliação', 'Sub-razão', 'Direitos', 'Fraude', 'Prontidão']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={getBoxesForBilling(activeTab, isDark, invoices, lastRef, lastBank)}
      promptsBase={['MPR-028', 'MPR-026']}
      inventoryButtons={['01 Emitir Factura', '02 Gerar Referência Multicaixa', '03 Transferência Bancária', '04 Reconciliar', '05 Actualizar']}
      inventoryKpis={['01 Facturas', '02 Referência', '03 IBAN', '04 Past due']}
      inventoryTabs={['01 Invoices', '02 Payments', '03 Reconciliation', '04 Subledger', '05 Entitlements', '06 Fraud']}
    />
  );
};

function getBoxesForBilling(
  activeTab: string,
  isDark: boolean,
  invoices: ApiBillingInvoice[],
  lastRef: ApiReferencePayment | null,
  lastBank: ApiBankTransferInstruction | null
) {
  if (activeTab === 'Pagamentos') {
    const cards = [
      lastRef ? {
        id: String(lastRef.invoiceId || 'REF'),
        client: 'Referência Multicaixa (EMIS)',
        method: `Entidade ${lastRef.entity || lastRef.entityCode || '—'} · Ref ${lastRef.referenceNumber || lastRef.reference || '—'}`,
        amount: `${lastRef.currency || 'AOA'} ${lastRef.amount ?? '—'}`,
        date: lastRef.expiresAt ? new Date(lastRef.expiresAt).toLocaleDateString('pt-AO') : 'Activa',
        status: String(lastRef.status || 'PENDING_PAYMENT')
      } : null,
      lastBank ? {
        id: String(lastBank.invoiceId || 'BANK'),
        client: `Transferência (${lastBank.bankName || 'Banco'})`,
        method: `IBAN: ${lastBank.iban || '—'}`,
        amount: `${lastBank.currency || 'AOA'} ${lastBank.amount ?? '—'}`,
        date: 'Instrução Activa',
        status: 'AWAITING_PROOF'
      } : null
    ].filter((x): x is NonNullable<typeof x> => x !== null);

    return [
      {
        code: 'BOX-BIL-PAY-01',
        title: 'Eventos de Pagamento & Instruções Activas (API)',
        tag: `${cards.length} Instruções Activas`,
        content: cards.length > 0 ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                  <th style={{ padding: '10px' }}>FACTURA</th>
                  <th style={{ padding: '10px' }}>CANAL</th>
                  <th style={{ padding: '10px' }}>DETALHE</th>
                  <th style={{ padding: '10px' }}>MONTANTE</th>
                  <th style={{ padding: '10px' }}>VALIDADE</th>
                  <th style={{ padding: '10px' }}>ESTADO</th>
                </tr>
              </thead>
              <tbody>
                {cards.map((p, idx) => (
                  <tr key={`${p.id}_${idx}`} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9', color: isDark ? '#e2e8f0' : '#1e293b' }}>
                    <td style={{ padding: '10px', fontFamily: 'monospace', color: isDark ? '#60a5fa' : '#1d4ed8', fontWeight: 700 }}>{p.id}</td>
                    <td style={{ padding: '10px', fontWeight: 800 }}>{p.client}</td>
                    <td style={{ padding: '10px', fontFamily: 'monospace', fontSize: '0.76rem' }}>{p.method}</td>
                    <td style={{ padding: '10px', fontWeight: 700, color: '#4ade80' }}>{p.amount}</td>
                    <td style={{ padding: '10px' }}>{p.date}</td>
                    <td style={{ padding: '10px' }}><span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80', fontWeight: 700 }}>{p.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '16px', fontSize: '0.82rem', color: isDark ? '#94a3b8' : '#64748b' }}>
            Nenhuma instrução de pagamento gerada ainda. Clique em <b>Emitir Factura</b> e depois em <b>Gerar Referência Multicaixa</b> ou <b>Transferência Bancária (IBAN)</b>.
          </div>
        )
      }
    ];
  }

  if (activeTab === 'Reconciliação') {
    return [
      {
        code: 'BOX-BIL-REC-01',
        title: 'Fila de Reconciliação Bancária (API)',
        tag: `${invoices.filter(i => i.status === 'AWAITING_RECONCILIATION').length} Pendentes`,
        content: (
          <div style={{ padding: '14px', borderRadius: '10px', background: isDark ? 'rgba(34, 197, 94, 0.08)' : '#f0fdf4', border: '1px solid rgba(34, 197, 94, 0.25)', fontSize: '0.82rem' }}>
            {invoices.filter(i => i.status === 'AWAITING_RECONCILIATION').length > 0
              ? `Existem ${invoices.filter(i => i.status === 'AWAITING_RECONCILIATION').length} facturas aguardando reconciliação pela Tesouraria.`
              : 'Sem comprovativos pendentes de reconciliação na API.'}
          </div>
        )
      }
    ];
  }

  return [
    {
      code: 'BOX-BIL-INV-01',
      title: 'Livro de Facturas (Persistidas na Base de Dados)',
      tag: `${invoices.length} Facturas`,
      content: invoices.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                <th style={{ padding: '10px' }}>N.º FACTURA</th>
                <th style={{ padding: '10px' }}>ORGANIZAÇÃO</th>
                <th style={{ padding: '10px' }}>PLANO</th>
                <th style={{ padding: '10px' }}>TOTAL</th>
                <th style={{ padding: '10px' }}>ESTADO</th>
                <th style={{ padding: '10px' }}>ACÇÃO</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map(f => (
                <tr key={f.invoiceId} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9', color: isDark ? '#e2e8f0' : '#1e293b' }}>
                  <td style={{ padding: '10px', fontFamily: 'monospace', color: isDark ? '#60a5fa' : '#1d4ed8', fontWeight: 700 }}>{f.invoiceId}</td>
                  <td style={{ padding: '10px', fontWeight: 700 }}>{f.tenantId || '—'}</td>
                  <td style={{ padding: '10px' }}>{f.planId || 'plan_business'}</td>
                  <td style={{ padding: '10px', fontWeight: 700 }}>{f.currency || 'AOA'} {f.totalAmount ?? f.amount ?? 0}</td>
                  <td style={{ padding: '10px' }}><span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80', fontWeight: 700 }}>{f.status || 'ISSUED'}</span></td>
                  <td style={{ padding: '10px' }}>
                    <button onClick={() => emitToast(`Factura ${f.invoiceId} consultada com sucesso.`)} style={{ padding: '4px 8px', borderRadius: '4px', background: isDark ? 'rgba(59, 130, 246, 0.2)' : '#dbeafe', color: isDark ? '#60a5fa' : '#1d4ed8', border: 'none', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}>
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ padding: '16px', fontSize: '0.82rem', color: isDark ? '#94a3b8' : '#64748b' }}>
          Nenhuma factura registada para esta sessão. Inicie sessão e clique em <b>Emitir Factura</b> para criar uma factura real na base de dados.
        </div>
      )
    }
  ];
}

export const DiscoveryExpansionScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState('Descoberta');
  const nav = useNavigation();
  const isDark = useIsDark();
  const nowT = () => new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
  const [records, setRecords] = useState<ModuleRecord[]>([
    { id: 'EXP-01', title: 'Automatizar Reconciliação Bancária', tab: 'Descoberta', status: 'VALIDADO', owner: 'Contabilidade', detail: 'Redução estimada de 14h/semana com cargo R4 supervisionado.', updatedAt: nowT() },
    { id: 'EXP-02', title: 'Recomendar Analista de Cobranças', tab: 'Recomendações', status: 'PENDENTE', owner: 'Finanças', detail: 'Acompanhamento de facturas vencidas e lembretes cordiais.', updatedAt: nowT() },
    { id: 'EXP-03', title: 'Caso de Negócio — Equipa Comercial Digital', tab: 'Casos de Negócio', status: 'APROVADO', owner: 'Direcção', detail: 'Retorno projectado de 4.2x em 6 meses com 3 cargos R2/R3.', updatedAt: nowT() }
  ]);

  const mutateStatus = (id: string, status: string) => {
    setRecords(prev => prev.map(r => (r.id === id ? { ...r, status, updatedAt: nowT() } : r)));
    emitToast({ title: `${id} → ${status}`, variant: 'success' });
  };

  return (
    <ScreenLayout
      moduleCode="EXP-01"
      title="Descoberta e Expansão da Equipa"
      subtitle="Detectar processos repetitivos, recomendar Funcionários de IA, simular retorno e expandir a equipa."
      breadcrumbs={['Comercial', 'Expansão']}
      buttons={[
        {
          label: 'Nova Análise',
          primary: true,
          onClick: async () => {
            const topic = await requestPrompt('Área ou processo a analisar (Ex: Compras, Cobranças, RH):');
            if (!topic) return;
            setRecords(prev => [{ id: `EXP-${String(prev.length + 1).padStart(2, '0')}`, title: `Oportunidade: ${topic}`, tab: 'Descoberta', status: 'PENDENTE', owner: 'Descoberta', detail: `Processo "${topic}" identificado para avaliação de automação com supervisão humana.`, updatedAt: nowT() }, ...prev]);
            setActiveTab('Descoberta');
            emitToast({ title: `Análise "${topic}" adicionada`, variant: 'success' });
          }
        },
        {
          label: 'Recomendar Funcionário',
          onClick: () => {
            setRecords(prev => [{ id: `REC-${Date.now().toString().slice(-3)}`, title: 'Recomendação: Assistente Financeiro e ERP', tab: 'Recomendações', status: 'VALIDADO', owner: 'Catálogo 500', detail: 'Sugestão baseada em risco controlado e integração Multi-ERP.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Recomendações');
            emitToast({ title: 'Recomendação adicionada', variant: 'info' });
          }
        },
        {
          label: 'Criar Caso de Negócio',
          onClick: () => {
            setRecords(prev => [{ id: `BC-${Date.now().toString().slice(-3)}`, title: 'Caso de Negócio de Expansão', tab: 'Casos de Negócio', status: 'PENDENTE', owner: 'Finanças', detail: 'Estimativa de poupança operacional e retorno em 90 dias.', updatedAt: nowT() }, ...prev]);
            setActiveTab('Casos de Negócio');
            emitToast({ title: 'Caso de negócio criado', variant: 'success' });
          }
        },
        { label: 'Iniciar Piloto', onClick: () => nav?.navigateToArea('QUAL-06') },
        { label: 'Contratar', onClick: () => nav?.navigateToArea('WF-02') }
      ]}
      kpis={[
        { label: 'Oportunidades', value: records.length, change: 'Mapeadas', statusColor: COLORS.operacao },
        { label: 'Casos de negócio', value: records.filter(r => r.tab === 'Casos de Negócio').length, change: 'Retorno acompanhado', statusColor: COLORS.sucesso },
        { label: 'Aprovados', value: records.filter(r => r.status === 'APROVADO' || r.status === 'VALIDADO').length, change: 'Prontos para piloto', statusColor: COLORS.conhecimento },
        { label: 'Pendentes', value: records.filter(r => r.status === 'PENDENTE').length, change: 'Em avaliação', statusColor: COLORS.revisao }
      ]}
      tabs={['Descoberta', 'Recomendações', 'Casos de Negócio', 'Pilotos', 'Expansão', 'Retorno (ROI)']}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      boxes={[
        {
          code: 'BOX-EXP-01-01',
          title: `Expansão & Oportunidades — ${activeTab}`,
          content: (
            <ModuleWorkspacePanel
              activeTab={activeTab}
              records={records}
              isDark={isDark}
              onSelectStatus={mutateStatus}
              actionLabels={{ primary: 'Aprovar', primaryStatus: 'APROVADO', secondary: 'Arquivar', secondaryStatus: 'ARQUIVADO' }}
              onExportCsv={() => exportRecordsCsv('oportunidades_expansao.csv', records)}
            />
          )
        }
      ]}
      promptsBase={['MPR-031']}
      inventoryButtons={['01 Nova Análise', '02 Recomendar Employee', '03 Criar Business Case', '04 Iniciar Piloto', '05 Contratar']}
      inventoryKpis={['01 Oportunidades', '02 Business cases', '03 Aprovados', '04 Pendentes']}
      inventoryTabs={['01 Discovery', '02 Recommendations', '03 Business Cases', '04 Pilots', '05 Expansion', '06 ROI']}
    />
  );
};
