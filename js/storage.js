// TRSheet Storage & Supabase Cloud Sync Layer
// Local-first persistence (localStorage fallback always active) + optional Supabase PostgreSQL sync when signed in.

window.TRStorage = (function () {
  'use strict';

  const SUPABASE_URL = 'https://rpkeotkyhucyqbkyqklu.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AEivYbMcn8IlcIZCpwjObw_zUpUK0u1';

  const STORAGE_PROJECTS_KEY = 'trsheet_projects_v1';
  const STORAGE_ACTIVE_KEY = 'trsheet_active_id_v1';
  const STORAGE_PENDING_KEY = 'trsheet_pending_sync_v1';
  const MAX_LOCAL_PROJECTS = 20;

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

  function loadLocalProjects() {
    try {
      const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
      const projects = raw ? JSON.parse(raw) : [];
      let activeId = localStorage.getItem(STORAGE_ACTIVE_KEY) || null;
      if (activeId && !projects.some(p => p.id === activeId)) {
        activeId = null;
      }
      return { projects: Array.isArray(projects) ? projects : [], activeId };
    } catch (_) {
      return { projects: [], activeId: null };
    }
  }

  function saveLocalProjects(projects, activeId) {
    try {
      const toSave = (projects || []).slice(0, MAX_LOCAL_PROJECTS);
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(toSave));
      if (activeId) {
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
      // Ignore storage quota errors on queue metadata
    }
  }

  function enqueueUpsert(projectId) {
    if (!projectId) return;
    const q = getPendingQueue();
    q.delete = q.delete.filter(id => id !== projectId);
    if (!q.upsert.includes(projectId)) q.upsert.push(projectId);
    setPendingQueue(q);
  }

  function dequeueUpsert(projectId) {
    const q = getPendingQueue();
    q.upsert = q.upsert.filter(id => id !== projectId);
    setPendingQueue(q);
  }

  function enqueueDelete(projectId) {
    if (!projectId) return;
    const q = getPendingQueue();
    q.upsert = q.upsert.filter(id => id !== projectId);
    if (!q.delete.includes(projectId)) q.delete.push(projectId);
    setPendingQueue(q);
  }

  function dequeueDelete(projectId) {
    const q = getPendingQueue();
    q.delete = q.delete.filter(id => id !== projectId);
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

    return {
      _trsheetVersion: row.trsheet_version || 2,
      _cloudId: row.id,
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
    // Ensure unique client IDs for items and specs before atomic upsert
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
    const sb = getClient();
    if (!sb || !currentUser) return { ok: false, offline: true };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueUpsert(project.id);
      setSyncStatus('offline');
      return { ok: false, offline: true };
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
      enqueueUpsert(project.id);
      setSyncStatus(navigator.onLine === false ? 'offline' : 'error', err.message || 'Erro de sincronização');
      return { ok: false, error: err };
    }
  }

  function scheduleCloudSave(project, delayMs = 650) {
    if (!project || !project.id || !currentUser) return;
    if (saveTimers.has(project.id)) {
      clearTimeout(saveTimers.get(project.id));
    }
    const timer = setTimeout(() => {
      saveTimers.delete(project.id);
      saveProjectToCloud(project);
    }, delayMs);
    saveTimers.set(project.id, timer);
  }

  async function deleteProjectFromCloud(projectId) {
    const sb = getClient();
    if (!sb || !currentUser || !projectId) return { ok: false, offline: true };
    if (saveTimers.has(projectId)) {
      clearTimeout(saveTimers.get(projectId));
      saveTimers.delete(projectId);
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueDelete(projectId);
      setSyncStatus('offline');
      return { ok: false, offline: true };
    }

    setSyncStatus('syncing');
    try {
      const { error } = await sb
        .from('tr_projects')
        .delete()
        .eq('client_id', projectId);
      if (error) throw error;
      dequeueDelete(projectId);
      setSyncStatus('synced');
      return { ok: true };
    } catch (err) {
      console.warn('Falha ao excluir projeto no Supabase:', err);
      enqueueDelete(projectId);
      setSyncStatus(navigator.onLine === false ? 'offline' : 'error', err.message || 'Erro ao excluir');
      return { ok: false, error: err };
    }
  }

  async function fetchCloudProjects() {
    const sb = getClient();
    if (!sb || !currentUser) return [];
    const { data, error } = await sb
      .from('tr_projects')
      .select('*, tr_items(*), tr_specs(*)')
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapCloudProjectToLocal);
  }

  /**
   * Synchronize local projects with Supabase:
   * 1. Replay pending offline deletions
   * 2. Fetch cloud projects
   * 3. Merge by project.id keeping newest updatedAt
   * 4. Upload local-only or newer local projects to Supabase
   */
  async function syncAll(localProjects = []) {
    if (inFlightSync) return inFlightSync;
    inFlightSync = doSyncAll(localProjects).finally(() => {
      inFlightSync = null;
    });
    return inFlightSync;
  }

  async function doSyncAll(localProjects = []) {
    const sb = getClient();
    if (!sb || !currentUser) {
      setSyncStatus('local');
      return { projects: localProjects, synced: false };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncStatus('offline');
      return { projects: localProjects, synced: false, offline: true };
    }

    setSyncStatus('syncing');
    try {
      // 1. Process pending deletions
      const pending = getPendingQueue();
      for (const delId of [...pending.delete]) {
        const { error: delErr } = await sb.from('tr_projects').delete().eq('client_id', delId);
        if (!delErr) dequeueDelete(delId);
      }

      // 2. Fetch remote projects
      const cloudProjects = await fetchCloudProjects();
      const cloudMap = new Map(cloudProjects.map(p => [p.id, p]));
      const localMap = new Map((localProjects || []).map(p => [p.id, p]));
      const mergedMap = new Map();
      const toUpload = [];

      // Merge cloud + local
      for (const [id, cloudProj] of cloudMap.entries()) {
        const localProj = localMap.get(id);
        if (!localProj) {
          mergedMap.set(id, cloudProj);
        } else {
          const cloudTime = Date.parse(cloudProj.updatedAt || 0) || 0;
          const localTime = Date.parse(localProj.updatedAt || 0) || 0;
          if (localTime > cloudTime + 1000) {
            mergedMap.set(id, localProj);
            toUpload.push(localProj);
          } else {
            mergedMap.set(id, cloudProj);
          }
        }
      }

      // Include local-only projects and push them to cloud
      const deletedSet = new Set(getPendingQueue().delete);
      for (const [id, localProj] of localMap.entries()) {
        if (!mergedMap.has(id) && !deletedSet.has(id)) {
          mergedMap.set(id, localProj);
          toUpload.push(localProj);
        }
      }

      let uploadedCount = 0;
      for (const proj of toUpload) {
        const res = await saveProjectToCloud(proj);
        if (res.ok) uploadedCount++;
      }

      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => (Date.parse(b.updatedAt || 0) || 0) - (Date.parse(a.updatedAt || 0) || 0)
      );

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
      return { projects: localProjects, synced: false, error: err };
    }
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
        if (currentUser) {
          authListeners.forEach(fn => {
            try {
              fn('ONLINE_RECONNECT', currentUser);
            } catch (_) {}
          });
        }
      });

      window.addEventListener('offline', () => {
        if (currentUser) setSyncStatus('offline');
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
    setSyncStatus('local');
  }

  return {
    SUPABASE_URL,
    isCloudSdkReady,
    getUser,
    getSyncState,
    onStatusChange,
    onAuthChange,
    initAuth,
    signIn,
    signUp,
    signOut,
    loadLocalProjects,
    saveLocalProjects,
    saveProjectToCloud,
    scheduleCloudSave,
    deleteProjectFromCloud,
    syncAll
  };
})();
