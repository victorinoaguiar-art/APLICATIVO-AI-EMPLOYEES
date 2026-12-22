import React, { useEffect, useState } from 'react';
import { apiClient } from '../../lib/apiClient';
import { emitToast } from './ToastContext';
import { Palette, Save } from 'lucide-react';

export const WhiteLabelPartnerPanel: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [brandName, setBrandName] = useState('AI Employee Platform');
  const [tagline, setTagline] = useState('Força de Trabalho Digital');
  const [customDomain, setCustomDomain] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0ea5e9');
  const [accentColor, setAccentColor] = useState('#6366f1');
  const [supportEmail, setSupportEmail] = useState('');
  const [partnerTier, setPartnerTier] = useState('PARTNER_PRO');
  const [hidePlatformWatermark, setHidePlatformWatermark] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!apiClient.getToken()) return;
    apiClient.getWhiteLabelConfig().then(res => {
      if (!res?.config) return;
      setBrandName(res.config.brandName || 'AI Employee Platform');
      setTagline(res.config.tagline || 'Força de Trabalho Digital');
      setCustomDomain(res.config.customDomain || '');
      setPrimaryColor(res.config.primaryColor || '#0ea5e9');
      setAccentColor(res.config.accentColor || '#6366f1');
      setSupportEmail(res.config.supportEmail || '');
      setPartnerTier(res.config.partnerTier || 'STANDARD');
      setHidePlatformWatermark(Boolean(res.config.hidePlatformWatermark));
    }).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.saveWhiteLabelConfig({
        brandName,
        tagline,
        customDomain,
        primaryColor,
        accentColor,
        supportEmail,
        partnerTier,
        hidePlatformWatermark
      });
      emitToast({ title: 'Marca White-Label guardada no PostgreSQL', description: 'Recarregue a página para aplicar em toda a barra lateral.', variant: 'success' });
    } catch (err) {
      emitToast({ title: 'Erro ao guardar marca White-Label', description: err instanceof Error ? err.message : '', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 10px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#fff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '0.82rem'
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ padding: '14px', borderRadius: '10px', background: `linear-gradient(135deg, ${primaryColor}22, ${accentColor}22)`, border: `1px solid ${primaryColor}55`, display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: `linear-gradient(135deg, ${primaryColor}, ${accentColor})`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 900 }}>
          {brandName.slice(0, 2).toUpperCase()}
        </div>
        <div>
          <div style={{ fontWeight: 900, fontSize: '0.96rem' }}>{brandName || 'Marca do Parceiro'}</div>
          <div style={{ fontSize: '0.74rem', color: isDark ? '#cbd5e1' : '#475569' }}>{tagline || 'Força de Trabalho Digital'} {customDomain ? `· ${customDomain}` : ''}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Nome da Marca (Parceiro B2B2B)</label>
          <input value={brandName} onChange={e => setBrandName(e.target.value)} style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Subtítulo / Slogan</label>
          <input value={tagline} onChange={e => setTagline(e.target.value)} style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Domínio Personalizado</label>
          <input value={customDomain} onChange={e => setCustomDomain(e.target.value)} placeholder="ia.suaconsultora.ao" style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Email de Suporte</label>
          <input type="email" value={supportEmail} onChange={e => setSupportEmail(e.target.value)} placeholder="suporte@suaconsultora.ao" style={inputStyle} />
        </div>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}><Palette size={13} /> Cor Primária</label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input type="color" value={primaryColor} onChange={e => setPrimaryColor(e.target.value)} style={{ width: '42px', height: '34px', borderRadius: '6px', border: 'none', cursor: 'pointer' }} />
            <input value={primaryColor} onChange={e => setPrimaryColor(e.target.value)} style={inputStyle} />
          </div>
        </div>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Cor Secundária</label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input type="color" value={accentColor} onChange={e => setAccentColor(e.target.value)} style={{ width: '42px', height: '34px', borderRadius: '6px', border: 'none', cursor: 'pointer' }} />
            <input value={accentColor} onChange={e => setAccentColor(e.target.value)} style={inputStyle} />
          </div>
        </div>
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Nível de Parceiro</label>
          <select value={partnerTier} onChange={e => setPartnerTier(e.target.value)} style={inputStyle}>
            <option value="STANDARD">Standard</option>
            <option value="PARTNER_PRO">Partner Pro (Contabilidade/Consultora)</option>
            <option value="ENTERPRISE_RESELLER">Enterprise Reseller</option>
          </select>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', fontWeight: 600, alignSelf: 'end', paddingBottom: '6px' }}>
          <input type="checkbox" checked={hidePlatformWatermark} onChange={e => setHidePlatformWatermark(e.target.checked)} />
          Ocultar marca da plataforma (Modo Parceiro)
        </label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 16px', borderRadius: '8px', border: 'none', background: primaryColor, color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}>
          <Save size={14} /> {saving ? 'A guardar...' : 'Guardar Configuração White-Label'}
        </button>
      </div>
    </form>
  );
};
