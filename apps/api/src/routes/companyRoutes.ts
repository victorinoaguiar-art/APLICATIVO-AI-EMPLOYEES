import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { CompanyManagementEngine } from '@ai-employee/runtime';
import { RolePackRegistry } from '@ai-employee/rolepack';
import { DatabaseDriver } from '@ai-employee/shared';
import { enforceTenantScope, getAuthenticatedRoles, getAuthenticatedTenantId } from '../middleware/rbacGuard.js';

function normalizeCustomName(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') {
    return { ok: false, error: 'customName deve ser texto ou null.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > 80) {
    return { ok: false, error: 'O nome personalizado não pode exceder 80 caracteres.' };
  }
  return { ok: true, value: trimmed };
}

export function createCompanyRouter(): Router {
  const router = Router();
  const companyEngine = CompanyManagementEngine.getInstance();
  const registry = RolePackRegistry.getInstance();

  router.get('/api/v1/companies', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const isSuperAdmin = getAuthenticatedRoles(req).includes('SUPER_ADMIN');
    const db = DatabaseDriver.getInstance();

    const stored = await db.listAll('companies');
    const engineCompanies = companyEngine.getAllCompanies();
    const byId = new Map<string, any>();

    for (const c of engineCompanies) {
      byId.set(c.companyId, c);
    }
    for (const rec of stored) {
      byId.set(rec.id, rec.data);
    }

    const merged = Array.from(byId.values()).filter(c => {
      if (isSuperAdmin) return true;
      if (!callerTenant) return true;
      return !c.tenantId || c.tenantId === callerTenant;
    });

    res.json({ count: merged.length, companies: merged });
  });

  router.post('/api/v1/companies', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    try {
      const payload = {
        ...req.body,
        tenantId: req.body?.tenantId || callerTenant || `tenant_${Date.now()}`
      };
      if (!enforceTenantScope(req, payload.tenantId)) {
        return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
      }
      const company = companyEngine.createCompany(payload);
      await db.insert('companies', company.companyId, { ...company, tenantId: payload.tenantId });
      res.status(201).json(company);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/api/v1/companies/:id', async (req, res) => {
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('companies', req.params.id);
    const company = stored?.data || companyEngine.getCompany(req.params.id) || companyEngine.getCompanyByTenantId(req.params.id);
    if (!company) {
      return res.status(404).json({ error: `Empresa '${req.params.id}' não encontrada.` });
    }
    if (!enforceTenantScope(req, company.tenantId)) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    res.json(company);
  });

  router.put('/api/v1/companies/:id/state', async (req, res) => {
    const { lifecycleState } = req.body;
    const db = DatabaseDriver.getInstance();
    try {
      const updated = companyEngine.updateCompanyLifecycleState(req.params.id, lifecycleState);
      await db.update('companies', req.params.id, { lifecycleState });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/api/v1/companies/:id/departments', (req, res) => {
    const depts = companyEngine.getCompanyDepartments(req.params.id);
    res.json({ count: depts.length, departments: depts });
  });

  router.post('/api/v1/companies/:id/departments', (req, res) => {
    const { name, managerUserId, costCenter } = req.body;
    try {
      const dept = companyEngine.createDepartment(req.params.id, name, managerUserId, costCenter);
      res.status(201).json(dept);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/api/v1/companies/:id/memberships', (req, res) => {
    const members = companyEngine.getCompanyMemberships(req.params.id);
    res.json({ count: members.length, memberships: members });
  });

  router.post('/api/v1/companies/:id/memberships', (req, res) => {
    const { userId, role } = req.body;
    try {
      const member = companyEngine.addCompanyMember(req.params.id, userId, role);
      res.status(201).json(member);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/api/v1/companies/:id/hire', async (req, res) => {
    const { catalogEmployeeId, roleKey, departmentId, supervisorId, planId, customName } = req.body || {};
    const parsedName = normalizeCustomName(customName);
    if (!parsedName.ok) {
      return res.status(400).json({ error: parsedName.error });
    }
    const auth = (req as any).auth;
    const tenantId = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    try {
      const resolvedRole = roleKey
        ? registry.get(String(roleKey))
        : registry.getById(Number(catalogEmployeeId));

      if (!resolvedRole) {
        return res.status(404).json({ error: `RolePack '${roleKey || catalogEmployeeId}' não encontrado no catálogo 500/500.` });
      }

      let instance: Record<string, any>;
      try {
        instance = companyEngine.hireEmployeeInstance(
          req.params.id,
          resolvedRole.id,
          departmentId,
          supervisorId,
          planId
        ) as unknown as Record<string, any>;
      } catch {
        // Fallback when company exists only in PostgreSQL and not in in-memory engine cache
        instance = {
          instanceId: `inst_${Date.now()}_${randomUUID().slice(0, 8)}`,
          companyId: req.params.id,
          catalogEmployeeId: resolvedRole.id,
          departmentId: departmentId || resolvedRole.department,
          supervisorId: supervisorId || auth?.user_id || 'operator',
          planId: planId || 'plan_pilot',
          status: 'ACTIVE',
          hiredAt: new Date().toISOString()
        };
      }

      const persistedRecord = {
        ...instance,
        companyId: req.params.id,
        tenantId,
        roleKey: resolvedRole.role_key,
        displayName: resolvedRole.display_name,
        customName: parsedName.value,
        department: resolvedRole.department,
        riskLevel: resolvedRole.risk.level,
        approvalPolicy: resolvedRole.approval_policy,
        hiredBy: auth?.user_id || 'operator',
        status: instance.status || 'ACTIVE'
      };

      await db.insert('company_instances', String(instance.instanceId), persistedRecord);
      await db.insert('audit_events', `audit_hire_${instance.instanceId}`, {
        tenantId,
        resourceId: instance.instanceId,
        roleKey: resolvedRole.role_key,
        customName: parsedName.value,
        actor: auth?.user_id || 'operator',
        eventType: 'EMPLOYEE_HIRED',
        timestamp: new Date().toISOString()
      });

      res.status(201).json(persistedRecord);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Endpoints persistentes de contratação por tenant (ligados ao PostgreSQL company_instances)
  router.get('/api/v1/hired-employees', async (req, res) => {
    const callerTenant = getAuthenticatedTenantId(req);
    const db = DatabaseDriver.getInstance();
    const persisted = await db.findWhere(
      'company_instances',
      d => !callerTenant || !d.tenantId || d.tenantId === callerTenant
    );
    const instances = persisted
      .map(r => ({ ...r.data, instanceId: r.data.instanceId || r.id } as Record<string, any>))
      .sort((a, b) => String(b.hiredAt || '').localeCompare(String(a.hiredAt || '')));
    res.json({ count: instances.length, instances });
  });

  router.post('/api/v1/hired-employees', async (req, res) => {
    const { roleKey, catalogEmployeeId, companyId, planId, departmentId, customName } = req.body || {};
    const parsedName = normalizeCustomName(customName);
    if (!parsedName.ok) {
      return res.status(400).json({ error: parsedName.error });
    }
    const auth = (req as any).auth;
    const tenantId = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const resolvedRole = roleKey
      ? registry.get(String(roleKey))
      : registry.getById(Number(catalogEmployeeId));

    if (!resolvedRole) {
      return res.status(404).json({ error: `RolePack '${roleKey || catalogEmployeeId}' não encontrado no catálogo 500/500.` });
    }

    const db = DatabaseDriver.getInstance();
    const targetCompanyId = typeof companyId === 'string' && companyId.trim() ? companyId.trim() : tenantId;
    const existing = await db.findWhere(
      'company_instances',
      d => d.tenantId === tenantId && d.companyId === targetCompanyId && d.roleKey === resolvedRole.role_key
    );
    if (existing.length > 0) {
      const current = existing[0];
      if (parsedName.value) {
        const updatedAt = new Date().toISOString();
        const previousName = typeof current.data.customName === 'string' ? current.data.customName : null;
        const updated = await db.update('company_instances', current.id, {
          customName: parsedName.value,
          updatedAt
        });
        await db.insert('audit_events', `audit_emp_rename_${current.id}_${Date.now()}`, {
          tenantId,
          resourceId: current.id,
          roleKey: resolvedRole.role_key,
          previousName,
          newName: parsedName.value,
          actor: auth?.user_id || 'operator',
          eventType: 'EMPLOYEE_RENAMED',
          timestamp: updatedAt
        });
        return res.status(200).json({ ...(updated?.data || current.data), instanceId: current.id, alreadyHired: true });
      }
      return res.status(200).json({ ...current.data, instanceId: current.id, alreadyHired: true });
    }

    const instanceId = `inst_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const record = {
      instanceId,
      companyId: targetCompanyId,
      tenantId,
      catalogEmployeeId: resolvedRole.id,
      roleKey: resolvedRole.role_key,
      displayName: resolvedRole.display_name,
      customName: parsedName.value,
      department: departmentId || resolvedRole.department,
      riskLevel: resolvedRole.risk.level,
      approvalPolicy: resolvedRole.approval_policy,
      planId: planId || 'plan_pilot',
      status: 'ACTIVE',
      hiredBy: auth?.user_id || 'operator',
      hiredAt: now,
      updatedAt: now
    };

    await db.insert('company_instances', instanceId, record);
    await db.insert('audit_events', `audit_hire_${instanceId}`, {
      tenantId,
      resourceId: instanceId,
      roleKey: resolvedRole.role_key,
      customName: parsedName.value,
      actor: auth?.user_id || 'operator',
      eventType: 'EMPLOYEE_HIRED',
      timestamp: now
    });

    res.status(201).json(record);
  });

  router.put('/api/v1/hired-employees/:instanceId/name', async (req, res) => {
    const parsedName = normalizeCustomName(req.body?.customName);
    if (!parsedName.ok) {
      return res.status(400).json({ error: parsedName.error });
    }
    const auth = (req as any).auth;
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('company_instances', req.params.instanceId);
    if (!stored) {
      return res.status(404).json({ error: `Instância '${req.params.instanceId}' não encontrada.` });
    }
    if (stored.data.tenantId && !enforceTenantScope(req, stored.data.tenantId)) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const previousName = typeof stored.data.customName === 'string' && stored.data.customName.trim()
      ? stored.data.customName.trim()
      : null;
    const updatedAt = new Date().toISOString();
    const updated = await db.update('company_instances', req.params.instanceId, {
      customName: parsedName.value,
      updatedAt
    });
    await db.insert('audit_events', `audit_emp_rename_${req.params.instanceId}_${Date.now()}`, {
      tenantId: stored.data.tenantId,
      resourceId: req.params.instanceId,
      roleKey: stored.data.roleKey,
      previousName,
      newName: parsedName.value,
      actor: auth?.user_id || 'operator',
      eventType: 'EMPLOYEE_RENAMED',
      timestamp: updatedAt
    });
    res.json({ ...(updated?.data || stored.data), instanceId: req.params.instanceId });
  });

  router.put('/api/v1/hired-employees/:instanceId/status', async (req, res) => {
    const { status } = req.body || {};
    if (!status || !['ACTIVE', 'PAUSED'].includes(String(status))) {
      return res.status(400).json({ error: 'status must be ACTIVE or PAUSED' });
    }
    const auth = (req as any).auth;
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('company_instances', req.params.instanceId);
    if (!stored) {
      return res.status(404).json({ error: `Instância '${req.params.instanceId}' não encontrada.` });
    }
    if (stored.data.tenantId && !enforceTenantScope(req, stored.data.tenantId)) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    const updatedAt = new Date().toISOString();
    const updated = await db.update('company_instances', req.params.instanceId, {
      status: String(status),
      updatedAt
    });
    await db.insert('audit_events', `audit_emp_status_${req.params.instanceId}_${Date.now()}`, {
      tenantId: stored.data.tenantId,
      resourceId: req.params.instanceId,
      roleKey: stored.data.roleKey,
      actor: auth?.user_id || 'operator',
      decision: String(status),
      eventType: 'EMPLOYEE_STATUS_CHANGED',
      timestamp: updatedAt
    });
    res.json(updated?.data);
  });

  router.delete('/api/v1/hired-employees/:instanceId', async (req, res) => {
    const auth = (req as any).auth;
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('company_instances', req.params.instanceId);
    if (!stored) {
      return res.status(404).json({ error: `Instância '${req.params.instanceId}' não encontrada.` });
    }
    if (stored.data.tenantId && !enforceTenantScope(req, stored.data.tenantId)) {
      return res.status(403).json({ error: 'CROSS_TENANT_ACCESS_FORBIDDEN' });
    }
    await db.delete('company_instances', req.params.instanceId);
    await db.insert('audit_events', `audit_emp_rm_${req.params.instanceId}_${Date.now()}`, {
      tenantId: stored.data.tenantId,
      resourceId: req.params.instanceId,
      roleKey: stored.data.roleKey,
      actor: auth?.user_id || 'operator',
      eventType: 'EMPLOYEE_REMOVED',
      timestamp: new Date().toISOString()
    });
    res.json({ deleted: true, instanceId: req.params.instanceId });
  });

  router.get('/api/v1/company/branding', async (req, res) => {
    const tenantId = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const db = DatabaseDriver.getInstance();
    const stored = await db.findById('company_branding', `branding_${tenantId}`);
    if (stored?.data) {
      return res.json(stored.data);
    }

    const companies = await db.findWhere(
      'companies',
      d => !d.tenantId || d.tenantId === tenantId
    );
    const active = companies[0]?.data || {};
    const defaults = {
      tenantId,
      companyName:
        active.identification?.tradeName ||
        active.identification?.legalName ||
        'Empresa Activa',
      nif: active.identification?.nif || '',
      address: active.location?.address || '',
      city: active.location?.city || 'Luanda',
      country: active.location?.country || 'Angola',
      phone: active.contacts?.phone || '',
      email: active.contacts?.email || '',
      website: active.contacts?.website || '',
      primaryColor: '#1e3a8a',
      footerText: 'Documento emitido digitalmente pela Plataforma de Funcionários de IA',
      logoBase64: null,
      logoMimeType: null,
      updatedAt: null
    };
    return res.json(defaults);
  });

  router.put('/api/v1/company/branding', async (req, res) => {
    const auth = (req as any).auth;
    const tenantId = getAuthenticatedTenantId(req) || 'tenant_local_demo';
    const body = req.body || {};

    const cleanStr = (val: unknown, max: number): string => {
      if (typeof val !== 'string') return '';
      return val.trim().slice(0, max);
    };

    const companyName = cleanStr(body.companyName, 140);
    if (!companyName) {
      return res.status(400).json({ error: 'O nome da empresa (companyName) é obrigatório.' });
    }

    const rawColor = cleanStr(body.primaryColor || '#1e3a8a', 7);
    if (!/^#[0-9a-fA-F]{6}$/.test(rawColor)) {
      return res.status(400).json({ error: 'primaryColor deve ser um código hexadecimal válido (ex.: #1e3a8a).' });
    }

    const db = DatabaseDriver.getInstance();
    const recordId = `branding_${tenantId}`;
    const existing = await db.findById('company_branding', recordId);

    let logoBase64: string | null = existing?.data?.logoBase64 ?? null;
    let logoMimeType: string | null = existing?.data?.logoMimeType ?? null;

    if (body.logoBase64 === null) {
      logoBase64 = null;
      logoMimeType = null;
    } else if (typeof body.logoBase64 === 'string' && body.logoBase64.trim()) {
      const cleanB64 = body.logoBase64.trim().replace(/^data:[^;]+;base64,/i, '');
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0) {
        return res.status(400).json({ error: 'Logótipo vazio ou base64 inválido.' });
      }
      if (buf.length > 2 * 1024 * 1024) {
        return res.status(400).json({ error: 'O logótipo não pode exceder 2 MB.' });
      }
      const isPng = buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      if (!isPng && !isJpg) {
        return res.status(400).json({ error: 'O logótipo deve estar em formato PNG ou JPEG válido.' });
      }
      logoBase64 = cleanB64;
      logoMimeType = isPng ? 'image/png' : 'image/jpeg';
    }

    const updatedAt = new Date().toISOString();
    const record = {
      tenantId,
      companyName,
      nif: cleanStr(body.nif, 40),
      address: cleanStr(body.address, 200),
      city: cleanStr(body.city, 80),
      country: cleanStr(body.country, 80),
      phone: cleanStr(body.phone, 50),
      email: cleanStr(body.email, 120),
      website: cleanStr(body.website, 120),
      primaryColor: rawColor.toLowerCase(),
      footerText: cleanStr(body.footerText, 240) || 'Documento emitido digitalmente pela Plataforma de Funcionários de IA',
      logoBase64,
      logoMimeType,
      updatedBy: auth?.user_id || 'operator',
      updatedAt
    };

    if (existing) {
      await db.update('company_branding', recordId, record);
    } else {
      await db.insert('company_branding', recordId, record);
    }

    await db.insert('audit_events', `audit_branding_${tenantId}_${Date.now()}`, {
      tenantId,
      resourceId: recordId,
      companyName,
      hasLogo: Boolean(logoBase64),
      primaryColor: record.primaryColor,
      actor: auth?.user_id || 'operator',
      eventType: 'COMPANY_BRANDING_UPDATED',
      timestamp: updatedAt
    });

    return res.json(record);
  });

  router.get('/api/v1/companies/:id/instances', async (req, res) => {
    const db = DatabaseDriver.getInstance();
    const persisted = await db.findWhere('company_instances', d => d.companyId === req.params.id);
    const engineInstances = companyEngine.getCompanyEmployeeInstances(req.params.id);
    const byId = new Map<string, any>();

    for (const inst of engineInstances) {
      byId.set(inst.instanceId, inst);
    }
    for (const rec of persisted) {
      byId.set(rec.id, rec.data);
    }

    const instances = Array.from(byId.values());
    res.json({ count: instances.length, instances });
  });

  router.get('/api/v1/companies/:id/audit', (req, res) => {
    const logs = companyEngine.getAuditLogs(req.params.id);
    res.json({ count: logs.length, logs });
  });

  return router;
}
