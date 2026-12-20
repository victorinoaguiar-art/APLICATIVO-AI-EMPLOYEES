'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, CheckCircle2, Palette, Building2 } from 'lucide-react';
import { apiClient, ApiCompanyBranding } from '../../lib/apiClient';
import { emitToast } from './ToastContext';

interface BrandingLetterheadPanelProps {
  isDark?: boolean;
}

const PRESET_COLORS = ['#1e3a8a', '#0f766e', '#312e81', '#0f172a', '#991b1b', '#065f46'];

function fileToBase64(file: Blob): Promise<string> {
  return file.arrayBuffer().then(buf => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  });
}

export const BrandingLetterheadPanel: React.FC<BrandingLetterheadPanelProps> = ({ isDark = true }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ApiCompanyBranding>({
    companyName: 'Empresa Activa',
    nif: '',
    address: '',
    city: 'Luanda',
    country: 'Angola',
    phone: '',
    email: '',
    website: '',
    primaryColor: '#1e3a8a',
    footerText: 'Documento emitido digitalmente pela Plataforma de Funcionários de IA',
    logoBase64: null,
    logoMimeType: null
  });

  useEffect(() => {
    if (!apiClient.getToken()) {
      setLoading(false);
      return;
    }
    apiClient.getCompanyBranding()
      .then(data => setForm(prev => ({ ...prev, ...data })))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      emitToast({ title: 'Logótipo demasiado grande', description: 'O limite máximo é 2 MB (PNG ou JPEG).', variant: 'warning' });
      return;
    }
    if (!/image\/(png|jpeg|jpg)/i.test(file.type) && !/\.(png|jpg|jpeg)$/i.test(file.name)) {
      emitToast({ title: 'Formato não suportado', description: 'Carregue uma imagem PNG ou JPEG.', variant: 'warning' });
      return;
    }
    try {
      const b64 = await fileToBase64(file);
      const mime = /\.jpe?g$/i.test(file.name) ? 'image/jpeg' : 'image/png';
      setForm(prev => ({ ...prev, logoBase64: b64, logoMimeType: mime }));
      emitToast({ title: `Logótipo "${file.name}" carregado`, description: 'Clique em "Guardar Papel Timbrado" para persistir no PostgreSQL.', variant: 'info' });
    } catch {
      emitToast({ title: 'Erro ao ler o ficheiro de logótipo', variant: 'error' });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiClient.getToken()) {
      emitToast({ title: 'Sessão necessária', description: 'Inicie sessão para gravar o papel timbrado no PostgreSQL.', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const saved = await apiClient.updateCompanyBranding({
        companyName: form.companyName,
        nif: form.nif || '',
        address: form.address || '',
        city: form.city || '',
        country: form.country || '',
        phone: form.phone || '',
        email: form.email || '',
        website: form.website || '',
        primaryColor: form.primaryColor || '#1e3a8a',
        footerText: form.footerText || '',
        logoBase64: form.logoBase64 ?? null
      });
      setForm(prev => ({ ...prev, ...saved }));
      emitToast({ title: 'Papel timbrado gravado no PostgreSQL', description: 'Todos os novos PDF, Word e Excel sairão com esta identidade.', variant: 'success' });
    } catch (err) {
      emitToast({ title: 'Erro ao guardar papel timbrado', description: err instanceof Error ? err.message : 'Falha na API', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 11px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.22)' : '1px solid #cbd5e1',
    background: isDark ? 'rgba(15,23,42,0.85)' : '#ffffff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '0.82rem',
    outline: 'none',
    boxSizing: 'border-box'
  };

  const labelStyle: React.CSSProperties = {
    fontSize: '0.73rem',
    fontWeight: 700,
    color: isDark ? '#cbd5e1' : '#334155',
    marginBottom: '4px',
    display: 'block'
  };

  const contactPreview = [
    form.nif ? `NIF: ${form.nif}` : '',
    [form.address, form.city, form.country].filter(Boolean).join(', '),
    form.phone ? `Tel: ${form.phone}` : '',
    form.email || '',
    form.website || ''
  ].filter(Boolean).join('  |  ');

  if (loading) {
    return (
      <div style={{ padding: '20px', fontSize: '0.84rem', color: isDark ? '#94a3b8' : '#64748b' }}>
        A carregar papel timbrado do PostgreSQL...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Pré-visualização ao vivo da folha A4 */}
      <div style={{
        background: '#ffffff',
        color: '#0f172a',
        borderRadius: '12px',
        overflow: 'hidden',
        border: isDark ? '1px solid rgba(148,163,184,0.28)' : '1px solid #cbd5e1',
        boxShadow: '0 10px 28px rgba(0,0,0,0.18)'
      }}>
        <div style={{ height: '7px', background: form.primaryColor || '#1e3a8a' }} />
        <div style={{ padding: '16px 22px', display: 'flex', alignItems: 'center', gap: '14px', borderBottom: `2px solid ${form.primaryColor || '#1e3a8a'}` }}>
          {form.logoBase64 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`data:${form.logoMimeType || 'image/png'};base64,${form.logoBase64}`}
              alt="Logótipo da empresa"
              style={{ maxHeight: '46px', maxWidth: '110px', objectFit: 'contain' }}
            />
          ) : (
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '8px',
              background: form.primaryColor || '#1e3a8a',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 900,
              fontSize: '0.95rem',
              flexShrink: 0
            }}>
              {(form.companyName || 'EA').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '1.08rem', fontWeight: 800, color: form.primaryColor || '#1e3a8a' }}>
              {form.companyName || 'Empresa Activa'}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '2px' }}>
              {contactPreview || 'Preencha NIF, morada e contactos abaixo para aparecerem no papel timbrado.'}
            </div>
          </div>
        </div>
        <div style={{ padding: '10px 22px', background: '#f8fafc', fontSize: '0.72rem', color: '#64748b', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <span>{form.footerText || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA'}</span>
          <span style={{ fontWeight: 700, color: '#334155' }}>SHA-256 · Página 1 de N</span>
        </div>
      </div>

      <form onSubmit={e => { void handleSave(e); }} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
          <div>
            <label style={labelStyle}><Building2 size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />Nome da Empresa *</label>
            <input
              type="text"
              required
              value={form.companyName}
              onChange={e => setForm(prev => ({ ...prev, companyName: e.target.value }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>NIF</label>
            <input
              type="text"
              value={form.nif || ''}
              onChange={e => setForm(prev => ({ ...prev, nif: e.target.value }))}
              placeholder="Ex.: 5417009812"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Telefone</label>
            <input
              type="text"
              value={form.phone || ''}
              onChange={e => setForm(prev => ({ ...prev, phone: e.target.value }))}
              placeholder="+244 222 000 000"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Email Corporativo</label>
            <input
              type="email"
              value={form.email || ''}
              onChange={e => setForm(prev => ({ ...prev, email: e.target.value }))}
              placeholder="geral@empresa.ao"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Morada / Endereço</label>
            <input
              type="text"
              value={form.address || ''}
              onChange={e => setForm(prev => ({ ...prev, address: e.target.value }))}
              placeholder="Rua Amílcar Cabral, n.º 12"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Cidade / País</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <input
                type="text"
                value={form.city || ''}
                onChange={e => setForm(prev => ({ ...prev, city: e.target.value }))}
                placeholder="Luanda"
                style={inputStyle}
              />
              <input
                type="text"
                value={form.country || ''}
                onChange={e => setForm(prev => ({ ...prev, country: e.target.value }))}
                placeholder="Angola"
                style={inputStyle}
              />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Website</label>
            <input
              type="text"
              value={form.website || ''}
              onChange={e => setForm(prev => ({ ...prev, website: e.target.value }))}
              placeholder="www.empresa.ao"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}><Palette size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />Cor Principal da Marca</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="color"
                value={form.primaryColor || '#1e3a8a'}
                onChange={e => setForm(prev => ({ ...prev, primaryColor: e.target.value }))}
                style={{ width: '40px', height: '34px', padding: '2px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
              {PRESET_COLORS.map(hex => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, primaryColor: hex }))}
                  title={hex}
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    border: form.primaryColor?.toLowerCase() === hex ? '2px solid #ffffff' : '1px solid rgba(148,163,184,0.4)',
                    background: hex,
                    cursor: 'pointer'
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <label style={labelStyle}>Texto do Rodapé Institucional</label>
          <input
            type="text"
            value={form.footerText || ''}
            onChange={e => setForm(prev => ({ ...prev, footerText: e.target.value }))}
            style={inputStyle}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', paddingTop: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <input
              ref={fileRef}
              type="file"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              onChange={e => { void handleLogoUpload(e); }}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: isDark ? '1px solid rgba(56,189,248,0.4)' : '1px solid #0284c7',
                background: isDark ? 'rgba(56,189,248,0.12)' : '#e0f2fe',
                color: isDark ? '#7dd3fc' : '#0369a1',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Upload size={14} /> Carregar Logótipo (PNG / JPG)
            </button>
            {form.logoBase64 && (
              <button
                type="button"
                onClick={() => setForm(prev => ({ ...prev, logoBase64: null, logoMimeType: null }))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(239,68,68,0.35)',
                  background: 'rgba(239,68,68,0.08)',
                  color: '#f87171',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <Trash2 size={13} /> Remover Logótipo
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 20px',
              borderRadius: '8px',
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: saving ? 'wait' : 'pointer',
              opacity: saving ? 0.75 : 1,
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
            }}
          >
            <CheckCircle2 size={15} /> {saving ? 'A guardar...' : 'Guardar Papel Timbrado'}
          </button>
        </div>
      </form>
    </div>
  );
};
