// TRSheet Storage, Permissions & Supabase Cloud Sync Layer
// - Supports Owner / Editor / Viewer permissions per project
// - Supports anonymous (no-login) access to unowned (owner_id IS NULL) projects ONLY
// - Keeps localStorage offline fallback always active while isolating owned projects from unauthenticated sessions

window.TRStorage = (function () {
  'use strict';

  const SUPABASE_URL = 'https://rpkeotkyhucyqbkyqklu.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AEivYbMcn8IlcIZCpwjObw_zUpUK0u1';

  const STORAGE_PROJECTS_KEY = 'trsheet_projects_v1';
  const STORAGE_ACTIVE_KEY = 'trsheet_active_id_v1';
  const STORAGE_PENDING_KEY = 'trsheet_pending_sync_v1';
  const MAX_LOCAL_PROJECTS = 30;

  let client = null;
  let currentUser = null;
  let syncStatus = 'local'; // 'local' | 'syncing' | 'synced' | 'offline' | 'error'
  let lastSyncError = '';
  let statusListeners = [];
  let authListeners = [];
  let inFlightSync = null;
  const saveTimers = new Map();

  function getClient() {
    if (client) return client;
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    }
    return client;
  }

  function isCloudSdkReady() {
    return Boolean(getClient());
  }

  function getUser() {
    return currentUser;
  }

  // ==================== ROLE & PERMISSION HELPERS ====================

  function getProjectRole(project) {
    if (!project) return 'public';
    if (project._accessRole) return project._accessRole;
    if (!project._ownerId) return 'public';
    if (currentUser && project._ownerId === currentUser.id) return 'owner';
    return 'viewer';
  }

  function canEditProject(project) {
    return getProjectRole(project) !== 'viewer';
  }

  function canDeleteProject(project) {
    const role = getProjectRole(project);
    return role === 'owner' || role === 'public';
  }

  function canManagePermissions(project) {
    return Boolean(currentUser) && getProjectRole(project) === 'owner';
  }

  function getRoleLabel(role) {
    if (role === 'owner') return 'Proprietário';
    if (role === 'editor') return 'Editor';
    if (role === 'viewer') return 'Somente visualização';
    return 'Sem proprietário';
  }

  function getSyncState() {
    return {
      status: syncStatus,
      user: currentUser,
      error: lastSyncError,
      sdkReady: isCloudSdkReady(),
      pendingCount: getPendingQueue().upsert.length + getPendingQueue().delete.length
    };
  }

  function setSyncStatus(next, errorMsg = '') {
    syncStatus = next;
    lastSyncError = errorMsg || '';
    const snap = getSyncState();
    statusListeners.forEach(fn => {
      try {
        fn(snap);
      } catch (e) {
        console.warn('Sync status listener error:', e);
      }
    });
  }

  function onStatusChange(fn) {
    statusListeners.push(fn);
    return () => {
      statusListeners = statusListeners.filter(f => f !== fn);
    };
  }

  function onAuthChange(fn) {
    authListeners.push(fn);
    return () => {
      authListeners = authListeners.filter(f => f !== fn);
    };
  }

  // ==================== LOCAL FALLBACK (localStorage) ====================

  function loadLocalProjects({ allowOwned = false } = {}) {
    try {
      const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
      let projects = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(projects)) projects = [];

      // Security: unauthenticated mode must NEVER see projects that have an owner
      if (!allowOwned && !currentUser) {
        projects = projects.filter(p => !p._ownerId);
      }

      let activeId = localStorage.getItem(STORAGE_ACTIVE_KEY) || null;
      if (activeId && !projects.some(p => p.id === activeId)) {
        activeId = null;
      }
      return { projects, activeId };
    } catch (_) {
      return { projects: [], activeId: null };
    }
  }

  function saveLocalProjects(projects, activeId) {
    try {
      const list = Array.isArray(projects) ? projects : [];
      // In unauthenticated mode, never persist owned projects locally
      const filtered = currentUser ? list : list.filter(p => !p._ownerId);
      const toSave = filtered.slice(0, MAX_LOCAL_PROJECTS);
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(toSave));
      if (activeId && toSave.some(p => p.id === activeId)) {
        localStorage.setItem(STORAGE_ACTIVE_KEY, activeId);
      } else {
        localStorage.removeItem(STORAGE_ACTIVE_KEY);
      }
      return true;
    } catch (e) {
      console.warn('Falha ao salvar no localStorage:', e);
      return false;
    }
  }

  function clearOwnedLocalProjects() {
    const { projects } = loadLocalProjects({ allowOwned: true });
    const unownedOnly = projects.filter(p => !p._ownerId);
    saveLocalProjects(unownedOnly, null);
    setPendingQueue({ upsert: [], delete: [] });
    return unownedOnly;
  }

  function getPendingQueue() {
    try {
      const raw = localStorage.getItem(STORAGE_PENDING_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        upsert: Array.isArray(parsed?.upsert) ? parsed.upsert : [],
        delete: Array.isArray(parsed?.delete) ? parsed.delete : []
      };
    } catch (_) {
      return { upsert: [], delete: [] };
    }
  }

  function setPendingQueue(q) {
    try {
      localStorage.setItem(STORAGE_PENDING_KEY, JSON.stringify(q));
    } catch (_) {
      // Ignore quota errors on queue metadata
    }
  }

  function enqueueUpsert(projectId) {
    if (!projectId) return;
    const q = getPendingQueue();
    q.delete = q.delete.filter(entry => (typeof entry === 'string' ? entry : entry.id) !== projectId);
    if (!q.upsert.includes(projectId)) q.upsert.push(projectId);
    setPendingQueue(q);
  }

  function dequeueUpsert(projectId) {
    const q = getPendingQueue();
    q.upsert = q.upsert.filter(id => id !== projectId);
    setPendingQueue(q);
  }

  function enqueueDelete(project) {
    const id = typeof project === 'string' ? project : project?.id;
    const cloudId = typeof project === 'object' ? project?._cloudId || null : null;
    if (!id) return;
    const q = getPendingQueue();
    q.upsert = q.upsert.filter(x => x !== id);
    if (!q.delete.some(entry => (typeof entry === 'string' ? entry : entry.id) === id)) {
      q.delete.push({ id, cloudId });
    }
    setPendingQueue(q);
  }

  function dequeueDelete(id) {
    const q = getPendingQueue();
    q.delete = q.delete.filter(entry => (typeof entry === 'string' ? entry : entry.id) !== id);
    setPendingQueue(q);
  }

  // ==================== CLOUD DATA MAPPING ====================

  function mapCloudProjectToLocal(row) {
    const items = (row.tr_items || [])
      .slice()
      .sort((a, b) => (a.position || 0) - (b.position || 0))
      .map(it => ({
        id: it.client_id,
        lote: it.lote || '1',
        item: it.item || '1',
        catmat: it.catmat || '',
        descricao: it.descricao || '',
        categoria: it.categoria || 'Outros',
        unidade: it.unidade || 'UN',
        quantidade: Number(it.quantidade) || 0,
        valorUnitario: Number(it.valor_unitario) || 0,
        valorTotal: Number(it.valor_total) || 0,
        garantia: it.garantia || '',
        prazo: it.prazo || '',
        normas: Array.isArray(it.normas) ? it.normas : [],
        resumoSpecs: it.resumo_specs || '',
        status: it.status || 'Pendente',
        observacao: it.observacao || '',
        sourceLine: it.source_line ?? null,
        sectionId: it.section_id ?? null,
        sectionTitle: it.section_title || 'Termo de Referência'
      }));

    const specs = (row.tr_specs || [])
      .slice()
      .sort((a, b) => (a.position || 0) - (b.position || 0))
      .map(sp => ({
        id: sp.client_id,
        itemId: sp.item_client_id ?? null,
        itemRef: sp.item_ref || 'Geral (TR)',
        itemDescricao: sp.item_descricao || '',
        lote: sp.lote || 'Geral',
        sectionId: sp.section_id ?? null,
        sectionTitle: sp.section_title || 'Termo de Referência',
        parametro: sp.parametro || '',
        especificacao: sp.especificacao || '',
        criticidade: sp.criticidade || 'Obrigatório',
        metrica: sp.metrica || '',
        normas: Array.isArray(sp.normas) ? sp.normas : [],
        conformidade: sp.conformidade || 'Pendente',
        observacao: sp.observacao || '',
        sourceLine: sp.source_line ?? null
      }));

    const ownerId = row.owner_id || null;
    let accessRole = 'public';
    if (ownerId) {
      if (currentUser && ownerId === currentUser.id) {
        accessRole = 'owner';
      } else {
        const members = Array.isArray(row.tr_project_members) ? row.tr_project_members : [];
        const membership = currentUser ? members.find(m => m.user_id === currentUser.id) : null;
        accessRole = membership?.role === 'editor' ? 'editor' : 'viewer';
      }
    }

    return {
      _trsheetVersion: row.trsheet_version || 2,
      _cloudId: row.id,
      _ownerId: ownerId,
      _accessRole: accessRole,
      id: row.client_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      sourceName: row.source_name || row.titulo || 'Termo de Referência',
      sourceFormat: row.source_format || 'TR',
      metadata: {
        titulo: row.titulo || row.source_name || 'Termo de Referência',
        orgao: row.orgao || '',
        processo: row.processo || '',
        modalidade: row.modalidade || '',
        objeto: row.objeto || '',
        prazoGlobal: row.prazo_global || ''
      },
      sections: Array.isArray(row.sections) ? row.sections : [],
      items,
      specs,
      rawText: row.raw_text || '',
      lineHighlights: row.line_highlights && typeof row.line_highlights === 'object' ? row.line_highlights : {}
    };
  }

  function sanitizeProjectPayload(project) {
    const seenItems = new Set();
    const items = (project.items || []).map((it, idx) => {
      let id = String(it.id || `item_${idx + 1}`);
      if (seenItems.has(id)) id = `${id}_${idx + 1}`;
      seenItems.add(id);
      return { ...it, id };
    });

    const seenSpecs = new Set();
    const specs = (project.specs || []).map((sp, idx) => {
      let id = String(sp.id || `spec_${idx + 1}`);
      if (seenSpecs.has(id)) id = `${id}_${idx + 1}`;
      seenSpecs.add(id);
      return { ...sp, id };
    });

    return {
      _trsheetVersion: project._trsheetVersion || 2,
      _cloudId: project._cloudId || null,
      id: project.id,
      createdAt: project.createdAt || new Date().toISOString(),
      updatedAt: project.updatedAt || new Date().toISOString(),
      sourceName: project.sourceName || project.metadata?.titulo || 'Termo de Referência',
      sourceFormat: project.sourceFormat || 'TR',
      metadata: project.metadata || {},
      sections: project.sections || [],
      lineHighlights: project.lineHighlights || {},
      rawText: project.rawText || '',
      items,
      specs
    };
  }

  // ==================== SUPABASE CLOUD OPERATIONS ====================

  async function saveProjectToCloud(project) {
    if (!project) return { ok: false };
    if (!canEditProject(project)) {
      return { ok: false, forbidden: true, error: new Error('Você tem permissão apenas de visualização neste projeto.') };
    }

    const sb = getClient();
    if (!sb) {
      setSyncStatus('local');
      return { ok: false, offline: true };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueUpsert(project.id);
      setSyncStatus('offline');
      return { ok: false, offline: true };
    }

    // Stamp creator ownership metadata locally for brand-new projects
    if (!project._cloudId) {
      if (currentUser) {
        project._ownerId = project._ownerId ?? currentUser.id;
        project._accessRole = project._ownerId ? 'owner' : 'public';
      } else {
        project._ownerId = null;
        project._accessRole = 'public';
      }
    }

    setSyncStatus('syncing');
    try {
      const { data, error } = await sb.rpc('save_tr_project', {
        p_project: sanitizeProjectPayload(project)
      });
      if (error) throw error;
      project._cloudId = data;
      dequeueUpsert(project.id);
      const q = getPendingQueue();
      setSyncStatus(q.upsert.length || q.delete.length ? 'offline' : 'synced');
      return { ok: true, cloudId: data };
    } catch (err) {
      console.warn('Falha ao salvar projeto no Supabase (mantido localmente):', err);
      if (/sem permiss[ãa]o/i.test(String(err?.message || ''))) {
        setSyncStatus(currentUser ? 'synced' : 'local');
        return { ok: false, forbidden: true, error: err };
      }
      enqueueUpsert(project.id);
      setSyncStatus(navigator.onLine === false ? 'offline' : 'error', err.message || 'Erro de sincronização');
      return { ok: false, error: err };
    }
  }

  function scheduleCloudSave(project, delayMs = 650) {
    if (!project || !project.id || !canEditProject(project)) return;
    if (!isCloudSdkReady()) return;
    if (saveTimers.has(project.id)) {
      clearTimeout(saveTimers.get(project.id));
    }
    const timer = setTimeout(() => {
      saveTimers.delete(project.id);
      saveProjectToCloud(project);
    }, delayMs);
    saveTimers.set(project.id, timer);
  }

  async function deleteProjectFromCloud(project) {
    const projectId = typeof project === 'string' ? project : project?.id;
    const cloudId = typeof project === 'object' ? project?._cloudId || null : null;
    if (!projectId) return { ok: false };
    if (typeof project === 'object' && !canDeleteProject(project)) {
      return { ok: false, forbidden: true, error: new Error('Apenas o proprietário pode excluir este projeto.') };
    }

    const sb = getClient();
    if (!sb) return { ok: false, offline: true };
    if (saveTimers.has(projectId)) {
      clearTimeout(saveTimers.get(projectId));
      saveTimers.delete(projectId);
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueDelete(project);
      setSyncStatus('offline');
      return { ok: false, offline: true };
    }

    setSyncStatus('syncing');
    try {
      let query = sb.from('tr_projects').delete();
      if (cloudId) {
        query = query.eq('id', cloudId);
      } else {
        query = query.eq('client_id', projectId);
        if (!currentUser) query = query.is('owner_id', null);
      }
      const { error } = await query;
      if (error) throw error;
      dequeueDelete(projectId);
      setSyncStatus('synced');
      return { ok: true };
    } catch (err) {
      console.warn('Falha ao excluir projeto no Supabase:', err);
      enqueueDelete(project);
      setSyncStatus(navigator.onLine === false ? 'offline' : 'error', err.message || 'Erro ao excluir');
      return { ok: false, error: err };
    }
  }

  async function fetchCloudProjects() {
    const sb = getClient();
    if (!sb) return [];
    // For authenticated users include tr_project_members to determine editor/viewer role;
    // for anonymous users, tr_project_members is not accessible (RLS/grants) and only owner_id IS NULL projects are returned.
    const selectClause = currentUser
      ? '*, tr_items(*), tr_specs(*), tr_project_members(user_id, role)'
      : '*, tr_items(*), tr_specs(*)';
    const { data, error } = await sb
      .from('tr_projects')
      .select(selectClause)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapCloudProjectToLocal);
  }

  async function syncAll(localProjects = []) {
    if (inFlightSync) return inFlightSync;
    inFlightSync = doSyncAll(localProjects).finally(() => {
      inFlightSync = null;
    });
    return inFlightSync;
  }

  async function doSyncAll(localProjects = []) {
    const sb = getClient();
    const safeLocal = currentUser ? localProjects || [] : (localProjects || []).filter(p => !p._ownerId);
    if (!sb) {
      setSyncStatus('local');
      return { projects: safeLocal, synced: false };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncStatus('offline');
      return { projects: safeLocal, synced: false, offline: true };
    }

    setSyncStatus('syncing');
    try {
      // 1. Replay pending offline deletions
      const pending = getPendingQueue();
      for (const entry of [...pending.delete]) {
        const delId = typeof entry === 'string' ? entry : entry.id;
        const delCloudId = typeof entry === 'object' ? entry.cloudId : null;
        let q = sb.from('tr_projects').delete();
        if (delCloudId) q = q.eq('id', delCloudId);
        else {
          q = q.eq('client_id', delId);
          if (!currentUser) q = q.is('owner_id', null);
        }
        const { error: delErr } = await q;
        if (!delErr) dequeueDelete(delId);
      }

      // 2. Fetch permitted cloud projects (owned + shared + unowned for auth; ONLY unowned for anon)
      const cloudProjects = await fetchCloudProjects();
      const cloudByKey = new Map();
      cloudProjects.forEach(p => {
        cloudByKey.set(p._cloudId || p.id, p);
      });

      const localByCloudId = new Map();
      const localById = new Map();
      safeLocal.forEach(p => {
        if (p._cloudId) localByCloudId.set(p._cloudId, p);
        localById.set(p.id, p);
      });

      const merged = [];
      const seenLocalIds = new Set();
      const toUpload = [];

      // Merge cloud projects (cloud is authoritative for access roles & ownership!)
      for (const cloudProj of cloudProjects) {
        const localProj = (cloudProj._cloudId && localByCloudId.get(cloudProj._cloudId)) || localById.get(cloudProj.id);
        if (localProj) seenLocalIds.add(localProj.id);

        if (!localProj || cloudProj._accessRole === 'viewer') {
          merged.push(cloudProj);
        } else {
          const cloudTime = Date.parse(cloudProj.updatedAt || 0) || 0;
          const localTime = Date.parse(localProj.updatedAt || 0) || 0;
          if (localTime > cloudTime + 1500 && canEditProject(cloudProj)) {
            const updatedLocal = {
              ...localProj,
              _cloudId: cloudProj._cloudId,
              _ownerId: cloudProj._ownerId,
              _accessRole: cloudProj._accessRole
            };
            merged.push(updatedLocal);
            toUpload.push(updatedLocal);
          } else {
            merged.push(cloudProj);
          }
        }
      }

      // Include purely local unsynced projects (e.g. created offline) and upload them
      const deletedIds = new Set(getPendingQueue().delete.map(e => (typeof e === 'string' ? e : e.id)));
      for (const localProj of safeLocal) {
        if (seenLocalIds.has(localProj.id) || deletedIds.has(localProj.id)) continue;
        // Skip projects that previously had a _cloudId but disappeared from cloud (deleted or permission revoked!)
        if (localProj._cloudId) continue;
        // Never upload owned projects from another user
        if (localProj._ownerId && (!currentUser || localProj._ownerId !== currentUser.id)) continue;
        merged.push(localProj);
        toUpload.push(localProj);
      }

      let uploadedCount = 0;
      for (const proj of toUpload) {
        const res = await saveProjectToCloud(proj);
        if (res.ok) uploadedCount++;
      }

      merged.sort((a, b) => (Date.parse(b.updatedAt || 0) || 0) - (Date.parse(a.updatedAt || 0) || 0));

      setSyncStatus('synced');
      return {
        projects: merged,
        synced: true,
        cloudCount: cloudProjects.length,
        uploadedCount
      };
    } catch (err) {
      console.warn('Falha na sincronização com Supabase (usando cache local):', err);
      setSyncStatus(navigator.onLine === false ? 'offline' : 'error', err.message || 'Falha na sincronização');
      return { projects: safeLocal, synced: false, error: err };
    }
  }

  // ==================== PERMISSIONS & OWNERSHIP MANAGEMENT ====================

  async function getProjectPermissions(cloudId) {
    const sb = getClient();
    if (!sb || !cloudId) throw new Error('Projeto ainda não sincronizado com o banco de dados.');
    const { data, error } = await sb.rpc('get_project_permissions', { p_project_id: cloudId });
    if (error) throw error;
    return data;
  }

  async function setProjectMember(cloudId, email, role) {
    const sb = getClient();
    if (!sb || !currentUser) throw new Error('É necessário estar autenticado para gerenciar permissões.');
    if (!cloudId) throw new Error('Salve o projeto na nuvem antes de gerenciar permissões.');
    const { data, error } = await sb.rpc('set_project_member', {
      p_project_id: cloudId,
      p_email: String(email || '').trim(),
      p_role: role
    });
    if (error) throw error;
    return data;
  }

  async function removeProjectMember(cloudId, userId) {
    const sb = getClient();
    if (!sb || !currentUser) throw new Error('É necessário estar autenticado para remover permissões.');
    const { data, error } = await sb.rpc('remove_project_member', {
      p_project_id: cloudId,
      p_user_id: userId
    });
    if (error) throw error;
    return data;
  }

  async function transferProjectOwnership(cloudId, newOwnerEmail) {
    const sb = getClient();
    if (!sb || !currentUser) throw new Error('É necessário estar autenticado para transferir a propriedade.');
    const { data, error } = await sb.rpc('transfer_project_ownership', {
      p_project_id: cloudId,
      p_new_owner_email: String(newOwnerEmail || '').trim()
    });
    if (error) throw error;
    return data;
  }

  // ==================== AUTHENTICATION ====================

  async function initAuth() {
    const sb = getClient();
    if (!sb) {
      setSyncStatus('local');
      return null;
    }

    try {
      const { data, error } = await sb.auth.getSession();
      if (!error && data?.session?.user) {
        currentUser = data.session.user;
        setSyncStatus(navigator.onLine === false ? 'offline' : 'synced');
      } else {
        currentUser = null;
        setSyncStatus('local');
      }

      sb.auth.onAuthStateChange((event, session) => {
        const prevUid = currentUser?.id || null;
        currentUser = session?.user || null;
        const nextUid = currentUser?.id || null;

        if (!currentUser) {
          setSyncStatus('local');
        }

        if (prevUid !== nextUid || event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
          authListeners.forEach(fn => {
            try {
              fn(event, currentUser);
            } catch (e) {
              console.warn('Auth listener error:', e);
            }
          });
        }
      });

      window.addEventListener('online', () => {
        authListeners.forEach(fn => {
          try {
            fn('ONLINE_RECONNECT', currentUser);
          } catch (_) {}
        });
      });

      window.addEventListener('offline', () => {
        setSyncStatus('offline');
      });

      return currentUser;
    } catch (err) {
      console.warn('Supabase auth init fallback to local:', err);
      currentUser = null;
      setSyncStatus('local');
      return null;
    }
  }

  async function signIn(email, password) {
    const sb = getClient();
    if (!sb) throw new Error('SDK do Supabase indisponível (verifique sua conexão com a internet).');
    const { data, error } = await sb.auth.signInWithPassword({
      email: String(email || '').trim(),
      password: String(password || '')
    });
    if (error) throw error;
    currentUser = data.user;
    return data;
  }

  async function signUp(email, password) {
    const sb = getClient();
    if (!sb) throw new Error('SDK do Supabase indisponível (verifique sua conexão com a internet).');
    const { data, error } = await sb.auth.signUp({
      email: String(email || '').trim(),
      password: String(password || '')
    });
    if (error) throw error;
    if (data.session?.user) {
      currentUser = data.session.user;
    }
    return data;
  }

  async function signOut() {
    const sb = getClient();
    saveTimers.forEach(t => clearTimeout(t));
    saveTimers.clear();
    if (sb) {
      await sb.auth.signOut();
    }
    currentUser = null;
    const remaining = clearOwnedLocalProjects();
    setSyncStatus('local');
    return remaining;
  }

  return {
    SUPABASE_URL,
    isCloudSdkReady,
    getUser,
    getProjectRole,
    canEditProject,
    canDeleteProject,
    canManagePermissions,
    getRoleLabel,
    getSyncState,
    onStatusChange,
    onAuthChange,
    initAuth,
    signIn,
    signUp,
    signOut,
    loadLocalProjects,
    saveLocalProjects,
    clearOwnedLocalProjects,
    saveProjectToCloud,
    scheduleCloudSave,
    deleteProjectFromCloud,
    syncAll,
    getProjectPermissions,
    setProjectMember,
    removeProjectMember,
    transferProjectOwnership
  };
})();
