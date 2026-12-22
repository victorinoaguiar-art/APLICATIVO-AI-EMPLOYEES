import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../lib/apiClient';
import { emitToast } from './ToastContext';
import { UserPlus, Copy, Shield } from 'lucide-react';

interface TeamMember {
  user_id: string;
  email: string;
  fullName: string;
  roles: string[];
  status: string;
  lastLoginAt?: string | null;
}

interface TeamInvite {
  id: string;
  email: string;
  role: string;
  inviteCode: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export const TeamAccessPanel: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'APPROVER' | 'OPERATOR' | 'AUDITOR'>('OPERATOR');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!apiClient.getToken()) return;
    setLoading(true);
    try {
      const res = await apiClient.listTeamMembers();
      setMembers(res.members || []);
      setInvites(res.invites || []);
    } catch (err) {
      emitToast({ title: 'Falha ao carregar equipa', description: err instanceof Error ? err.message : '', variant: 'warning' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      const inv = await apiClient.createTeamInvite({ email: email.trim(), role });
      emitToast({ title: 'Convite criado com sucesso', description: `Código: ${inv.inviteCode}`, variant: 'success' });
      setEmail('');
      await load();
    } catch (err) {
      emitToast({ title: 'Erro ao criar convite', description: err instanceof Error ? err.message : 'Apenas ADMIN pode convidar membros.', variant: 'error' });
    }
  };

  const handleRoleChange = async (userId: string, nextRole: string) => {
    try {
      await apiClient.updateTeamMemberRole(userId, { role: nextRole });
      emitToast({ title: `Papel actualizado para ${nextRole}`, variant: 'success' });
      await load();
    } catch (err) {
      emitToast({ title: 'Erro ao actualizar papel', description: err instanceof Error ? err.message : '', variant: 'error' });
    }
  };

  const inputStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: '8px',
    border: isDark ? '1px solid rgba(148,163,184,0.25)' : '1px solid #cbd5e1',
    background: isDark ? '#0f172a' : '#fff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '0.8rem'
  };

  if (!apiClient.getToken()) {
    return (
      <div style={{ padding: '16px', fontSize: '0.84rem', color: isDark ? '#94a3b8' : '#64748b' }}>
        Inicie sessão como Administrador para gerir utilizadores e enviar convites RBAC.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <form onSubmit={handleInvite} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', padding: '12px', borderRadius: '10px', background: isDark ? 'rgba(15,23,42,0.65)' : '#f8fafc', border: isDark ? '1px solid rgba(148,163,184,0.18)' : '1px solid #cbd5e1' }}>
        <UserPlus size={16} color="#38bdf8" />
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="email@empresa.ao" style={{ ...inputStyle, flex: '1 1 200px' }} />
        <select value={role} onChange={e => setRole(e.target.value as 'ADMIN' | 'APPROVER' | 'OPERATOR' | 'AUDITOR')} style={inputStyle}>
          <option value="ADMIN">ADMIN (Controlo Total)</option>
          <option value="APPROVER">APPROVER (Aprovações HITL)</option>
          <option value="OPERATOR">OPERATOR (Executar Tarefas)</option>
          <option value="AUDITOR">AUDITOR (Só Leitura)</option>
        </select>
        <button type="submit" style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
          Gerar Convite
        </button>
      </form>

      <div>
        <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Shield size={14} color="#4ade80" /> Membros da Organização ({members.length})
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #cbd5e1', color: isDark ? '#94a3b8' : '#64748b' }}>
                <th style={{ padding: '8px' }}>NOME</th>
                <th style={{ padding: '8px' }}>EMAIL</th>
                <th style={{ padding: '8px' }}>PAPEL RBAC</th>
                <th style={{ padding: '8px' }}>ESTADO</th>
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr><td colSpan={4} style={{ padding: '12px', color: isDark ? '#94a3b8' : '#64748b' }}>{loading ? 'A carregar...' : 'Sem utilizadores registados por email/senha neste tenant.'}</td></tr>
              ) : members.map(m => (
                <tr key={m.user_id} style={{ borderBottom: isDark ? '1px solid rgba(255,255,255,0.05)' : '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px', fontWeight: 600 }}>{m.fullName || '—'}</td>
                  <td style={{ padding: '8px', fontFamily: 'monospace', fontSize: '0.76rem' }}>{m.email}</td>
                  <td style={{ padding: '8px' }}>
                    <select value={m.roles[0] || 'OPERATOR'} onChange={e => void handleRoleChange(m.user_id, e.target.value)} style={{ ...inputStyle, padding: '4px 8px', fontSize: '0.74rem' }}>
                      <option value="ADMIN">ADMIN</option>
                      <option value="APPROVER">APPROVER</option>
                      <option value="OPERATOR">OPERATOR</option>
                      <option value="AUDITOR">AUDITOR</option>
                    </select>
                  </td>
                  <td style={{ padding: '8px' }}><span style={{ color: m.status === 'ACTIVE' ? '#4ade80' : '#f87171', fontWeight: 700, fontSize: '0.74rem' }}>{m.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {invites.length > 0 && (
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '8px' }}>Convites Emitidos ({invites.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {invites.map(inv => (
              <div key={inv.id} style={{ padding: '8px 12px', borderRadius: '8px', background: isDark ? 'rgba(15,23,42,0.5)' : '#f8fafc', border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', gap: '8px', flexWrap: 'wrap' }}>
                <span><b>{inv.email}</b> · {inv.role}</span>
                <span style={{ fontFamily: 'monospace', color: '#38bdf8', fontWeight: 700 }}>{inv.inviteCode}</span>
                <span style={{ color: inv.status === 'PENDING' ? '#fbbf24' : '#4ade80', fontWeight: 700 }}>{inv.status}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inv.inviteCode).catch(() => {});
                    emitToast({ title: `Código copiado: ${inv.inviteCode}`, variant: 'info' });
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 8px', borderRadius: '6px', border: 'none', background: 'rgba(56,189,248,0.18)', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  <Copy size={12} /> Copiar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
