import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../lib/apiClient';
import { translateRoleName } from '../../lib/roleTranslations';
import { emitToast } from './ToastContext';
import { BookOpen, CheckCircle2, Rocket, Sparkles } from 'lucide-react';

interface SectorPackView {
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
  totalRoles: number;
  hiredCount: number;
  fullyActivated: boolean;
  roles: Array<{ roleKey: string; displayName: string; department: string; hired: boolean }>;
}

export const SectorPacksPanel: React.FC<{
  isDark: boolean;
  onPackActivated?: () => void;
  onDemoSeeded?: (primaryTaskId: string) => void;
}> = ({ isDark, onPackActivated, onDemoSeeded }) => {
  const [packs, setPacks] = useState<SectorPackView[]>([]);
  const [aoPack, setAoPack] = useState<{ totalDocs: number; seededDocs: number; fullySeeded: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [hasToken, setHasToken] = useState(false);

  const load = useCallback(async () => {
    const token = apiClient.getToken();
    setHasToken(Boolean(token));
    if (!token) return;
    try {
      const res = await apiClient.listSectorPacks();
      setPacks(res.packs || []);
      setAoPack(res.angolaKnowledgePack || null);
    } catch {
      // Keep quiet if offline
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleActivate = async (pack: SectorPackView) => {
    setBusyId(pack.id);
    try {
      const res = await apiClient.activateSectorPack(pack.id, { seedKnowledge: true });
      emitToast({
        title: `Equipa "${pack.shortName}" activada`,
        description: `${res.hiredCount} novo(s) funcionário(s) contratado(s) · ${res.alreadyHiredCount} já activos.`,
        variant: 'success'
      });
      await load();
      onPackActivated?.();
    } catch (err) {
      emitToast({ title: 'Erro ao activar equipa', description: err instanceof Error ? err.message : 'Inicie sessão primeiro.', variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedAngola = async () => {
    setBusyId('angola');
    try {
      const res = await apiClient.seedAngolaKnowledgePack();
      emitToast({
        title: 'Biblioteca Angola & CPLP actualizada',
        description: `${res.createdCount} norma(s) adicionada(s) · ${res.skippedCount} já vigente(s).`,
        variant: 'success'
      });
      await load();
    } catch (err) {
      emitToast({ title: 'Erro ao carregar Pack Angola', description: err instanceof Error ? err.message : '', variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDemo = async () => {
    setBusyId('demo');
    try {
      const res = await apiClient.seedDemoShowcase();
      emitToast({
        title: 'Empresa Modelo pronta em 60s',
        description: `${res.companyName} · ${res.demoTasksCreated} entregas executivas geradas para testar PDF/Word/Excel.`,
        variant: 'success'
      });
      await load();
      onPackActivated?.();
      onDemoSeeded?.(res.primaryDemoTaskId);
    } catch (err) {
      emitToast({ title: 'Erro no Modo Demo', description: err instanceof Error ? err.message : 'Inicie sessão primeiro.', variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: '0.8rem', color: isDark ? '#cbd5e1' : '#475569' }}>
          Em vez de escolher entre 500 cargos manualmente, active uma <b>equipa pronta em 1 clique</b> para o seu sector (inclui Pack Legal Angola & CPLP).
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={busyId === 'angola'}
            onClick={() => void handleSeedAngola()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', border: '1px solid rgba(16,185,129,0.45)', background: 'rgba(16,185,129,0.12)', color: '#34d399', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
          >
            <BookOpen size={14} /> {aoPack?.fullySeeded ? `Pack Angola (${aoPack.seededDocs}/${aoPack.totalDocs})` : 'Carregar Pack Angola & CPLP'}
          </button>
          <button
            type="button"
            disabled={busyId === 'demo'}
            onClick={() => void handleDemo()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #0ea5e9, #6366f1)', color: '#fff', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
          >
            <Sparkles size={14} /> {busyId === 'demo' ? 'A preparar...' : 'Testar Empresa Modelo (60s)'}
          </button>
        </div>
      </div>

      {!hasToken ? (
        <div style={{ padding: '14px', borderRadius: '10px', border: isDark ? '1px dashed rgba(148,163,184,0.3)' : '1px dashed #cbd5e1', fontSize: '0.8rem', color: isDark ? '#94a3b8' : '#64748b' }}>
          Inicie sessão na plataforma para activar equipas sectoriais em 1 clique e experimentar a Empresa Modelo com entregas PDF/Word/Excel.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(265px, 1fr))', gap: '12px' }}>
          {packs.map(pack => (
            <div
              key={pack.id}
              style={{
                padding: '14px',
                borderRadius: '12px',
                background: isDark ? 'rgba(15,23,42,0.72)' : '#ffffff',
                border: pack.fullyActivated ? `1px solid ${pack.accentColor}` : (isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #cbd5e1'),
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.66rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px', background: `${pack.accentColor}22`, color: pack.accentColor }}>
                  {pack.badge}
                </span>
                <span style={{ fontSize: '0.68rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 700 }}>
                  ~{pack.estimatedMonthlyHoursSaved}h/mês
                </span>
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 800 }}>{pack.shortName}</div>
              <div style={{ fontSize: '0.73rem', color: isDark ? '#94a3b8' : '#475569', lineHeight: 1.45 }}>{pack.description}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {pack.roles.slice(0, 4).map(r => (
                  <span key={r.roleKey} style={{ fontSize: '0.66rem', padding: '2px 6px', borderRadius: '5px', background: r.hired ? 'rgba(34,197,94,0.15)' : (isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9'), color: r.hired ? '#4ade80' : (isDark ? '#cbd5e1' : '#334155') }}>
                    {r.hired ? '✓ ' : ''}{translateRoleName(r.displayName)}
                  </span>
                ))}
                {pack.roles.length > 4 && (
                  <span style={{ fontSize: '0.66rem', padding: '2px 6px', color: isDark ? '#94a3b8' : '#64748b' }}>+{pack.roles.length - 4}</span>
                )}
              </div>
              <button
                type="button"
                disabled={busyId === pack.id}
                onClick={() => void handleActivate(pack)}
                style={{
                  marginTop: 'auto',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: pack.fullyActivated ? '1px solid rgba(34,197,94,0.4)' : 'none',
                  background: pack.fullyActivated ? 'rgba(34,197,94,0.14)' : pack.accentColor,
                  color: pack.fullyActivated ? '#4ade80' : '#fff',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {pack.fullyActivated ? (
                  <><CheckCircle2 size={14} /> Activa ({pack.hiredCount}/{pack.totalRoles})</>
                ) : (
                  <><Rocket size={14} /> {busyId === pack.id ? 'A activar...' : `Activar Equipa (${pack.hiredCount}/${pack.totalRoles})`}</>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
