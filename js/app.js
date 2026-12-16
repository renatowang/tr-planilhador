// TRSheet Main Application Controller
// Reactive state, inline editable spreadsheets, Undo/Redo, localStorage persistence, Split Audit View & Exports

(function () {
  'use strict';

  const STORAGE_PROJECTS_KEY = 'trsheet_projects_v1';
  const STORAGE_ACTIVE_KEY = 'trsheet_active_id_v1';
  const STORAGE_AI_KEY = 'trsheet_ai_config_v1';
  const STORAGE_THEME_KEY = 'trsheet_theme_v1';
  const STORAGE_LOCAL_MODE_KEY = 'trsheet_local_mode_v1';

  const CATEGORIES = [
    'Hardware & TI',
    'Redes & Conectividade',
    'Energia & Climatização',
    'Segurança & SOC',
    'Software & Licenças',
    'Mobiliário',
    'Serviços & Manutenção',
    'Materiais & Suprimentos',
    'Outros'
  ];

  const CRITICALITIES = ['Obrigatório', 'Mínimo', 'Restrição', 'Desejável'];
  const COMPLIANCES = ['Pendente', 'Atende', 'Parcial', 'Não Atende', 'Dúvida'];

  const state = {
    projects: [],
    activeId: null,
    activeTab: 'specs',
    undoStack: [],
    redoStack: [],
    filters: {
      specsSearch: '',
      specsItem: '',
      specsSection: '',
      specsCrit: '',
      specsComp: '',
      itemsSearch: '',
      itemsLote: '',
      itemsCat: ''
    },
    sort: {
      specsKey: null,
      specsDir: 1
    },
    aiConfig: loadAiConfig(),
    selectedDocText: '',
    cloudAuthMode: 'signin',
    gateAuthMode: 'signin',
    renameModalMode: 'rename',
    renameTargetId: null,
    projectSearchLanding: '',
    projectSearchDrawer: '',
    permModalProjectId: null,
    permModalData: null
  };

  // ==================== INITIALIZATION ====================

  function isLocalModeBypassed() {
    try {
      return sessionStorage.getItem(STORAGE_LOCAL_MODE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function setLocalModeBypassed(val) {
    try {
      if (val) sessionStorage.setItem(STORAGE_LOCAL_MODE_KEY, '1');
      else sessionStorage.removeItem(STORAGE_LOCAL_MODE_KEY);
    } catch (_) {}
  }

  function init() {
    applySavedTheme();
    loadProjectsFromStorage();
    renderSamples();
    bindEvents();
    updateAiUi();
    updateCloudUi();
    updateSavedCount();

    if (isLocalModeBypassed()) {
      enterApp();
    } else {
      showAuthGate();
    }
    initCloudSync();
  }

  function showAuthGate() {
    document.getElementById('authGateView').hidden = false;
    document.getElementById('appTopbar').hidden = true;
    document.getElementById('landingView').hidden = true;
    document.getElementById('workspaceView').hidden = true;
    showGateFeedback('');
  }

  function enterApp({ preferLanding = false } = {}) {
    document.getElementById('authGateView').hidden = true;
    document.getElementById('appTopbar').hidden = false;
    renderProjectSelector();
    if (!preferLanding && state.activeId && getActiveProject()) {
      openWorkspace();
    } else {
      showLanding();
    }
  }

  function getActiveProject() {
    return state.projects.find(p => p.id === state.activeId) || null;
  }

  function loadProjectsFromStorage() {
    if (window.TRStorage) {
      const loaded = window.TRStorage.loadLocalProjects();
      state.projects = loaded.projects;
      state.activeId = loaded.activeId;
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
      state.projects = raw ? JSON.parse(raw) : [];
      state.activeId = localStorage.getItem(STORAGE_ACTIVE_KEY) || null;
      if (state.activeId && !state.projects.some(p => p.id === state.activeId)) {
        state.activeId = null;
      }
    } catch (_) {
      state.projects = [];
      state.activeId = null;
    }
  }

  function getProjectRole(project) {
    if (window.TRStorage && typeof window.TRStorage.getProjectRole === 'function') {
      return window.TRStorage.getProjectRole(project);
    }
    return 'public';
  }

  function canEditProject(project) {
    if (window.TRStorage && typeof window.TRStorage.canEditProject === 'function') {
      return window.TRStorage.canEditProject(project);
    }
    return true;
  }

  function canDeleteProject(project) {
    if (window.TRStorage && typeof window.TRStorage.canDeleteProject === 'function') {
      return window.TRStorage.canDeleteProject(project);
    }
    return true;
  }

  function canEditActive(notify = false) {
    const ok = canEditProject(getActiveProject());
    if (!ok && notify) {
      toast('Modo somente visualização: você não tem permissão para alterar este projeto.', 'error');
    }
    return ok;
  }

  function getRoleLabel(role) {
    if (window.TRStorage && typeof window.TRStorage.getRoleLabel === 'function') {
      return window.TRStorage.getRoleLabel(role);
    }
    if (role === 'owner') return 'Proprietário';
    if (role === 'editor') return 'Editor';
    if (role === 'viewer') return 'Somente visualização';
    return 'Sem proprietário';
  }

  function roleBadgeHtml(role) {
    return `<span class="role-badge role-${esc(role)}">${esc(getRoleLabel(role))}</span>`;
  }

  function persistProjects(options = {}) {
    if (window.TRStorage) {
      window.TRStorage.saveLocalProjects(state.projects, state.activeId);
      if (!options.skipCloud && window.TRStorage.isCloudSdkReady()) {
        const target = options.project || getActiveProject();
        if (target && canEditProject(target)) {
          if (options.immediate) {
            window.TRStorage.saveProjectToCloud(target);
          } else {
            window.TRStorage.scheduleCloudSave(target);
          }
        }
      }
    } else {
      try {
        const toSave = state.projects.slice(0, 15);
        localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(toSave));
        if (state.activeId) {
          localStorage.setItem(STORAGE_ACTIVE_KEY, state.activeId);
        } else {
          localStorage.removeItem(STORAGE_ACTIVE_KEY);
        }
      } catch (e) {
        console.warn('Falha ao salvar no localStorage:', e);
      }
    }
    updateSavedCount();
  }

  // ==================== CLOUD SYNC (SUPABASE + LOCAL FALLBACK) ====================

  async function initCloudSync() {
    if (!window.TRStorage) return;

    window.TRStorage.onStatusChange(() => {
      updateCloudUi();
    });

    window.TRStorage.onAuthChange(async (event, user) => {
      updateCloudUi();
      if (event === 'ONLINE_RECONNECT') {
        await runCloudSync({ silent: true });
        return;
      }
      if (user && event === 'SIGNED_IN') {
        setLocalModeBypassed(false);
        const wasOnGate = !document.getElementById('authGateView').hidden;
        await runCloudSync({ silent: false });
        if (wasOnGate) {
          enterApp({ preferLanding: !state.activeId || state.projects.length > 1 });
        }
      }
    });

    const user = await window.TRStorage.initAuth();
    updateCloudUi();
    if (user) {
      setLocalModeBypassed(false);
      await runCloudSync({ silent: true });
      enterApp();
    } else if (isLocalModeBypassed()) {
      await runCloudSync({ silent: true });
      enterApp();
    } else {
      showAuthGate();
    }
  }

  async function runCloudSync({ silent = false } = {}) {
    if (!window.TRStorage || !window.TRStorage.isCloudSdkReady()) return;
    const res = await window.TRStorage.syncAll(state.projects);
    if (res.synced) {
      state.projects = res.projects;
      if (state.activeId && !state.projects.some(p => p.id === state.activeId)) {
        state.activeId = state.projects[0]?.id || null;
      }
      window.TRStorage.saveLocalProjects(state.projects, state.activeId);
      updateSavedCount();
      renderProjectSelector();
      renderLandingProjects();
      if (state.activeId && !document.getElementById('workspaceView').hidden) {
        renderWorkspace();
      }
      if (!document.getElementById('historyDrawer').hidden) {
        renderHistoryDrawer();
      }
      if (!silent) {
        const extra = res.uploadedCount ? ` (${res.uploadedCount} enviados)` : '';
        toast(`Sincronizado com Supabase: ${state.projects.length} projeto(s)${extra}.`, 'success');
      }
    } else if (!silent && res.offline) {
      toast('Sem internet — alterações salvas localmente e serão sincronizadas depois.', 'info');
    } else if (!silent && res.error) {
      toast('Não foi possível sincronizar agora; seus dados seguem salvos localmente.', 'error');
    }
    updateCloudUi();
  }

  function updateCloudUi() {
    const btn = document.getElementById('btnCloudAuth');
    const lbl = document.getElementById('cloudBtnLabel');
    const loggedOut = document.getElementById('cloudLoggedOutPane');
    const loggedIn = document.getElementById('cloudLoggedInPane');
    const emailEl = document.getElementById('cloudUserEmail');
    const statusBadge = document.getElementById('cloudStatusText');
    if (!btn || !window.TRStorage) return;

    const info = window.TRStorage.getSyncState();
    btn.classList.remove('status-local', 'status-syncing', 'status-synced', 'status-offline', 'status-error');
    btn.classList.add(`status-${info.status}`);

    if (!info.user) {
      if (lbl) lbl.textContent = info.status === 'synced' ? 'Sem login' : 'Local';
      btn.title =
        info.status === 'synced'
          ? 'Sem login — acessando projetos sem proprietário no Supabase. Clique para entrar.'
          : 'Modo Local (offline) — clique para entrar com sua conta Supabase';
      if (loggedOut) loggedOut.hidden = false;
      if (loggedIn) loggedIn.hidden = true;
      return;
    }

    if (loggedOut) loggedOut.hidden = true;
    if (loggedIn) loggedIn.hidden = false;
    if (emailEl) emailEl.textContent = info.user.email || 'Usuário autenticado';

    if (info.status === 'syncing') {
      if (lbl) lbl.textContent = 'Sincronizando...';
      btn.title = `Sincronizando com Supabase (${info.user.email})`;
      if (statusBadge) {
        statusBadge.textContent = 'Sincronizando...';
        statusBadge.classList.remove('offline');
      }
    } else if (info.status === 'offline' || info.status === 'error') {
      if (lbl) lbl.textContent = 'Offline (Local)';
      btn.title = info.error
        ? `Fallback local ativo (${info.error})`
        : `Sem conexão — salvando localmente (${info.pendingCount} pendente(s))`;
      if (statusBadge) {
        statusBadge.textContent =
          info.pendingCount > 0
            ? `Modo offline (${info.pendingCount} pendente(s))`
            : 'Fallback local ativo';
        statusBadge.classList.add('offline');
      }
    } else {
      if (lbl) lbl.textContent = 'Nuvem ✓';
      btn.title = `Conectado ao Supabase (${info.user.email})`;
      if (statusBadge) {
        statusBadge.textContent = 'Sincronizado com Supabase';
        statusBadge.classList.remove('offline');
      }
    }
  }

  function showCloudFeedback(message, type = 'info') {
    const el = document.getElementById('cloudAuthFeedback');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'cloud-feedback';
      return;
    }
    el.hidden = false;
    el.textContent = message;
    el.className = `cloud-feedback ${type}`;
  }

  function showGateFeedback(message, type = 'info') {
    const el = document.getElementById('gateAuthFeedback');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'cloud-feedback';
      return;
    }
    el.hidden = false;
    el.textContent = message;
    el.className = `cloud-feedback ${type}`;
  }

  function formatAuthError(err) {
    const msg = String(err?.message || err || '');
    if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
    if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail pelo link enviado antes de entrar.';
    if (/user already registered/i.test(msg)) return 'Este e-mail já possui conta. Use a aba "Entrar".';
    if (/password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (/unable to validate email/i.test(msg) || /invalid email/i.test(msg)) return 'Informe um endereço de e-mail válido.';
    return msg || 'Não foi possível autenticar no momento. O modo local segue disponível.';
  }

  function loadAiConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_AI_KEY);
      return raw ? JSON.parse(raw) : { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '' };
    } catch (_) {
      return { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '' };
    }
  }

  function saveAiConfig(cfg) {
    state.aiConfig = cfg;
    localStorage.setItem(STORAGE_AI_KEY, JSON.stringify(cfg));
    updateAiUi();
  }

  function updateAiUi() {
    const hasKey = Boolean(state.aiConfig && state.aiConfig.apiKey);
    const wrap = document.getElementById('aiToggleWrap');
    const lbl = document.getElementById('aiProviderLabel');
    if (wrap) wrap.hidden = !hasKey;
    if (lbl) lbl.textContent = state.aiConfig.provider === 'openai' ? 'OpenAI' : 'Gemini';

    document.getElementById('aiProvider').value = state.aiConfig.provider || 'gemini';
    document.getElementById('aiModel').value = state.aiConfig.model || 'gemini-2.5-flash';
    document.getElementById('aiApiKey').value = state.aiConfig.apiKey || '';
  }

  // ==================== UNDO / REDO ====================

  function pushUndoSnapshot() {
    const proj = getActiveProject();
    if (!proj) return;
    state.undoStack.push(JSON.stringify(proj));
    if (state.undoStack.length > 40) state.undoStack.shift();
    state.redoStack = [];
    updateUndoButtons();
  }

  function undo() {
    if (!canEditActive(true)) return;
    if (!state.undoStack.length) return;
    const proj = getActiveProject();
    if (!proj) return;
    state.redoStack.push(JSON.stringify(proj));
    const restored = JSON.parse(state.undoStack.pop());
    replaceActiveProject(restored);
    toast('Alteração desfeita', 'info');
  }

  function redo() {
    if (!canEditActive(true)) return;
    if (!state.redoStack.length) return;
    const proj = getActiveProject();
    if (!proj) return;
    state.undoStack.push(JSON.stringify(proj));
    const restored = JSON.parse(state.redoStack.pop());
    replaceActiveProject(restored);
    toast('Alteração refeita', 'info');
  }

  function replaceActiveProject(newProj) {
    const idx = state.projects.findIndex(p => p.id === state.activeId);
    if (idx !== -1) {
      state.projects[idx] = newProj;
      persistProjects();
      renderWorkspace();
      updateUndoButtons();
    }
  }

  function updateUndoButtons() {
    const btnUndo = document.getElementById('btnUndo');
    const btnRedo = document.getElementById('btnRedo');
    btnUndo.disabled = state.undoStack.length === 0;
    btnRedo.disabled = state.redoStack.length === 0;
  }

  // ==================== IMPORT PIPELINE ====================

  async function handleFileImport(file, customTitle = '') {
    if (!file) return;
    const cleanTitle = String(customTitle || '').trim();
    showLoading(`Lendo arquivo "${file.name}"...`);
    try {
      const imported = await window.TRImporters.importFile(file);
      if (imported.type === 'project') {
        if (cleanTitle) {
          imported.project.metadata = imported.project.metadata || {};
          imported.project.metadata.titulo = cleanTitle;
          imported.project.sourceName = cleanTitle;
        }
        addAndOpenProject(imported.project);
        closeModal('importModal');
        toast(`Projeto "${imported.project.metadata?.titulo || file.name}" restaurado!`, 'success');
        return;
      }

      if (imported.warnings && imported.warnings.length) {
        toast(imported.warnings[0], 'error');
      }

      await processRawText(imported.text, {
        fileName: imported.fileName,
        format: imported.format,
        customTitle: cleanTitle
      });
    } catch (err) {
      console.error(err);
      toast(err.message || 'Erro ao importar arquivo.', 'error');
    } finally {
      hideLoading();
    }
  }

  async function processRawText(text, options = {}) {
    const trimmed = (text || '').trim();
    if (trimmed.length < 10) {
      toast('O texto do Termo de Referência está vazio ou muito curto.', 'error');
      return;
    }

    const useAi =
      Boolean(state.aiConfig?.apiKey) &&
      Boolean(document.getElementById('useAiCheckbox')?.checked);

    showLoading(useAi ? 'Extraindo especificações com IA...' : 'Planilhando Termo de Referência...');
    try {
      let project;
      if (useAi) {
        project = await window.TRParser.parseWithAI(trimmed, { ...options, aiConfig: state.aiConfig });
      } else {
        project = window.TRParser.parse(trimmed, options);
      }

      if (options.customTitle) {
        project.metadata.titulo = options.customTitle;
        project.sourceName = options.customTitle;
      }

      addAndOpenProject(project);
      closeModal('importModal');
      const secTotal = (project.sections || []).length;
      const secInc = (project.sections || []).filter(s => s.included).length;
      const scopeMsg =
        secTotal > 1
          ? ` (${secInc} de ${secTotal} seções do edital extraídas: somente TR e anexos do TR)`
          : '';
      toast(
        `Planilhado: ${project.items.length} itens e ${project.specs.length} especificações técnicas!${scopeMsg}`,
        'success'
      );
    } catch (err) {
      console.error(err);
      toast(err.message || 'Erro ao extrair especificações.', 'error');
    } finally {
      hideLoading();
    }
  }

  function addAndOpenProject(project) {
    // Stamp initial ownership metadata: creator is first owner when logged in, else unowned (public)
    const user = window.TRStorage ? window.TRStorage.getUser() : null;
    if (project._ownerId === undefined) {
      project._ownerId = user ? user.id : null;
      project._accessRole = user ? 'owner' : 'public';
    }
    // Remove duplicate ID if re-importing same project
    state.projects = state.projects.filter(p => p.id !== project.id);
    state.projects.unshift(project);
    state.activeId = project.id;
    state.undoStack = [];
    state.redoStack = [];
    resetFilters();
    persistProjects({ project, immediate: true });
    renderProjectSelector();
    renderLandingProjects();
    openWorkspace();
  }

  function selectProject(projectId) {
    const found = state.projects.find(p => p.id === projectId);
    if (!found) return;
    state.activeId = found.id;
    state.undoStack = [];
    state.redoStack = [];
    resetFilters();
    persistProjects({ skipCloud: true });
    document.getElementById('historyDrawer').hidden = true;
    openWorkspace();
  }

  function renameProject(projectId, newTitle) {
    const trimmed = String(newTitle || '').trim();
    const proj = state.projects.find(p => p.id === projectId);
    if (!proj) return false;
    if (!canEditProject(proj)) {
      toast('Somente o proprietário ou editores podem renomear este projeto.', 'error');
      if (proj.id === state.activeId) {
        const titleInput = document.getElementById('docTitleInput');
        if (titleInput) titleInput.value = proj.metadata?.titulo || proj.sourceName;
      }
      return false;
    }
    if (!trimmed) {
      toast('O nome do projeto não pode ficar vazio.', 'error');
      // Restore displayed input value if active
      if (proj.id === state.activeId) {
        const titleInput = document.getElementById('docTitleInput');
        if (titleInput) titleInput.value = proj.metadata?.titulo || proj.sourceName;
      }
      return false;
    }

    const currentTitle = proj.metadata?.titulo || proj.sourceName || '';
    if (trimmed === currentTitle) return true;

    if (proj.id === state.activeId) {
      pushUndoSnapshot();
    }

    proj.metadata = proj.metadata || {};
    proj.metadata.titulo = trimmed;
    proj.sourceName = trimmed;
    proj.updatedAt = new Date().toISOString();

    persistProjects({ project: proj });
    renderProjectSelector();
    renderLandingProjects();
    if (!document.getElementById('historyDrawer').hidden) {
      renderHistoryDrawer();
    }
    if (proj.id === state.activeId) {
      const titleInput = document.getElementById('docTitleInput');
      if (titleInput) titleInput.value = trimmed;
      const metaTitle = document.querySelector('#metaBar [data-meta="titulo"]');
      if (metaTitle) metaTitle.value = trimmed;
    }
    toast(`Projeto renomeado para "${trimmed}".`, 'success');
    return true;
  }

  function createBlankNamedProject(title) {
    const cleanTitle = String(title || '').trim() || 'Novo Projeto';
    const project = window.TRParser.createManualProject('', { title: cleanTitle });
    addAndOpenProject(project);
    setActiveTab('manual');
    setTimeout(() => document.getElementById('wsManualTextarea')?.focus(), 50);
    toast(`Projeto "${cleanTitle}" criado! Adicione especificações na Lista Manual ou importe um TR.`, 'success');
  }

  function openRenameModal(mode, projectId = null) {
    state.renameModalMode = mode;
    state.renameTargetId = projectId;
    const modal = document.getElementById('renameProjectModal');
    const titleEl = document.getElementById('renameProjectModalTitle');
    const saveBtn = document.getElementById('btnRenameProjectSave');
    const input = document.getElementById('renameProjectInput');
    if (!modal || !input) return;

    if (mode === 'create') {
      if (titleEl) titleEl.textContent = 'Criar Novo Projeto';
      if (saveBtn) saveBtn.textContent = 'Criar Projeto';
      input.value = '';
    } else {
      const proj = state.projects.find(p => p.id === projectId);
      if (!proj) return;
      if (titleEl) titleEl.textContent = 'Renomear Projeto';
      if (saveBtn) saveBtn.textContent = 'Salvar Nome';
      input.value = proj.metadata?.titulo || proj.sourceName || '';
    }

    modal.hidden = false;
    setTimeout(() => {
      input.focus();
      input.select();
    }, 30);
  }

  function deleteProjectById(id) {
    const target = state.projects.find(p => p.id === id);
    if (target && !canDeleteProject(target)) {
      toast('Apenas o proprietário pode excluir este projeto.', 'error');
      return;
    }
    state.projects = state.projects.filter(p => p.id !== id);
    if (state.activeId === id) {
      state.activeId = state.projects[0]?.id || null;
    }
    persistProjects({ skipCloud: true });
    if (window.TRStorage && window.TRStorage.isCloudSdkReady()) {
      window.TRStorage.deleteProjectFromCloud(target || id);
    }
    renderProjectSelector();
    renderLandingProjects();
    if (!document.getElementById('historyDrawer').hidden) {
      renderHistoryDrawer();
    }
    if (!document.getElementById('workspaceView').hidden) {
      if (state.activeId) renderWorkspace();
      else showLanding();
    }
    toast('Projeto removido.', 'info');
  }

  // ==================== PERMISSIONS & OWNERSHIP MODAL ====================

  function showPermFeedback(message, type = 'info') {
    const el = document.getElementById('permFeedback');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'cloud-feedback';
      return;
    }
    el.hidden = false;
    el.textContent = message;
    el.className = `cloud-feedback ${type}`;
  }

  async function openPermissionsModal(projectId) {
    const proj = state.projects.find(p => p.id === (projectId || state.activeId));
    if (!proj) return;

    state.permModalProjectId = proj.id;
    state.permModalData = null;
    showPermFeedback('');

    const modal = document.getElementById('permissionsModal');
    const titleEl = document.getElementById('permProjectTitle');
    const roleBadge = document.getElementById('permMyRoleBadge');
    const ownerEl = document.getElementById('permOwnerEmail');
    const unownedNotice = document.getElementById('permUnownedNotice');
    const addSec = document.getElementById('permAddSection');
    const membersSec = document.getElementById('permMembersSection');
    const transferSec = document.getElementById('permTransferSection');

    const role = getProjectRole(proj);
    if (titleEl) titleEl.textContent = proj.metadata?.titulo || proj.sourceName || 'Projeto';
    if (roleBadge) {
      roleBadge.textContent = getRoleLabel(role);
      roleBadge.className = `role-badge role-${role}`;
    }
    if (ownerEl) ownerEl.textContent = role === 'public' ? 'Sem proprietário (acesso livre)' : 'Carregando...';
    unownedNotice.hidden = role !== 'public';
    addSec.hidden = true;
    membersSec.hidden = true;
    transferSec.hidden = true;

    modal.hidden = false;

    if (role === 'public') {
      return;
    }

    if (!window.TRStorage || !window.TRStorage.getUser()) {
      if (ownerEl) ownerEl.textContent = 'Faça login para visualizar permissões';
      showPermFeedback('Conecte-se à sua conta Supabase para gerenciar permissões.', 'error');
      return;
    }

    try {
      // Ensure brand-new project is saved on Supabase before querying permissions
      if (!proj._cloudId) {
        const saved = await window.TRStorage.saveProjectToCloud(proj);
        if (!saved.ok || !proj._cloudId) {
          throw new Error('Não foi possível sincronizar o projeto com o Supabase agora.');
        }
        persistProjects({ skipCloud: true });
      }
      const data = await window.TRStorage.getProjectPermissions(proj._cloudId);
      state.permModalData = data;
      renderPermissionsModalData(proj, data);
    } catch (err) {
      if (ownerEl) ownerEl.textContent = '—';
      showPermFeedback(err.message || 'Erro ao carregar permissões do projeto.', 'error');
    }
  }

  function renderPermissionsModalData(proj, data) {
    const roleBadge = document.getElementById('permMyRoleBadge');
    const ownerEl = document.getElementById('permOwnerEmail');
    const unownedNotice = document.getElementById('permUnownedNotice');
    const addSec = document.getElementById('permAddSection');
    const membersSec = document.getElementById('permMembersSection');
    const transferSec = document.getElementById('permTransferSection');
    const membersList = document.getElementById('permMembersList');
    const membersCount = document.getElementById('permMembersCount');
    const transferSuggestions = document.getElementById('permTransferSuggestions');

    const myRole = data?.my_role || getProjectRole(proj);
    proj._accessRole = myRole;
    proj._ownerId = data?.owner?.user_id || null;

    if (roleBadge) {
      roleBadge.textContent = getRoleLabel(myRole);
      roleBadge.className = `role-badge role-${myRole}`;
    }

    const isOwner = myRole === 'owner';
    const isUnowned = !data?.owner;
    if (ownerEl) {
      ownerEl.textContent = isUnowned
        ? 'Sem proprietário (acesso livre sem login)'
        : `${data.owner.email}${isOwner ? ' (você)' : ''}`;
    }

    unownedNotice.hidden = !isUnowned;
    addSec.hidden = !isOwner;
    transferSec.hidden = !isOwner;
    membersSec.hidden = isUnowned;

    const members = Array.isArray(data?.members) ? data.members : [];
    const currentUid = window.TRStorage?.getUser()?.id || null;
    if (membersCount) {
      membersCount.textContent = `${members.length} ${members.length === 1 ? 'usuário' : 'usuários'}`;
    }

    if (transferSuggestions) {
      transferSuggestions.innerHTML = members
        .map(m => `<option value="${esc(m.email)}"></option>`)
        .join('');
    }

    if (!members.length) {
      membersList.innerHTML = `<div class="manual-preview-empty">Nenhum outro usuário tem permissão neste projeto ainda.</div>`;
    } else {
      membersList.innerHTML = members
        .map(m => {
          const isSelf = currentUid && m.user_id === currentUid;
          const controlsHtml = isOwner
            ? `<select class="select-xs" data-perm-change-role="${esc(m.email)}" title="Alterar nível de permissão">
                <option value="editor" ${m.role === 'editor' ? 'selected' : ''}>Pode alterar (Editor)</option>
                <option value="viewer" ${m.role === 'viewer' ? 'selected' : ''}>Somente visualizar</option>
              </select>
              <button class="icon-btn danger" data-perm-remove-user="${esc(m.user_id)}" title="Revogar acesso">✕</button>`
            : `${roleBadgeHtml(m.role)}${isSelf ? `<button class="btn btn-ghost btn-xs" data-perm-remove-user="${esc(m.user_id)}" title="Sair deste projeto compartilhado">Sair</button>` : ''}`;

          return `<div class="perm-member-row">
            <span class="perm-member-email">${esc(m.email)}${isSelf ? ' (você)' : ''}</span>
            <div class="perm-member-controls">${controlsHtml}</div>
          </div>`;
        })
        .join('');
    }

    // Keep workspace & lists in sync if role changed
    renderProjectSelector();
    renderLandingProjects();
    if (!document.getElementById('workspaceView').hidden && proj.id === state.activeId) {
      applyWorkspacePermissions(proj);
    }
  }

  function loadSampleById(sampleId) {
    const sample = (window.TR_SAMPLES || []).find(s => s.id === sampleId);
    if (!sample) return;
    processRawText(sample.content, {
      fileName: sample.title,
      format: 'Modelo TR'
    });
  }

  function handleCreateManualProject({ text, title, itemName, defaultCriticality, resetElIds = [] }) {
    const trimmed = (text || '').trim();
    if (!trimmed) {
      toast('Digite pelo menos uma especificação técnica (uma por linha).', 'error');
      return;
    }

    const project = window.TRParser.createManualProject(trimmed, {
      title,
      itemName,
      defaultCriticality
    });

    if (!project.specs.length) {
      toast('Nenhuma especificação válida encontrada. Insira uma por linha.', 'error');
      return;
    }

    resetElIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    updateManualCounters();

    addAndOpenProject(project);
    setActiveTab('specs');
    closeModal('importModal');
    toast(
      `Planilha criada manualmente com ${project.specs.length} ${project.specs.length === 1 ? 'especificação' : 'especificações'}!`,
      'success'
    );
  }

  // ==================== VIEW SWITCHING ====================

  function showLanding() {
    document.getElementById('landingView').hidden = false;
    document.getElementById('workspaceView').hidden = true;
    document.getElementById('activeDocPill').hidden = true;
    document.getElementById('btnProjectPermissions').hidden = true;
    document.getElementById('btnNewImport').hidden = true;
    document.getElementById('exportGroup').hidden = true;
    document.getElementById('btnUndo').hidden = true;
    document.getElementById('btnRedo').hidden = true;
    renderProjectSelector();
    renderLandingProjects();
  }

  function openWorkspace() {
    document.getElementById('landingView').hidden = true;
    document.getElementById('workspaceView').hidden = false;
    document.getElementById('activeDocPill').hidden = false;
    document.getElementById('btnProjectPermissions').hidden = false;
    document.getElementById('btnNewImport').hidden = false;
    document.getElementById('exportGroup').hidden = false;
    document.getElementById('btnUndo').hidden = false;
    document.getElementById('btnRedo').hidden = false;
    updateUndoButtons();
    renderProjectSelector();
    renderWorkspace();
  }

  function setActiveTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.ws-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    const panels = {
      specs: 'tabSpecs',
      items: 'tabItems',
      manual: 'tabManual',
      sections: 'tabSections',
      split: 'tabSplit',
      summary: 'tabSummary'
    };
    Object.entries(panels).forEach(([key, id]) => {
      const el = document.getElementById(id);
      if (el) el.hidden = key !== tabName;
    });

    if (tabName === 'manual') renderManualTab();
    if (tabName === 'sections') renderSectionsView();
    if (tabName === 'split') renderSplitView();
    if (tabName === 'summary') renderSummaryView();
  }

  // ==================== RENDERING ====================

  function renderSamples() {
    const html = (window.TR_SAMPLES || [])
      .map(
        s => `
      <button class="sample-card" data-sample-id="${esc(s.id)}">
        <span class="sample-tag">${esc(s.tag)}</span>
        <div class="sample-title">${esc(s.title)}</div>
        <div class="sample-sub">${esc(s.subtitle)}</div>
      </button>`
      )
      .join('');

    document.getElementById('samplesList').innerHTML = html;
    document.getElementById('modalSamplesList').innerHTML = html;
  }

  function renderProjectSelector() {
    const wrap = document.getElementById('projectSwitcherWrap');
    const sel = document.getElementById('projectSwitcher');
    if (!wrap || !sel) return;

    if (!state.projects.length) {
      wrap.hidden = true;
      return;
    }

    wrap.hidden = false;
    const onLanding = !document.getElementById('landingView').hidden;
    const placeholderOpt = onLanding ? `<option value="" selected>Selecionar projeto...</option>` : '';
    const projectOpts = state.projects
      .map(p => {
        const title = truncate(p.metadata?.titulo || p.sourceName || 'Sem título', 34);
        const count = (p.specs || []).length;
        const selected = !onLanding && p.id === state.activeId ? 'selected' : '';
        return `<option value="${esc(p.id)}" ${selected}>${esc(title)} (${count} specs)</option>`;
      })
      .join('');

    sel.innerHTML =
      placeholderOpt +
      projectOpts +
      `<option value="__home__">📁 Ver todos os projetos...</option>` +
      `<option value="__new__">＋ Criar novo projeto...</option>`;
  }

  function renderLandingProjects() {
    const section = document.getElementById('landingProjectsSection');
    const grid = document.getElementById('landingProjectsGrid');
    const countEl = document.getElementById('landingProjectsCount');
    if (!section || !grid) return;

    if (!state.projects.length) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    const q = state.projectSearchLanding.trim().toLowerCase();
    const filtered = state.projects.filter(p => {
      if (!q) return true;
      const hay = `${p.metadata?.titulo || ''} ${p.sourceName || ''} ${p.metadata?.orgao || ''} ${p.metadata?.processo || ''} ${p.sourceFormat || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (countEl) {
      countEl.textContent = `${state.projects.length} ${state.projects.length === 1 ? 'projeto' : 'projetos'}`;
    }

    if (!filtered.length) {
      grid.innerHTML = `<div class="manual-preview-empty" style="grid-column:1/-1">Nenhum projeto encontrado para "${esc(state.projectSearchLanding)}".</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map(p => {
        const isActive = p.id === state.activeId;
        const title = p.metadata?.titulo || p.sourceName || 'Projeto sem nome';
        const date = p.updatedAt ? new Date(p.updatedAt).toLocaleString('pt-BR') : '';
        const role = getProjectRole(p);
        const allowEdit = canEditProject(p);
        const allowDelete = canDeleteProject(p);
        const storageBadge = p._cloudId
          ? `<span class="history-storage-pill cloud">☁ Nuvem</span>`
          : `<span class="history-storage-pill">Local</span>`;

        return `<div class="project-card ${isActive ? 'active' : ''}">
          <div class="project-card-top">
            <div class="project-card-name" data-open-project="${esc(p.id)}">${esc(title)}</div>
            <div class="project-card-actions">
              <button class="icon-btn" data-perms-project="${esc(p.id)}" title="Proprietário e permissões">👥</button>
              ${allowEdit ? `<button class="icon-btn" data-rename-project="${esc(p.id)}" title="Renomear projeto">✎</button>` : ''}
              ${allowDelete ? `<button class="icon-btn danger" data-remove-project="${esc(p.id)}" title="Excluir projeto">✕</button>` : ''}
            </div>
          </div>
          <div class="project-card-meta">
            <span class="doc-pill-format">${esc(p.sourceFormat || 'TR')}</span>
            <span>${(p.items || []).length} itens • ${(p.specs || []).length} specs</span>
            ${roleBadgeHtml(role)}
            ${storageBadge}
          </div>
          <div class="project-card-footer">
            <span>${date}</span>
            <button class="btn btn-ghost btn-xs" data-open-project="${esc(p.id)}">Abrir →</button>
          </div>
        </div>`;
      })
      .join('');
  }

  function applyWorkspacePermissions(project) {
    if (!project) return;
    const role = getProjectRole(project);
    const editable = canEditProject(project);
    const ws = document.getElementById('workspaceView');
    if (ws) ws.classList.toggle('workspace-readonly', !editable);

    const banner = document.getElementById('readOnlyBanner');
    if (banner) banner.hidden = editable;

    const roleBadge = document.getElementById('docRoleBadge');
    if (roleBadge) {
      roleBadge.hidden = false;
      roleBadge.textContent = role === 'viewer' ? 'Visualização' : getRoleLabel(role);
      roleBadge.className = `role-badge role-${role}`;
    }

    const titleInput = document.getElementById('docTitleInput');
    if (titleInput) titleInput.disabled = !editable;
    const editIcon = document.getElementById('docTitleEditIcon');
    if (editIcon) editIcon.style.display = editable ? '' : 'none';

    const btnUndo = document.getElementById('btnUndo');
    const btnRedo = document.getElementById('btnRedo');
    if (btnUndo) btnUndo.hidden = !editable;
    if (btnRedo) btnRedo.hidden = !editable;

    document.querySelectorAll('#metaBar input, #metaBar textarea').forEach(el => {
      el.disabled = !editable;
    });

    [
      'btnBulkAttend',
      'btnOpenManualTab',
      'btnAddSpec',
      'btnAddItem',
      'btnResetSectionsDefault',
      'wsManualTargetItem',
      'wsManualCrit',
      'wsManualNewItemName',
      'wsManualTextarea',
      'wsManualStripBullets',
      'btnWsClearManual'
    ].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = !editable;
    });

    const btnAddManual = document.getElementById('btnWsAddManualSpecs');
    if (btnAddManual && !editable) btnAddManual.disabled = true;

    const btnAddSel = document.getElementById('btnAddSelection');
    if (btnAddSel && !editable) btnAddSel.disabled = true;
  }

  function renderWorkspace() {
    const project = getActiveProject();
    if (!project) {
      showLanding();
      return;
    }

    // Header pill (editable project name)
    document.getElementById('docFormatBadge').textContent = project.sourceFormat || 'TR';
    const titleInput = document.getElementById('docTitleInput');
    if (titleInput) {
      titleInput.value = project.metadata?.titulo || project.sourceName || 'Projeto sem nome';
    }

    // Metadata inputs
    document.querySelectorAll('[data-meta]').forEach(el => {
      const key = el.dataset.meta;
      el.value = project.metadata?.[key] || '';
    });

    renderProjectSelector();

    // KPIs, Edital Scope Banner & Tab Badges
    renderKpis(project);
    renderScopeBanner(project);
    populateFilterDropdowns(project);
    renderSpecsTable(project);
    renderItemsTable(project);

    if (state.activeTab === 'manual') renderManualTab();
    if (state.activeTab === 'sections') renderSectionsView();
    if (state.activeTab === 'split') renderSplitView();
    if (state.activeTab === 'summary') renderSummaryView();

    applyWorkspacePermissions(project);
  }

  function renderKpis(project) {
    const items = project.items || [];
    const specs = project.specs || [];

    const lotesSet = new Set(items.map(i => i.lote || '1'));
    const totalValor = items.reduce((s, i) => s + (Number(i.valorTotal) || 0), 0);
    const totalQty = items.reduce((s, i) => s + (Number(i.quantidade) || 0), 0);
    const mandatoryCount = specs.filter(s => s.criticidade === 'Obrigatório' || s.criticidade === 'Mínimo').length;

    const normsSet = new Set();
    specs.forEach(sp => (sp.normas || []).forEach(n => normsSet.add(n)));
    items.forEach(it => (it.normas || []).forEach(n => normsSet.add(n)));
    const normsArr = Array.from(normsSet);

    const attended = specs.filter(s => s.conformidade === 'Atende').length;
    const pct = specs.length ? Math.round((attended / specs.length) * 100) : 0;

    document.getElementById('kpiItems').textContent = items.length;
    document.getElementById('kpiLotes').textContent = `${lotesSet.size} ${lotesSet.size === 1 ? 'lote' : 'lotes'}`;

    document.getElementById('kpiSpecs').textContent = specs.length;
    document.getElementById('kpiMandatory').textContent = `${mandatoryCount} obrigatórias / mínimas`;

    document.getElementById('kpiTotalValue').textContent = formatBrl(totalValor);
    document.getElementById('kpiTotalQty').textContent = `${totalQty.toLocaleString('pt-BR')} unidades totais`;

    document.getElementById('kpiNorms').textContent = normsArr.length;
    document.getElementById('kpiNormsPreview').textContent = normsArr.length
      ? normsArr.slice(0, 4).join(', ')
      : 'Nenhuma norma detectada';

    document.getElementById('kpiCompliancePct').textContent = `${pct}%`;
    document.getElementById('kpiComplianceText').textContent = `${attended}/${specs.length} atendem`;
    document.getElementById('kpiComplianceBar').style.width = `${pct}%`;

    document.getElementById('badgeSpecsCount').textContent = specs.length;
    document.getElementById('badgeItemsCount').textContent = items.length;
    const secs = project.sections || [];
    const incSecs = secs.filter(s => s.included).length;
    document.getElementById('badgeSectionsCount').textContent = secs.length > 1 ? `${incSecs}/${secs.length}` : secs.length || 1;
  }

  function renderScopeBanner(project) {
    const banner = document.getElementById('scopeBanner');
    const textEl = document.getElementById('scopeBannerText');
    const sections = project.sections || [];

    if (sections.length <= 1) {
      banner.hidden = true;
      return;
    }

    const included = sections.filter(s => s.included);
    const excluded = sections.filter(s => !s.included);
    const incNames = included.map(s => s.shortLabel).join(' + ') || 'Nenhuma';
    const excNames = Array.from(new Set(excluded.map(s => s.shortLabel))).join(', ');

    textEl.innerHTML =
      `<strong>Edital segmentado (${sections.length} seções):</strong> extraindo especificações técnicas somente de ` +
      `<strong>${included.length} ${included.length === 1 ? 'seção' : 'seções'}</strong> (${esc(incNames)}).` +
      (excluded.length
        ? ` <span style="color:var(--text-secondary)">Ignoradas (${excluded.length}): ${esc(excNames)}.</span>`
        : '');
    banner.hidden = false;
  }

  function renderSectionsView() {
    const project = getActiveProject();
    if (!project) return;
    const sections = project.sections || [];
    const listEl = document.getElementById('sectionsList');

    if (!sections.length) {
      listEl.innerHTML = `<div class="card"><p class="card-desc">Nenhuma seção segmentada disponível para este projeto.</p></div>`;
      return;
    }

    const typeEntries = Object.entries(window.TRParser.SECTION_META);
    const editable = canEditProject(project);
    const disAttr = editable ? '' : 'disabled';

    listEl.innerHTML = sections
      .map(sec => {
        const stateCls = sec.included ? 'included' : 'excluded';
        const statsText = sec.included
          ? `${sec.extractedItems || 0} ${sec.extractedItems === 1 ? 'item' : 'itens'} • ${sec.extractedSpecs || 0} especificações extraídas`
          : 'Ignorada na extração técnica';
        return `<div class="section-card ${stateCls}" data-section-id="${esc(sec.id)}">
          <div class="section-card-main">
            <div class="section-card-top">
              <span class="section-type-badge ${esc(sec.badgeClass || 'sec-outros')}">${esc(sec.typeLabel)}</span>
              <span class="section-card-title">${esc(sec.title)}</span>
            </div>
            <div class="section-card-meta">
              Linhas ${sec.startLine}–${sec.endLine} (${sec.lineCount} linhas) • <strong>${statsText}</strong>
            </div>
            <div class="section-card-preview">${esc(sec.preview || '—')}</div>
          </div>
          <div class="section-card-controls">
            <label class="section-toggle-label ${sec.included ? 'active' : ''}">
              <input type="checkbox" data-toggle-section="${esc(sec.id)}" ${sec.included ? 'checked' : ''} ${disAttr} />
              <span>${sec.included ? 'Extraída na planilha' : 'Ignorada'}</span>
            </label>
            <div style="display:flex;gap:6px;align-items:center">
              <select class="select-xs" data-reclassify-section="${esc(sec.id)}" title="Alterar classificação da seção" ${disAttr}>
                ${typeEntries.map(([k, m]) => `<option value="${k}" ${sec.type === k ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
              </select>
              <button class="btn btn-ghost btn-xs" data-goto-section-line="${sec.startLine}" title="Ver no documento">Ver ↗</button>
            </div>
          </div>
        </div>`;
      })
      .join('');
  }

  function reprocessWithSections(updatedSections) {
    if (!canEditActive(true)) return;
    const p = getActiveProject();
    if (!p) return;
    pushUndoSnapshot();
    const reparsed = window.TRParser.parse(p.rawText || '', {
      fileName: p.sourceName,
      format: p.sourceFormat,
      customSections: updatedSections
    });
    p.sections = reparsed.sections;
    p.items = reparsed.items;
    p.specs = reparsed.specs;
    p.lineHighlights = reparsed.lineHighlights;
    p.metadata = { ...p.metadata, objeto: reparsed.metadata.objeto, prazoGlobal: reparsed.metadata.prazoGlobal };
    p.updatedAt = new Date().toISOString();
    persistProjects();
    renderWorkspace();
    const incCount = p.sections.filter(s => s.included).length;
    toast(`Reprocessado: ${p.items.length} itens e ${p.specs.length} especificações (${incCount} seções ativas).`, 'success');
  }

  function populateFilterDropdowns(project) {
    // Specs Item Filter
    const itemRefs = Array.from(new Set(project.specs.map(s => s.itemRef)));
    const filterSpecItem = document.getElementById('filterSpecItem');
    filterSpecItem.innerHTML =
      `<option value="">Todos os itens (${itemRefs.length})</option>` +
      itemRefs.map(ref => `<option value="${esc(ref)}" ${state.filters.specsItem === ref ? 'selected' : ''}>${esc(ref)}</option>`).join('');

    // Specs Section Origin Filter
    const secTitles = Array.from(new Set(project.specs.map(s => s.sectionTitle || 'Termo de Referência')));
    const filterSpecSection = document.getElementById('filterSpecSection');
    if (secTitles.length > 1) {
      filterSpecSection.hidden = false;
      filterSpecSection.innerHTML =
        `<option value="">Todas seções (${secTitles.length})</option>` +
        secTitles.map(st => `<option value="${esc(st)}" ${state.filters.specsSection === st ? 'selected' : ''}>${esc(st)}</option>`).join('');
    } else {
      filterSpecSection.hidden = true;
      state.filters.specsSection = '';
    }

    // Items Lote Filter
    const lotes = Array.from(new Set(project.items.map(i => i.lote || '1')));
    const filterItemLote = document.getElementById('filterItemLote');
    filterItemLote.innerHTML =
      `<option value="">Todos os lotes</option>` +
      lotes.map(l => `<option value="${esc(l)}" ${state.filters.itemsLote === l ? 'selected' : ''}>Lote ${esc(l)}</option>`).join('');

    // Items Category Filter
    const cats = Array.from(new Set(project.items.map(i => i.categoria || 'Outros')));
    const filterItemCat = document.getElementById('filterItemCat');
    filterItemCat.innerHTML =
      `<option value="">Todas categorias</option>` +
      cats.map(c => `<option value="${esc(c)}" ${state.filters.itemsCat === c ? 'selected' : ''}>${esc(c)}</option>`).join('');

    // Split Target Item Select
    const splitTarget = document.getElementById('splitTargetItem');
    splitTarget.innerHTML =
      project.items.map(it => `<option value="${esc(it.id)}">Item ${esc(it.item)} — ${esc(truncate(it.descricao, 28))}</option>`).join('') +
      `<option value="">Geral (TR)</option>`;

    // Workspace Manual Tab Target Item Select
    populateManualTargetItems(project);
  }

  function populateManualTargetItems(project) {
    const sel = document.getElementById('wsManualTargetItem');
    if (!sel || !project) return;
    const prev = sel.value;
    const items = project.items || [];
    const optionsHtml =
      items
        .map(it => `<option value="${esc(it.id)}">Item ${esc(it.item)} — ${esc(truncate(it.descricao, 42))}</option>`)
        .join('') +
      `<option value="">Geral (TR) — Sem vínculo a item específico</option>` +
      `<option value="__new__">+ Criar novo item agora...</option>`;

    sel.innerHTML = optionsHtml;

    if (prev && Array.from(sel.options).some(o => o.value === prev)) {
      sel.value = prev;
    } else if (state.filters.specsItem) {
      const matched = items.find(it => `Item ${it.item}` === state.filters.specsItem);
      sel.value = matched ? matched.id : items[0]?.id || '';
    } else {
      sel.value = items[0]?.id || '';
    }

    const wrap = document.getElementById('wsManualNewItemWrap');
    if (wrap) wrap.hidden = sel.value !== '__new__';
  }

  function countNonEmptyLines(text) {
    return String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter(l => l.trim().length > 0).length;
  }

  function formatSpecCountLabel(n) {
    return `${n} ${n === 1 ? 'especificação' : 'especificações'}`;
  }

  function updateManualCounters() {
    const landingTa = document.getElementById('manualTextarea');
    const landingCount = document.getElementById('landingManualCount');
    if (landingTa && landingCount) {
      landingCount.textContent = formatSpecCountLabel(countNonEmptyLines(landingTa.value));
    }

    const modalTa = document.getElementById('modalManualTextarea');
    const modalCount = document.getElementById('modalManualCount');
    if (modalTa && modalCount) {
      modalCount.textContent = formatSpecCountLabel(countNonEmptyLines(modalTa.value));
    }
  }

  function renderManualTab() {
    const project = getActiveProject();
    if (!project) return;
    populateManualTargetItems(project);
    renderManualPreview();
  }

  function renderManualPreview() {
    const project = getActiveProject();
    const ta = document.getElementById('wsManualTextarea');
    const countEl = document.getElementById('wsManualCount');
    const badgeEl = document.getElementById('wsManualPreviewBadge');
    const listEl = document.getElementById('wsManualPreviewList');
    const btnAdd = document.getElementById('btnWsAddManualSpecs');
    const btnLabel = document.getElementById('btnWsAddManualLabel');
    if (!ta || !listEl) return;

    const defaultCriticality = document.getElementById('wsManualCrit')?.value || '';
    const stripBullets = document.getElementById('wsManualStripBullets')?.checked !== false;
    const targetVal = document.getElementById('wsManualTargetItem')?.value || '';
    let targetItem = null;
    if (targetVal && targetVal !== '__new__' && project) {
      targetItem = (project.items || []).find(it => it.id === targetVal) || null;
    }

    const parsed = window.TRParser.parseManualSpecs(ta.value, {
      itemObj: targetItem,
      defaultCriticality,
      stripBullets,
      sectionTitle: 'Lista Manual'
    });

    const n = parsed.length;
    if (countEl) countEl.textContent = formatSpecCountLabel(n);
    if (badgeEl) badgeEl.textContent = `${n} ${n === 1 ? 'linha' : 'linhas'}`;
    if (btnAdd) btnAdd.disabled = n === 0;
    if (btnLabel) {
      btnLabel.textContent =
        n > 0
          ? `Adicionar ${n} ${n === 1 ? 'Especificação' : 'Especificações'} à Planilha`
          : 'Adicionar à Planilha';
    }

    if (!n) {
      listEl.innerHTML = `<div class="manual-preview-empty">
        Digite ou cole suas especificações técnicas ao lado.<br />
        Cada linha preenchida aparecerá aqui como uma especificação pronta para ser adicionada à planilha.
      </div>`;
      return;
    }

    const maxPreview = 150;
    const visible = parsed.slice(0, maxPreview);
    const cardsHtml = visible
      .map((sp, idx) => {
        const critClass = critCssClass(sp.criticidade);
        const metricsTags = sp.metrica
          ? sp.metrica.split(';').map(m => `<span class="tag-metric">${esc(m.trim())}</span>`).join('')
          : '';
        const normsTags = (sp.normas || []).map(nm => `<span class="tag-norm">${esc(nm)}</span>`).join('');
        const tagsRow = metricsTags || normsTags ? `<div class="manual-preview-tags">${metricsTags}${normsTags}</div>` : '';

        return `<div class="manual-preview-item">
          <div class="manual-preview-top">
            <span class="manual-preview-param"><span class="manual-preview-idx">#${idx + 1}</span>${esc(sp.parametro)}</span>
            <span class="pill-select ${critClass}" style="width:auto;padding:2px 7px;font-size:10.5px">${esc(sp.criticidade)}</span>
          </div>
          <div class="manual-preview-body">${esc(sp.especificacao)}</div>
          ${tagsRow}
        </div>`;
      })
      .join('');

    const overflowHtml =
      n > maxPreview
        ? `<div class="manual-preview-empty">… e mais ${n - maxPreview} especificações (todas serão adicionadas à planilha).</div>`
        : '';

    listEl.innerHTML = cardsHtml + overflowHtml;
  }

  function addManualSpecsToActiveProject() {
    if (!canEditActive(true)) return;
    const p = getActiveProject();
    if (!p) return;

    const ta = document.getElementById('wsManualTextarea');
    const raw = (ta?.value || '').trim();
    if (!raw) {
      toast('Digite pelo menos uma especificação técnica (uma por linha).', 'error');
      return;
    }

    const targetSelect = document.getElementById('wsManualTargetItem');
    const targetVal = targetSelect?.value || '';
    const newItemInput = document.getElementById('wsManualNewItemName');
    const defaultCriticality = document.getElementById('wsManualCrit')?.value || '';
    const stripBullets = document.getElementById('wsManualStripBullets')?.checked !== false;
    const goToSpecs = document.getElementById('wsManualGoToSpecs')?.checked !== false;

    let targetItem = null;
    let createdNewItem = false;

    if (targetVal === '__new__') {
      const desc = (newItemInput?.value || '').trim();
      if (!desc) {
        toast('Informe a descrição do novo item para vincular as especificações.', 'error');
        newItemInput?.focus();
        return;
      }
      createdNewItem = true;
    } else if (targetVal) {
      targetItem = (p.items || []).find(it => it.id === targetVal) || null;
    }

    pushUndoSnapshot();

    if (createdNewItem) {
      const desc = newItemInput.value.trim();
      const nextNum = String((p.items || []).length + 1);
      targetItem = {
        id: window.TRParser.nextId('item'),
        lote: '1',
        item: nextNum,
        catmat: '',
        descricao: desc,
        categoria: window.TRParser.classifyCategory(desc),
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 0,
        valorTotal: 0,
        garantia: '',
        prazo: p.metadata?.prazoGlobal || '',
        normas: [],
        resumoSpecs: '',
        status: 'Pendente',
        observacao: '',
        sourceLine: null,
        sectionId: null,
        sectionTitle: 'Lista Manual'
      };
      p.items.push(targetItem);
    }

    const newSpecs = window.TRParser.parseManualSpecs(raw, {
      itemObj: targetItem,
      defaultCriticality,
      stripBullets,
      sectionTitle: 'Lista Manual'
    });

    if (!newSpecs.length) {
      toast('Nenhuma especificação válida encontrada.', 'error');
      return;
    }

    p.specs.push(...newSpecs);

    if (targetItem) {
      const itemSpecs = p.specs.filter(s => s.itemId === targetItem.id);
      const normsSet = new Set(targetItem.normas || []);
      newSpecs.forEach(s => (s.normas || []).forEach(n => normsSet.add(n)));
      targetItem.normas = Array.from(normsSet);
      if (targetItem.categoria === 'Outros') {
        const combined = [targetItem.descricao, ...itemSpecs.map(s => `${s.parametro} ${s.especificacao}`)].join(' ');
        targetItem.categoria = window.TRParser.classifyCategory(combined);
      }
      targetItem.resumoSpecs = itemSpecs
        .slice(0, 4)
        .map(s => `${s.parametro}: ${truncate(s.especificacao, 68)}`)
        .join(' | ');
    }

    // Clear editor & reset new-item field
    ta.value = '';
    if (createdNewItem && newItemInput) {
      newItemInput.value = '';
    }

    // Ensure active filter won't hide newly added specs if switching to specs tab
    const addedRef = targetItem ? `Item ${targetItem.item}` : 'Geral (TR)';
    if (state.filters.specsItem && state.filters.specsItem !== addedRef) {
      state.filters.specsItem = '';
    }

    p.updatedAt = new Date().toISOString();
    persistProjects();
    renderWorkspace();

    if (createdNewItem && targetSelect && targetItem) {
      targetSelect.value = targetItem.id;
      const wrap = document.getElementById('wsManualNewItemWrap');
      if (wrap) wrap.hidden = true;
    }

    renderManualPreview();

    if (goToSpecs) {
      setActiveTab('specs');
    }

    toast(
      `${newSpecs.length} ${newSpecs.length === 1 ? 'especificação adicionada' : 'especificações adicionadas'} em ${addedRef}!`,
      'success'
    );
  }

  function getFilteredSpecs(project) {
    const q = state.filters.specsSearch.trim().toLowerCase();
    let list = (project.specs || []).filter(sp => {
      if (state.filters.specsItem && sp.itemRef !== state.filters.specsItem) return false;
      if (state.filters.specsSection && (sp.sectionTitle || 'Termo de Referência') !== state.filters.specsSection) return false;
      if (state.filters.specsCrit && sp.criticidade !== state.filters.specsCrit) return false;
      if (state.filters.specsComp && sp.conformidade !== state.filters.specsComp) return false;
      if (q) {
        const hay = `${sp.itemRef} ${sp.sectionTitle || ''} ${sp.itemDescricao} ${sp.parametro} ${sp.especificacao} ${sp.metrica} ${(sp.normas || []).join(' ')} ${sp.observacao}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sort.specsKey) {
      const k = state.sort.specsKey;
      const dir = state.sort.specsDir;
      list = [...list].sort((a, b) => String(a[k] || '').localeCompare(String(b[k] || ''), 'pt-BR', { numeric: true }) * dir);
    }
    return list;
  }

  function renderSpecsTable(project) {
    const tbody = document.getElementById('specsTableBody');
    const filtered = getFilteredSpecs(project);

    const hasFilters = Boolean(
      state.filters.specsSearch || state.filters.specsItem || state.filters.specsSection || state.filters.specsCrit || state.filters.specsComp
    );
    document.getElementById('btnClearSpecFilters').hidden = !hasFilters;
    const multiSectionSpecs = new Set((project.specs || []).map(s => s.sectionTitle || 'Termo de Referência')).size > 1;

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="10" class="empty-table-cell">Nenhuma especificação encontrada com os filtros atuais.</td></tr>`;
      return;
    }

    const editable = canEditProject(project);
    const disAttr = editable ? '' : 'disabled';

    tbody.innerHTML = filtered
      .map((sp, idx) => {
        const critClass = critCssClass(sp.criticidade);
        const compClass = compCssClass(sp.conformidade);
        const normsHtml = (sp.normas || []).length
          ? `<div class="tag-list">${sp.normas.map(n => `<span class="tag-norm">${esc(n)}</span>`).join('')}</div>`
          : `<span style="color:var(--text-muted);font-size:11.5px">—</span>`;
        const metricsHtml = sp.metrica
          ? `<div class="tag-list">${sp.metrica.split(';').map(m => `<span class="tag-metric">${esc(m.trim())}</span>`).join('')}</div>`
          : `<span style="color:var(--text-muted);font-size:11.5px">—</span>`;

        return `<tr data-spec-id="${esc(sp.id)}">
          <td class="col-num">${idx + 1}</td>
          <td>
            <span class="item-ref-badge" data-jump-item="${esc(sp.itemRef)}" title="${esc(sp.itemDescricao)}">${esc(sp.itemRef)}</span>
            ${multiSectionSpecs ? `<span class="section-origin-tag">${esc(sp.sectionTitle || 'TR')}</span>` : ''}
          </td>
          <td>
            <input class="cell-input" data-spec-field="parametro" value="${esc(sp.parametro)}" ${disAttr} />
          </td>
          <td>
            <textarea class="cell-textarea" data-spec-field="especificacao" rows="2" ${disAttr}>${esc(sp.especificacao)}</textarea>
          </td>
          <td>
            <select class="pill-select ${critClass}" data-spec-field="criticidade" ${disAttr}>
              ${CRITICALITIES.map(c => `<option value="${c}" ${sp.criticidade === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </td>
          <td>${metricsHtml}</td>
          <td>${normsHtml}</td>
          <td>
            <select class="pill-select ${compClass}" data-spec-field="conformidade" ${disAttr}>
              ${COMPLIANCES.map(c => `<option value="${c}" ${sp.conformidade === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </td>
          <td>
            <input class="cell-input" data-spec-field="observacao" value="${esc(sp.observacao)}" placeholder="Marca / evidência..." ${disAttr} />
          </td>
          <td class="col-act">
            ${sp.sourceLine ? `<button class="icon-btn" data-goto-line="${sp.sourceLine}" title="Ver linha ${sp.sourceLine} no TR">↗</button>` : ''}
            ${editable ? `<button class="icon-btn danger" data-delete-spec="${esc(sp.id)}" title="Remover especificação">✕</button>` : ''}
          </td>
        </tr>`;
      })
      .join('');
  }

  function renderItemsTable(project) {
    const tbody = document.getElementById('itemsTableBody');
    const tfoot = document.getElementById('itemsTableFoot');
    const q = state.filters.itemsSearch.trim().toLowerCase();

    const filtered = (project.items || []).filter(it => {
      if (state.filters.itemsLote && String(it.lote) !== state.filters.itemsLote) return false;
      if (state.filters.itemsCat && it.categoria !== state.filters.itemsCat) return false;
      if (q) {
        const hay = `${it.lote} ${it.item} ${it.catmat} ${it.descricao} ${it.categoria} ${it.garantia} ${(it.normas || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="14" class="empty-table-cell">Nenhum item encontrado.</td></tr>`;
      tfoot.innerHTML = '';
      return;
    }

    const editable = canEditProject(project);
    const disAttr = editable ? '' : 'disabled';

    tbody.innerHTML = filtered
      .map(it => {
        const specCount = project.specs.filter(s => s.itemId === it.id || s.itemRef === `Item ${it.item}`).length;
        const statusClass = compCssClass(it.status);

        return `<tr data-item-id="${esc(it.id)}">
          <td><input class="cell-input cell-num" data-item-field="lote" value="${esc(it.lote)}" ${disAttr} /></td>
          <td><input class="cell-input cell-num" data-item-field="item" value="${esc(it.item)}" ${disAttr} /></td>
          <td><input class="cell-input mono" data-item-field="catmat" value="${esc(it.catmat)}" placeholder="—" ${disAttr} /></td>
          <td><textarea class="cell-textarea" data-item-field="descricao" rows="2" ${disAttr}>${esc(it.descricao)}</textarea></td>
          <td>
            <select class="cell-select" data-item-field="categoria" ${disAttr}>
              ${CATEGORIES.map(c => `<option value="${c}" ${it.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </td>
          <td><input class="cell-input" data-item-field="unidade" value="${esc(it.unidade)}" ${disAttr} /></td>
          <td><input class="cell-input cell-num" type="number" min="0" step="any" data-item-field="quantidade" value="${it.quantidade}" ${disAttr} /></td>
          <td><input class="cell-input cell-num" type="number" min="0" step="0.01" data-item-field="valorUnitario" value="${it.valorUnitario}" ${disAttr} /></td>
          <td class="cell-num mono" style="padding-top:10px;font-weight:600">${formatBrl(it.valorTotal)}</td>
          <td><input class="cell-input" data-item-field="garantia" value="${esc(it.garantia)}" placeholder="—" ${disAttr} /></td>
          <td><input class="cell-input" data-item-field="prazo" value="${esc(it.prazo)}" placeholder="—" ${disAttr} /></td>
          <td class="col-specs-link">
            <button class="specs-count-btn" data-filter-by-item="Item ${esc(it.item)}" title="Filtrar especificações deste item">
              ${specCount} req.
            </button>
          </td>
          <td>
            <select class="pill-select ${statusClass}" data-item-field="status" ${disAttr}>
              ${COMPLIANCES.map(c => `<option value="${c}" ${it.status === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </td>
          <td class="col-act">
            ${editable ? `<button class="icon-btn" data-dup-item="${esc(it.id)}" title="Duplicar item">⧉</button><button class="icon-btn danger" data-delete-item="${esc(it.id)}" title="Remover item">✕</button>` : '<span style="color:var(--text-muted);font-size:11px">—</span>'}
          </td>
        </tr>`;
      })
      .join('');

    const sumQty = filtered.reduce((acc, i) => acc + (Number(i.quantidade) || 0), 0);
    const sumVal = filtered.reduce((acc, i) => acc + (Number(i.valorTotal) || 0), 0);

    tfoot.innerHTML = `<tr>
      <td colspan="6">TOTAIS (${filtered.length} ${filtered.length === 1 ? 'item' : 'itens'})</td>
      <td class="cell-num mono">${sumQty.toLocaleString('pt-BR')}</td>
      <td></td>
      <td class="cell-num mono">${formatBrl(sumVal)}</td>
      <td colspan="5"></td>
    </tr>`;
  }

  function renderSplitView() {
    const project = getActiveProject();
    if (!project) return;

    const viewer = document.getElementById('docViewer');
    const lines = (project.rawText || '').split('\n');
    const highlights = project.lineHighlights || {};
    const sectionsByStart = new Map();
    (project.sections || []).forEach(sec => sectionsByStart.set(sec.startLine, sec));

    viewer.innerHTML = lines
      .map((line, i) => {
        const ln = i + 1;
        const hl = highlights[ln];
        const cls = hl ? ` hl-${hl.type}` : '';
        const sec = sectionsByStart.get(ln);
        const dividerHtml =
          sec && (project.sections || []).length > 1
            ? `<div class="doc-section-divider ${sec.included ? 'included' : 'excluded'}">
                <span>${esc(sec.typeLabel)} — ${esc(sec.title)}</span>
                <span>${sec.included ? '✓ EXTRAÍDA' : 'IGNORADA'}</span>
              </div>`
            : '';
        return `${dividerHtml}<div class="doc-line${cls}" id="docLine_${ln}" data-line="${ln}">
          <span class="doc-line-num">${ln}</span>
          <span class="doc-line-text">${esc(line) || ' '}</span>
        </div>`;
      })
      .join('');

    const listEl = document.getElementById('splitSpecsList');
    document.getElementById('splitSpecCount').textContent = project.specs.length;

    listEl.innerHTML = project.specs
      .map(
        sp => `<div class="split-spec-card" data-split-line="${sp.sourceLine || ''}">
          <div class="split-spec-top">
            <span class="split-spec-param">${esc(sp.itemRef)} • ${esc(sp.parametro)}</span>
            <span class="pill-select ${critCssClass(sp.criticidade)}" style="width:auto;padding:2px 7px;font-size:10.5px">${esc(sp.criticidade)}</span>
          </div>
          <div class="split-spec-body">${esc(sp.especificacao)}</div>
        </div>`
      )
      .join('');
  }

  function renderSummaryView() {
    const project = getActiveProject();
    if (!project) return;

    const specs = project.specs || [];
    const items = project.items || [];

    // 1. Criticality bar chart
    renderBarChart(
      'chartCriticality',
      CRITICALITIES.map(c => ({
        label: c,
        count: specs.filter(s => s.criticidade === c).length,
        color:
          c === 'Obrigatório'
            ? 'var(--danger)'
            : c === 'Mínimo'
              ? 'var(--info)'
              : c === 'Restrição'
                ? 'var(--purple)'
                : 'var(--text-muted)'
      })),
      specs.length
    );

    // 2. Compliance bar chart
    renderBarChart(
      'chartCompliance',
      COMPLIANCES.map(c => ({
        label: c,
        count: specs.filter(s => s.conformidade === c).length,
        color:
          c === 'Atende'
            ? 'var(--success)'
            : c === 'Parcial'
              ? 'var(--warning)'
              : c === 'Não Atende'
                ? 'var(--danger)'
                : c === 'Dúvida'
                  ? 'var(--purple)'
                  : 'var(--text-muted)'
      })),
      specs.length
    );

    // 3. Categories bar chart
    const catCounts = new Map();
    items.forEach(it => {
      const k = it.categoria || 'Outros';
      catCounts.set(k, (catCounts.get(k) || 0) + 1);
    });
    renderBarChart(
      'chartCategories',
      Array.from(catCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([label, count]) => ({ label, count, color: 'var(--brand)' })),
      items.length
    );

    // 4. Norms Matrix
    const normMap = new Map();
    specs.forEach(sp => {
      (sp.normas || []).forEach(n => {
        if (!normMap.has(n)) normMap.set(n, { count: 0, items: new Set() });
        const e = normMap.get(n);
        e.count++;
        e.items.add(sp.itemRef);
      });
    });

    const container = document.getElementById('normsMatrixContainer');
    const entries = Array.from(normMap.entries()).sort((a, b) => b[1].count - a[1].count);

    if (!entries.length) {
      container.innerHTML = `<p class="card-desc">Nenhuma norma técnica (ABNT, ISO, ANATEL, INMETRO, NR, etc.) foi detectada neste documento.</p>`;
      return;
    }

    container.innerHTML = `<div class="norms-grid">${entries
      .map(
        ([norm, info]) => `
        <div class="norm-card" data-filter-norm="${esc(norm)}">
          <div class="norm-card-head">
            <span class="norm-card-name">${esc(norm)}</span>
            <span class="badge-muted">${info.count}x</span>
          </div>
          <div class="norm-card-items">Exigida em: ${esc(Array.from(info.items).join(', '))}</div>
        </div>`
      )
      .join('')}</div>`;
  }

  function renderBarChart(containerId, rows, total) {
    const el = document.getElementById(containerId);
    const max = total || 1;
    el.innerHTML = rows
      .map(r => {
        const pct = Math.round((r.count / max) * 100);
        return `<div class="bar-row">
          <div class="bar-row-head">
            <span>${esc(r.label)}</span>
            <strong>${r.count} <span style="color:var(--text-muted);font-weight:400">(${pct}%)</span></strong>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${r.color}"></div>
          </div>
        </div>`;
      })
      .join('');
  }

  function renderHistoryDrawer() {
    const container = document.getElementById('historyList');
    const syncInfo = window.TRStorage ? window.TRStorage.getSyncState() : { user: null, status: 'local' };
    const bannerHtml = syncInfo.user
      ? `<div class="history-sync-banner">
          <span>☁ <strong>${esc(syncInfo.user.email)}</strong></span>
          <button class="btn btn-ghost btn-xs" id="btnDrawerSyncNow">Sincronizar</button>
        </div>`
      : `<div class="history-sync-banner">
          <span>Salvando localmente no navegador</span>
          <button class="btn btn-secondary btn-xs" id="btnDrawerConnectCloud">Conectar Nuvem</button>
        </div>`;

    if (!state.projects.length) {
      container.innerHTML =
        bannerHtml +
        `<p class="card-desc">Nenhum projeto salvo ainda. Crie um novo projeto, importe um arquivo ou use a Lista Manual.</p>`;
      return;
    }

    const q = state.projectSearchDrawer.trim().toLowerCase();
    const filtered = state.projects.filter(p => {
      if (!q) return true;
      const hay = `${p.metadata?.titulo || ''} ${p.sourceName || ''} ${p.metadata?.orgao || ''} ${p.metadata?.processo || ''} ${p.sourceFormat || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      container.innerHTML =
        bannerHtml +
        `<p class="card-desc">Nenhum projeto encontrado para "${esc(state.projectSearchDrawer)}".</p>`;
      return;
    }

    container.innerHTML =
      bannerHtml +
      filtered
        .map(p => {
          const isActive = p.id === state.activeId;
          const date = p.updatedAt ? new Date(p.updatedAt).toLocaleString('pt-BR') : '';
          const role = getProjectRole(p);
          const allowEdit = canEditProject(p);
          const allowDelete = canDeleteProject(p);
          const storageBadge = p._cloudId
            ? `<span class="history-storage-pill cloud">☁ Nuvem</span>`
            : `<span class="history-storage-pill">Local</span>`;
          return `<div class="history-item ${isActive ? 'active' : ''}">
          <div class="history-item-head">
            <div class="history-item-title" data-open-project="${esc(p.id)}">${esc(p.metadata?.titulo || p.sourceName)}</div>
            <div class="history-item-actions">
              <button class="icon-btn" data-perms-project="${esc(p.id)}" title="Proprietário e permissões">👥</button>
              ${allowEdit ? `<button class="icon-btn" data-rename-project="${esc(p.id)}" title="Renomear projeto">✎</button>` : ''}
              ${allowDelete ? `<button class="icon-btn danger" data-remove-project="${esc(p.id)}" title="Excluir projeto">✕</button>` : ''}
            </div>
          </div>
          <div class="history-item-meta">
            ${(p.items || []).length} itens • ${(p.specs || []).length} especificações • ${esc(p.sourceFormat || 'TR')} ${roleBadgeHtml(role)} ${storageBadge}
          </div>
          <div class="history-item-meta">${date}</div>
        </div>`;
        })
        .join('');
  }

  function updateSavedCount() {
    document.getElementById('savedCountChip').textContent = state.projects.length;
  }

  // ==================== EVENT BINDINGS ====================

  function bindEvents() {
    // Auth Gate (Login / Sign Up / Offline Local Mode)
    document.querySelectorAll('[data-gate-auth-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gateAuthMode = btn.dataset.gateAuthTab;
        document.querySelectorAll('[data-gate-auth-tab]').forEach(b => b.classList.toggle('active', b === btn));
        const submitBtn = document.getElementById('btnGateSubmit');
        const pwd = document.getElementById('gatePassword');
        if (submitBtn) {
          submitBtn.textContent = state.gateAuthMode === 'signup' ? 'Criar Conta e Entrar' : 'Entrar no TRSheet';
        }
        if (pwd) {
          pwd.setAttribute('autocomplete', state.gateAuthMode === 'signup' ? 'new-password' : 'current-password');
        }
        showGateFeedback('');
      });
    });

    document.getElementById('gateAuthForm').addEventListener('submit', async e => {
      e.preventDefault();
      const email = document.getElementById('gateEmail').value.trim();
      const password = document.getElementById('gatePassword').value;
      const submitBtn = document.getElementById('btnGateSubmit');

      if (!email || !password) {
        showGateFeedback('Informe seu e-mail e senha para entrar.', 'error');
        return;
      }
      if (password.length < 6) {
        showGateFeedback('A senha precisa ter pelo menos 6 caracteres.', 'error');
        return;
      }

      const prevText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = state.gateAuthMode === 'signup' ? 'Criando conta...' : 'Entrando...';
      showGateFeedback('');

      try {
        if (state.gateAuthMode === 'signup') {
          const data = await window.TRStorage.signUp(email, password);
          if (data.session) {
            setLocalModeBypassed(false);
            document.getElementById('gatePassword').value = '';
            await runCloudSync();
            enterApp({ preferLanding: !state.activeId || state.projects.length > 1 });
            toast('Conta criada e conectada ao Supabase!', 'success');
          } else {
            showGateFeedback(
              'Conta criada! Verifique seu e-mail para confirmar o cadastro e depois faça login.',
              'success'
            );
          }
        } else {
          await window.TRStorage.signIn(email, password);
          setLocalModeBypassed(false);
          document.getElementById('gatePassword').value = '';
          await runCloudSync();
          enterApp({ preferLanding: !state.activeId || state.projects.length > 1 });
          toast('Login realizado com sucesso!', 'success');
        }
      } catch (err) {
        showGateFeedback(formatAuthError(err), 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = prevText;
        updateCloudUi();
      }
    });

    document.getElementById('btnGateContinueLocal').addEventListener('click', async () => {
      setLocalModeBypassed(true);
      // Security: filter out any owned projects from memory before entering anonymous mode
      state.projects = state.projects.filter(p => !p._ownerId);
      if (state.activeId && !state.projects.some(p => p.id === state.activeId)) {
        state.activeId = null;
      }
      updateSavedCount();
      enterApp({ preferLanding: true });
      await runCloudSync({ silent: true });
      toast('Acesso sem login ativo: exibindo apenas projetos sem proprietário.', 'info');
    });

    // Brand home button
    document.getElementById('btnGoHome').addEventListener('click', () => {
      showLanding();
    });

    // Topbar Project Switcher
    document.getElementById('projectSwitcher').addEventListener('change', e => {
      const val = e.target.value;
      if (!val) return;
      if (val === '__home__') {
        showLanding();
        return;
      }
      if (val === '__new__') {
        renderProjectSelector();
        openRenameModal('create');
        return;
      }
      selectProject(val);
    });

    // Topbar inline project rename
    const docTitleInput = document.getElementById('docTitleInput');
    docTitleInput.addEventListener('change', e => {
      if (!state.activeId) return;
      renameProject(state.activeId, e.target.value);
    });
    docTitleInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        docTitleInput.blur();
      }
    });

    // Landing "Meus Projetos" Hub
    document.getElementById('landingProjectsSearch').addEventListener('input', e => {
      state.projectSearchLanding = e.target.value;
      renderLandingProjects();
    });

    document.getElementById('btnNewBlankProject').addEventListener('click', () => {
      openRenameModal('create');
    });

    document.getElementById('landingProjectsGrid').addEventListener('click', e => {
      const permBtn = e.target.closest('[data-perms-project]');
      if (permBtn) {
        openPermissionsModal(permBtn.dataset.permsProject);
        return;
      }
      const renameBtn = e.target.closest('[data-rename-project]');
      if (renameBtn) {
        openRenameModal('rename', renameBtn.dataset.renameProject);
        return;
      }
      const delBtn = e.target.closest('[data-remove-project]');
      if (delBtn) {
        deleteProjectById(delBtn.dataset.removeProject);
        return;
      }
      const openBtn = e.target.closest('[data-open-project]');
      if (openBtn) {
        selectProject(openBtn.dataset.openProject);
      }
    });

    // Permissions & Ownership Modal events
    document.getElementById('btnProjectPermissions').addEventListener('click', () => {
      if (state.activeId) openPermissionsModal(state.activeId);
    });

    document.getElementById('btnReadOnlyViewPerms').addEventListener('click', () => {
      if (state.activeId) openPermissionsModal(state.activeId);
    });

    document.getElementById('permAddForm').addEventListener('submit', async e => {
      e.preventDefault();
      const proj = state.projects.find(p => p.id === state.permModalProjectId);
      if (!proj || !proj._cloudId) return;
      const emailInput = document.getElementById('permAddEmail');
      const roleSelect = document.getElementById('permAddRole');
      const btn = document.getElementById('btnPermAddMember');
      const email = (emailInput?.value || '').trim();
      const role = roleSelect?.value || 'viewer';

      if (!email) {
        showPermFeedback('Informe o e-mail do usuário.', 'error');
        emailInput?.focus();
        return;
      }

      btn.disabled = true;
      showPermFeedback('');
      try {
        const updated = await window.TRStorage.setProjectMember(proj._cloudId, email, role);
        state.permModalData = updated;
        renderPermissionsModalData(proj, updated);
        emailInput.value = '';
        showPermFeedback(`Permissão de ${role === 'editor' ? 'Editor' : 'Visualizador'} salva para ${email}.`, 'success');
      } catch (err) {
        showPermFeedback(err.message || 'Não foi possível conceder permissão.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('permMembersList').addEventListener('change', async e => {
      const email = e.target.dataset.permChangeRole;
      if (!email) return;
      const proj = state.projects.find(p => p.id === state.permModalProjectId);
      if (!proj || !proj._cloudId) return;
      const role = e.target.value;
      showPermFeedback('');
      try {
        const updated = await window.TRStorage.setProjectMember(proj._cloudId, email, role);
        state.permModalData = updated;
        renderPermissionsModalData(proj, updated);
        showPermFeedback(`Permissão de ${email} atualizada para ${role === 'editor' ? 'Editor' : 'Visualizador'}.`, 'success');
      } catch (err) {
        showPermFeedback(err.message || 'Erro ao alterar permissão.', 'error');
      }
    });

    document.getElementById('permMembersList').addEventListener('click', async e => {
      const remBtn = e.target.closest('[data-perm-remove-user]');
      if (!remBtn) return;
      const userId = remBtn.dataset.permRemoveUser;
      const proj = state.projects.find(p => p.id === state.permModalProjectId);
      if (!proj || !proj._cloudId) return;
      const currentUid = window.TRStorage?.getUser()?.id || null;
      const isSelf = currentUid && userId === currentUid;

      showPermFeedback('');
      try {
        if (isSelf) {
          await window.TRStorage.removeProjectMember(proj._cloudId, userId);
          closeModal('permissionsModal');
          state.projects = state.projects.filter(p => p.id !== proj.id);
          if (state.activeId === proj.id) state.activeId = state.projects[0]?.id || null;
          persistProjects({ skipCloud: true });
          renderProjectSelector();
          renderLandingProjects();
          if (state.activeId) renderWorkspace();
          else showLanding();
          toast('Você saiu do projeto compartilhado.', 'info');
          return;
        }
        const updated = await window.TRStorage.removeProjectMember(proj._cloudId, userId);
        state.permModalData = updated;
        renderPermissionsModalData(proj, updated);
        showPermFeedback('Acesso do usuário revogado.', 'success');
      } catch (err) {
        showPermFeedback(err.message || 'Erro ao remover permissão.', 'error');
      }
    });

    document.getElementById('permTransferForm').addEventListener('submit', async e => {
      e.preventDefault();
      const proj = state.projects.find(p => p.id === state.permModalProjectId);
      if (!proj || !proj._cloudId) return;
      const emailInput = document.getElementById('permTransferEmail');
      const btn = document.getElementById('btnPermTransferOwner');
      const newOwnerEmail = (emailInput?.value || '').trim();
      if (!newOwnerEmail) {
        showPermFeedback('Informe o e-mail do novo proprietário.', 'error');
        emailInput?.focus();
        return;
      }

      btn.disabled = true;
      showPermFeedback('');
      try {
        await window.TRStorage.transferProjectOwnership(proj._cloudId, newOwnerEmail);
        const updated = await window.TRStorage.getProjectPermissions(proj._cloudId);
        state.permModalData = updated;
        renderPermissionsModalData(proj, updated);
        emailInput.value = '';
        persistProjects({ skipCloud: true });
        showPermFeedback(`Propriedade transferida para ${newOwnerEmail}! Você agora é Editor deste projeto.`, 'success');
        toast(`Propriedade transferida para ${newOwnerEmail}!`, 'success');
      } catch (err) {
        showPermFeedback(err.message || 'Não foi possível transferir a propriedade.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    // Rename / Create Named Project Modal
    document.getElementById('renameProjectForm').addEventListener('submit', e => {
      e.preventDefault();
      const input = document.getElementById('renameProjectInput');
      const val = (input?.value || '').trim();
      if (!val) {
        toast('Informe um nome para o projeto.', 'error');
        input?.focus();
        return;
      }
      if (state.renameModalMode === 'create') {
        closeModal('renameProjectModal');
        createBlankNamedProject(val);
      } else if (state.renameTargetId) {
        if (renameProject(state.renameTargetId, val)) {
          closeModal('renameProjectModal');
        }
      }
    });

    // Drawer search & new button
    document.getElementById('drawerProjectSearch').addEventListener('input', e => {
      state.projectSearchDrawer = e.target.value;
      renderHistoryDrawer();
    });

    document.getElementById('btnDrawerNewProject').addEventListener('click', () => {
      document.getElementById('historyDrawer').hidden = true;
      openRenameModal('create');
    });

    // Landing import tabs
    document.querySelectorAll('[data-import-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.importTab;
        document.querySelectorAll('[data-import-tab]').forEach(b => b.classList.toggle('active', b === btn));
        document.getElementById('importTabUpload').hidden = tab !== 'upload';
        document.getElementById('importTabPaste').hidden = tab !== 'paste';
        document.getElementById('importTabManual').hidden = tab !== 'manual';
      });
    });

    // Modal import tabs
    document.querySelectorAll('[data-modal-import-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.modalImportTab;
        document.querySelectorAll('[data-modal-import-tab]').forEach(b => b.classList.toggle('active', b === btn));
        document.getElementById('modalTabUpload').hidden = tab !== 'upload';
        document.getElementById('modalTabPaste').hidden = tab !== 'paste';
        document.getElementById('modalTabManual').hidden = tab !== 'manual';
        document.getElementById('modalTabSamples').hidden = tab !== 'samples';
      });
    });

    // Drop zones (landing & modal)
    setupDropZone('dropZone', 'fileInput', 'uploadTitleInput');
    setupDropZone('modalDropZone', 'modalFileInput', 'modalUploadTitle');

    // Paste buttons
    document.getElementById('btnParsePasted').addEventListener('click', () => {
      const text = document.getElementById('pasteTextarea').value;
      const customTitle = document.getElementById('pasteTitleInput').value.trim();
      processRawText(text, { format: 'Texto Colado', customTitle });
    });

    document.getElementById('btnModalParsePasted').addEventListener('click', () => {
      const text = document.getElementById('modalPasteTextarea').value;
      const customTitle = document.getElementById('modalPasteTitle').value.trim();
      processRawText(text, { format: 'Texto Colado', customTitle });
    });

    // Manual list (Landing & Modal)
    document.getElementById('manualTextarea').addEventListener('input', updateManualCounters);
    document.getElementById('modalManualTextarea').addEventListener('input', updateManualCounters);

    document.getElementById('btnCreateManualProject').addEventListener('click', () => {
      handleCreateManualProject({
        text: document.getElementById('manualTextarea').value,
        title: document.getElementById('manualTitleInput').value.trim(),
        itemName: document.getElementById('manualItemInput').value.trim(),
        defaultCriticality: document.getElementById('manualCritSelect').value,
        resetElIds: ['manualTextarea', 'manualTitleInput', 'manualItemInput']
      });
    });

    document.getElementById('btnModalCreateManual').addEventListener('click', () => {
      handleCreateManualProject({
        text: document.getElementById('modalManualTextarea').value,
        title: document.getElementById('modalManualTitle').value.trim(),
        itemName: document.getElementById('modalManualItem').value.trim(),
        defaultCriticality: document.getElementById('modalManualCrit').value,
        resetElIds: ['modalManualTextarea', 'modalManualTitle', 'modalManualItem']
      });
    });

    // Workspace Manual Tab events
    document.getElementById('btnOpenManualTab').addEventListener('click', () => {
      setActiveTab('manual');
      setTimeout(() => document.getElementById('wsManualTextarea')?.focus(), 40);
    });

    document.getElementById('wsManualTargetItem').addEventListener('change', e => {
      const wrap = document.getElementById('wsManualNewItemWrap');
      if (wrap) wrap.hidden = e.target.value !== '__new__';
      if (e.target.value === '__new__') {
        setTimeout(() => document.getElementById('wsManualNewItemName')?.focus(), 20);
      }
      renderManualPreview();
    });

    document.getElementById('wsManualTextarea').addEventListener('input', renderManualPreview);
    document.getElementById('wsManualCrit').addEventListener('change', renderManualPreview);
    document.getElementById('wsManualStripBullets').addEventListener('change', renderManualPreview);

    document.getElementById('btnWsClearManual').addEventListener('click', () => {
      const ta = document.getElementById('wsManualTextarea');
      if (ta) ta.value = '';
      renderManualPreview();
      ta?.focus();
    });

    document.getElementById('btnWsAddManualSpecs').addEventListener('click', addManualSpecsToActiveProject);

    // Sample clicks (delegated)
    document.body.addEventListener('click', e => {
      const sampleBtn = e.target.closest('[data-sample-id]');
      if (sampleBtn) {
        loadSampleById(sampleBtn.dataset.sampleId);
        return;
      }

      const closeModalBtn = e.target.closest('[data-close-modal]');
      if (closeModalBtn) {
        closeModal(closeModalBtn.dataset.closeModal);
        return;
      }
    });

    // Topbar actions
    document.getElementById('btnNewImport').addEventListener('click', () => {
      document.getElementById('importModal').hidden = false;
    });

    document.getElementById('btnUndo').addEventListener('click', undo);
    document.getElementById('btnRedo').addEventListener('click', redo);

    document.getElementById('btnHistory').addEventListener('click', () => {
      renderHistoryDrawer();
      document.getElementById('historyDrawer').hidden = false;
    });
    document.getElementById('btnCloseHistory').addEventListener('click', () => {
      document.getElementById('historyDrawer').hidden = true;
    });
    document.getElementById('historyDrawer').addEventListener('click', e => {
      if (e.target.id === 'historyDrawer') document.getElementById('historyDrawer').hidden = true;
      if (e.target.closest('#btnDrawerConnectCloud')) {
        document.getElementById('historyDrawer').hidden = true;
        showCloudFeedback('');
        updateCloudUi();
        document.getElementById('cloudModal').hidden = false;
        return;
      }
      if (e.target.closest('#btnDrawerSyncNow')) {
        runCloudSync();
        return;
      }
      const permBtn = e.target.closest('[data-perms-project]');
      if (permBtn) {
        openPermissionsModal(permBtn.dataset.permsProject);
        return;
      }
      const renameBtn = e.target.closest('[data-rename-project]');
      if (renameBtn) {
        openRenameModal('rename', renameBtn.dataset.renameProject);
        return;
      }
      const openBtn = e.target.closest('[data-open-project]');
      if (openBtn) {
        selectProject(openBtn.dataset.openProject);
        return;
      }
      const delBtn = e.target.closest('[data-remove-project]');
      if (delBtn) {
        deleteProjectById(delBtn.dataset.removeProject);
      }
    });

    // Cloud Sync & Auth Modal
    document.getElementById('btnCloudAuth').addEventListener('click', () => {
      showCloudFeedback('');
      updateCloudUi();
      document.getElementById('cloudModal').hidden = false;
    });

    document.querySelectorAll('[data-cloud-auth-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.cloudAuthMode = btn.dataset.cloudAuthTab;
        document.querySelectorAll('[data-cloud-auth-tab]').forEach(b => b.classList.toggle('active', b === btn));
        const submitBtn = document.getElementById('btnCloudSubmit');
        const pwd = document.getElementById('cloudPassword');
        if (submitBtn) {
          submitBtn.textContent = state.cloudAuthMode === 'signup' ? 'Criar Conta e Sincronizar' : 'Entrar e Sincronizar';
        }
        if (pwd) {
          pwd.setAttribute('autocomplete', state.cloudAuthMode === 'signup' ? 'new-password' : 'current-password');
        }
        showCloudFeedback('');
      });
    });

    document.getElementById('cloudAuthForm').addEventListener('submit', async e => {
      e.preventDefault();
      const email = document.getElementById('cloudEmail').value.trim();
      const password = document.getElementById('cloudPassword').value;
      const submitBtn = document.getElementById('btnCloudSubmit');

      if (!email || !password) {
        showCloudFeedback('Informe e-mail e senha para continuar.', 'error');
        return;
      }
      if (password.length < 6) {
        showCloudFeedback('A senha precisa ter pelo menos 6 caracteres.', 'error');
        return;
      }

      const prevText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Conectando...';
      showCloudFeedback('');

      try {
        if (state.cloudAuthMode === 'signup') {
          const data = await window.TRStorage.signUp(email, password);
          if (data.session) {
            closeModal('cloudModal');
            document.getElementById('cloudPassword').value = '';
            toast('Conta criada e sincronização com Supabase ativada!', 'success');
            await runCloudSync();
          } else {
            showCloudFeedback(
              'Conta criada! Verifique sua caixa de entrada para confirmar o e-mail e depois faça login.',
              'success'
            );
          }
        } else {
          await window.TRStorage.signIn(email, password);
          closeModal('cloudModal');
          document.getElementById('cloudPassword').value = '';
          toast('Conectado ao Supabase! Sincronizando projetos...', 'success');
          await runCloudSync();
        }
      } catch (err) {
        showCloudFeedback(formatAuthError(err), 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = prevText;
        updateCloudUi();
      }
    });

    document.getElementById('btnCloudSyncNow').addEventListener('click', async () => {
      await runCloudSync();
    });

    document.getElementById('btnCloudSignOut').addEventListener('click', async () => {
      const remainingUnowned = await window.TRStorage.signOut();
      state.projects = Array.isArray(remainingUnowned) ? remainingUnowned : [];
      state.activeId = null;
      state.undoStack = [];
      state.redoStack = [];
      setLocalModeBypassed(false);
      closeModal('cloudModal');
      updateSavedCount();
      updateCloudUi();
      showAuthGate();
      toast('Sessão encerrada. Projetos privados removidos da sessão local.', 'info');
    });

    // Export actions
    document.getElementById('btnExportXlsx').addEventListener('click', () => {
      const p = getActiveProject();
      if (!p) return;
      window.TRExporters.exportXlsx(p);
      toast('Planilha Excel (.xlsx) com 5 abas gerada com sucesso!', 'success');
    });

    const btnExportMore = document.getElementById('btnExportMore');
    const exportDropdown = document.getElementById('exportDropdown');
    btnExportMore.addEventListener('click', e => {
      e.stopPropagation();
      exportDropdown.hidden = !exportDropdown.hidden;
    });
    document.addEventListener('click', () => {
      exportDropdown.hidden = true;
    });

    exportDropdown.addEventListener('click', async e => {
      const btn = e.target.closest('[data-export]');
      if (!btn) return;
      const p = getActiveProject();
      if (!p) return;
      const mode = btn.dataset.export;

      if (mode === 'csv-specs') {
        window.TRExporters.exportCsv(p, 'specs');
        toast('CSV de Especificações Técnicas baixado!', 'success');
      } else if (mode === 'csv-items') {
        window.TRExporters.exportCsv(p, 'items');
        toast('CSV da Planilha de Itens baixado!', 'success');
      } else if (mode === 'copy-specs') {
        const n = await window.TRExporters.copyTsvToClipboard(p, 'specs');
        toast(`${n} especificações copiadas! Cole direto no Excel ou Google Sheets.`, 'success');
      } else if (mode === 'copy-items') {
        const n = await window.TRExporters.copyTsvToClipboard(p, 'items');
        toast(`${n} itens copiados! Cole direto no Excel ou Google Sheets.`, 'success');
      } else if (mode === 'json') {
        window.TRExporters.exportJson(p);
        toast('Backup do projeto (.json) exportado!', 'success');
      } else if (mode === 'print') {
        const prevTitle = document.title;
        if (window.TRExporters && typeof window.TRExporters.buildExportBaseName === 'function') {
          document.title = window.TRExporters.buildExportBaseName(p);
        }
        const restoreTitle = () => {
          document.title = prevTitle;
          window.removeEventListener('afterprint', restoreTitle);
        };
        window.addEventListener('afterprint', restoreTitle);
        window.print();
        setTimeout(restoreTitle, 1500);
      }
      exportDropdown.hidden = true;
    });

    // AI Modal
    document.getElementById('btnAiSettings').addEventListener('click', () => {
      updateAiUi();
      document.getElementById('aiModal').hidden = false;
    });
    document.getElementById('btnSaveAiConfig').addEventListener('click', () => {
      saveAiConfig({
        provider: document.getElementById('aiProvider').value,
        model: document.getElementById('aiModel').value.trim(),
        apiKey: document.getElementById('aiApiKey').value.trim()
      });
      closeModal('aiModal');
      toast('Configuração de IA salva localmente.', 'success');
    });
    document.getElementById('btnClearAiConfig').addEventListener('click', () => {
      saveAiConfig({ provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '' });
      closeModal('aiModal');
      toast('Chave de IA removida.', 'info');
    });

    // Theme toggle
    document.getElementById('btnThemeToggle').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', current);
      localStorage.setItem(STORAGE_THEME_KEY, current);
    });

    // Workspace tabs
    document.querySelectorAll('.ws-tab').forEach(btn => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
    });

    // Scope banner shortcut + Sections tab interactions
    document.getElementById('btnManageSections').addEventListener('click', () => {
      setActiveTab('sections');
    });

    document.getElementById('btnResetSectionsDefault').addEventListener('click', () => {
      const p = getActiveProject();
      if (!p || !p.sections) return;
      const reset = p.sections.map(sec => {
        const meta = window.TRParser.SECTION_META[sec.type] || window.TRParser.SECTION_META.outros_anexos;
        return { ...sec, included: meta.extractByDefault };
      });
      reprocessWithSections(reset);
    });

    document.getElementById('sectionsList').addEventListener('change', e => {
      const p = getActiveProject();
      if (!p || !p.sections) return;

      const toggleId = e.target.dataset.toggleSection;
      if (toggleId) {
        const updated = p.sections.map(s => (s.id === toggleId ? { ...s, included: e.target.checked } : s));
        reprocessWithSections(updated);
        return;
      }

      const reclassId = e.target.dataset.reclassifySection;
      if (reclassId) {
        const newType = e.target.value;
        const meta = window.TRParser.SECTION_META[newType] || window.TRParser.SECTION_META.outros_anexos;
        const updated = p.sections.map(s =>
          s.id === reclassId
            ? {
                ...s,
                type: newType,
                typeLabel: meta.label,
                shortLabel: meta.shortLabel,
                badgeClass: meta.badgeClass,
                included: meta.extractByDefault
              }
            : s
        );
        reprocessWithSections(updated);
      }
    });

    document.getElementById('sectionsList').addEventListener('click', e => {
      const gotoBtn = e.target.closest('[data-goto-section-line]');
      if (gotoBtn) {
        const lineNum = Number(gotoBtn.dataset.gotoSectionLine);
        setActiveTab('split');
        scrollToDocLine(lineNum);
      }
    });

    // Metadata inline editing
    document.getElementById('metaBar').addEventListener('change', e => {
      if (!canEditActive(true)) return;
      const key = e.target.dataset.meta;
      if (!key) return;
      const p = getActiveProject();
      if (!p) return;
      if (key === 'titulo') {
        renameProject(p.id, e.target.value);
        return;
      }
      pushUndoSnapshot();
      p.metadata[key] = e.target.value;
      p.updatedAt = new Date().toISOString();
      persistProjects();
    });

    document.getElementById('btnToggleObjeto').addEventListener('click', () => {
      const row = document.getElementById('metaObjetoRow');
      row.hidden = !row.hidden;
      document.getElementById('btnToggleObjeto').textContent = row.hidden ? 'Ver Objeto' : 'Ocultar Objeto';
    });

    // Specs filters & sorting
    document.getElementById('specsSearch').addEventListener('input', e => {
      state.filters.specsSearch = e.target.value;
      renderSpecsTable(getActiveProject());
    });
    document.getElementById('filterSpecItem').addEventListener('change', e => {
      state.filters.specsItem = e.target.value;
      renderSpecsTable(getActiveProject());
    });
    document.getElementById('filterSpecSection').addEventListener('change', e => {
      state.filters.specsSection = e.target.value;
      renderSpecsTable(getActiveProject());
    });
    document.getElementById('filterSpecCrit').addEventListener('change', e => {
      state.filters.specsCrit = e.target.value;
      renderSpecsTable(getActiveProject());
    });
    document.getElementById('filterSpecComp').addEventListener('change', e => {
      state.filters.specsComp = e.target.value;
      renderSpecsTable(getActiveProject());
    });
    document.getElementById('btnClearSpecFilters').addEventListener('click', () => {
      resetFilters();
      renderWorkspace();
    });

    document.querySelectorAll('[data-sort-specs]').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.sortSpecs;
        if (state.sort.specsKey === key) state.sort.specsDir *= -1;
        else {
          state.sort.specsKey = key;
          state.sort.specsDir = 1;
        }
        renderSpecsTable(getActiveProject());
      });
    });

    // Bulk mark visible specs as "Atende"
    document.getElementById('btnBulkAttend').addEventListener('click', () => {
      if (!canEditActive(true)) return;
      const p = getActiveProject();
      if (!p) return;
      const visible = getFilteredSpecs(p);
      if (!visible.length) return;
      pushUndoSnapshot();
      visible.forEach(sp => (sp.conformidade = 'Atende'));
      p.updatedAt = new Date().toISOString();
      persistProjects();
      renderWorkspace();
      toast(`${visible.length} especificações marcadas como "Atende".`, 'success');
    });

    // Add Spec
    document.getElementById('btnAddSpec').addEventListener('click', () => {
      if (!canEditActive(true)) return;
      const p = getActiveProject();
      if (!p) return;
      pushUndoSnapshot();
      const targetItem =
        p.items.find(it => `Item ${it.item}` === state.filters.specsItem) || p.items[0] || null;
      p.specs.unshift({
        id: window.TRParser.nextId('spec'),
        itemId: targetItem ? targetItem.id : null,
        itemRef: targetItem ? `Item ${targetItem.item}` : 'Geral (TR)',
        itemDescricao: targetItem ? targetItem.descricao : 'Condições Gerais do TR',
        lote: targetItem ? targetItem.lote : 'Geral',
        parametro: 'Novo Parâmetro',
        especificacao: 'Descreva a especificação técnica exigida...',
        criticidade: 'Obrigatório',
        metrica: '',
        normas: [],
        conformidade: 'Pendente',
        observacao: '',
        sourceLine: null
      });
      p.updatedAt = new Date().toISOString();
      persistProjects();
      renderWorkspace();
      toast('Nova especificação adicionada.', 'info');
    });

    // Inline editing & actions on Specs table
    const specsBody = document.getElementById('specsTableBody');
    specsBody.addEventListener('change', e => {
      if (!canEditActive(true)) return;
      const field = e.target.dataset.specField;
      if (!field) return;
      const tr = e.target.closest('tr[data-spec-id]');
      if (!tr) return;
      const p = getActiveProject();
      const spec = p?.specs.find(s => s.id === tr.dataset.specId);
      if (!spec) return;

      pushUndoSnapshot();
      spec[field] = e.target.value;
      if (field === 'especificacao') {
        spec.metrica = window.TRParser.extractMetrics(spec.especificacao).join(' ; ');
        spec.normas = window.TRParser.extractNorms(spec.especificacao);
      }
      p.updatedAt = new Date().toISOString();
      persistProjects();
      renderKpis(p);
      if (field === 'criticidade' || field === 'conformidade' || field === 'especificacao') {
        renderSpecsTable(p);
      }
    });

    specsBody.addEventListener('click', e => {
      const delBtn = e.target.closest('[data-delete-spec]');
      if (delBtn) {
        if (!canEditActive(true)) return;
        const p = getActiveProject();
        if (!p) return;
        pushUndoSnapshot();
        p.specs = p.specs.filter(s => s.id !== delBtn.dataset.deleteSpec);
        p.updatedAt = new Date().toISOString();
        persistProjects();
        renderWorkspace();
        return;
      }

      const gotoBtn = e.target.closest('[data-goto-line]');
      if (gotoBtn) {
        const lineNum = Number(gotoBtn.dataset.gotoLine);
        setActiveTab('split');
        scrollToDocLine(lineNum);
        return;
      }

      const jumpBadge = e.target.closest('[data-jump-item]');
      if (jumpBadge) {
        state.filters.specsItem =
          state.filters.specsItem === jumpBadge.dataset.jumpItem ? '' : jumpBadge.dataset.jumpItem;
        renderWorkspace();
      }
    });

    // Items filters
    document.getElementById('itemsSearch').addEventListener('input', e => {
      state.filters.itemsSearch = e.target.value;
      renderItemsTable(getActiveProject());
    });
    document.getElementById('filterItemLote').addEventListener('change', e => {
      state.filters.itemsLote = e.target.value;
      renderItemsTable(getActiveProject());
    });
    document.getElementById('filterItemCat').addEventListener('change', e => {
      state.filters.itemsCat = e.target.value;
      renderItemsTable(getActiveProject());
    });

    // Add Item
    document.getElementById('btnAddItem').addEventListener('click', () => {
      if (!canEditActive(true)) return;
      const p = getActiveProject();
      if (!p) return;
      pushUndoSnapshot();
      const nextNum = String(p.items.length + 1);
      p.items.push({
        id: window.TRParser.nextId('item'),
        lote: '1',
        item: nextNum,
        catmat: '',
        descricao: `Novo Item ${nextNum}`,
        categoria: 'Outros',
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 0,
        valorTotal: 0,
        garantia: '',
        prazo: p.metadata?.prazoGlobal || '',
        normas: [],
        resumoSpecs: '',
        status: 'Pendente',
        observacao: '',
        sourceLine: null
      });
      p.updatedAt = new Date().toISOString();
      persistProjects();
      renderWorkspace();
      toast('Novo item adicionado à planilha.', 'info');
    });

    // Inline editing & actions on Items table
    const itemsBody = document.getElementById('itemsTableBody');
    itemsBody.addEventListener('change', e => {
      if (!canEditActive(true)) return;
      const field = e.target.dataset.itemField;
      if (!field) return;
      const tr = e.target.closest('tr[data-item-id]');
      if (!tr) return;
      const p = getActiveProject();
      const item = p?.items.find(i => i.id === tr.dataset.itemId);
      if (!item) return;

      pushUndoSnapshot();
      const oldItemRef = `Item ${item.item}`;
      if (field === 'quantidade' || field === 'valorUnitario') {
        item[field] = Math.max(0, parseFloat(e.target.value) || 0);
        item.valorTotal = Math.round((item.quantidade * item.valorUnitario + Number.EPSILON) * 100) / 100;
      } else {
        item[field] = e.target.value;
      }

      if (field === 'item' || field === 'descricao' || field === 'lote') {
        p.specs.forEach(sp => {
          if (sp.itemId === item.id || sp.itemRef === oldItemRef) {
            sp.itemRef = `Item ${item.item}`;
            sp.itemDescricao = item.descricao;
            sp.lote = item.lote;
          }
        });
      }

      p.updatedAt = new Date().toISOString();
      persistProjects();
      renderWorkspace();
    });

    itemsBody.addEventListener('click', e => {
      const filterBtn = e.target.closest('[data-filter-by-item]');
      if (filterBtn) {
        state.filters.specsItem = filterBtn.dataset.filterByItem;
        setActiveTab('specs');
        renderWorkspace();
        return;
      }
      const dupBtn = e.target.closest('[data-dup-item]');
      if (dupBtn) {
        if (!canEditActive(true)) return;
        const p = getActiveProject();
        const orig = p?.items.find(i => i.id === dupBtn.dataset.dupItem);
        if (!orig) return;
        pushUndoSnapshot();
        const copy = {
          ...orig,
          id: window.TRParser.nextId('item'),
          item: String(p.items.length + 1),
          descricao: `${orig.descricao} (Cópia)`,
          normas: [...(orig.normas || [])]
        };
        p.items.push(copy);
        p.updatedAt = new Date().toISOString();
        persistProjects();
        renderWorkspace();
        toast('Item duplicado.', 'info');
        return;
      }
      const delBtn = e.target.closest('[data-delete-item]');
      if (delBtn) {
        if (!canEditActive(true)) return;
        const p = getActiveProject();
        if (!p) return;
        pushUndoSnapshot();
        p.items = p.items.filter(i => i.id !== delBtn.dataset.deleteItem);
        p.updatedAt = new Date().toISOString();
        persistProjects();
        renderWorkspace();
      }
    });

    // Split View interactions
    document.getElementById('splitSpecsList').addEventListener('click', e => {
      const card = e.target.closest('[data-split-line]');
      if (!card) return;
      const lineNum = Number(card.dataset.splitLine);
      if (lineNum) scrollToDocLine(lineNum);
    });

    const docViewer = document.getElementById('docViewer');
    const btnAddSelection = document.getElementById('btnAddSelection');
    docViewer.addEventListener('mouseup', () => {
      const sel = window.getSelection();
      const txt = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
      state.selectedDocText = txt.length >= 6 ? txt : '';
      btnAddSelection.disabled = !state.selectedDocText;
    });

    btnAddSelection.addEventListener('click', () => {
      if (!canEditActive(true)) return;
      const p = getActiveProject();
      if (!p || !state.selectedDocText) return;
      pushUndoSnapshot();
      const targetId = document.getElementById('splitTargetItem').value;
      const targetItem = p.items.find(i => i.id === targetId) || null;
      const text = state.selectedDocText;
      const colonIdx = text.indexOf(':');
      let param = 'Requisito Selecionado';
      let body = text;
      if (colonIdx > 2 && colonIdx < 45) {
        param = text.slice(0, colonIdx).trim();
        body = text.slice(colonIdx + 1).trim();
      }

      p.specs.unshift({
        id: window.TRParser.nextId('spec'),
        itemId: targetItem ? targetItem.id : null,
        itemRef: targetItem ? `Item ${targetItem.item}` : 'Geral (TR)',
        itemDescricao: targetItem ? targetItem.descricao : 'Condições Gerais do TR',
        lote: targetItem ? targetItem.lote : 'Geral',
        parametro: param,
        especificacao: body,
        criticidade: window.TRParser.detectCriticality(body),
        metrica: window.TRParser.extractMetrics(body).join(' ; '),
        normas: window.TRParser.extractNorms(body),
        conformidade: 'Pendente',
        observacao: '',
        sourceLine: null
      });
      state.selectedDocText = '';
      btnAddSelection.disabled = true;
      p.updatedAt = new Date().toISOString();
      persistProjects();
      renderWorkspace();
      toast('Trecho adicionado à Matriz de Especificações!', 'success');
    });

    // Norms Matrix click -> filter specs
    document.getElementById('normsMatrixContainer').addEventListener('click', e => {
      const card = e.target.closest('[data-filter-norm]');
      if (!card) return;
      state.filters.specsSearch = card.dataset.filterNorm;
      document.getElementById('specsSearch').value = state.filters.specsSearch;
      setActiveTab('specs');
      renderSpecsTable(getActiveProject());
    });

    // Keyboard shortcuts (Escape to close modals/drawer, Ctrl+Z / Ctrl+Y)
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        const openModalIds = ['permissionsModal', 'renameProjectModal', 'cloudModal', 'importModal', 'aiModal'];
        for (const mid of openModalIds) {
          const el = document.getElementById(mid);
          if (el && !el.hidden) {
            el.hidden = true;
            return;
          }
        }
        const drawer = document.getElementById('historyDrawer');
        if (drawer && !drawer.hidden) {
          drawer.hidden = true;
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        redo();
      }
    });
  }

  function setupDropZone(zoneId, inputId, titleInputId) {
    const zone = document.getElementById(zoneId);
    const input = document.getElementById(inputId);
    if (!zone || !input) return;

    function consumeCustomTitle() {
      if (!titleInputId) return '';
      const el = document.getElementById(titleInputId);
      if (!el) return '';
      const v = el.value.trim();
      el.value = '';
      return v;
    }

    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) {
        handleFileImport(input.files[0], consumeCustomTitle());
        input.value = '';
      }
    });
    zone.addEventListener('dragover', e => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleFileImport(file, consumeCustomTitle());
    });
  }

  // ==================== HELPERS ====================

  function scrollToDocLine(lineNum) {
    setTimeout(() => {
      const el = document.getElementById(`docLine_${lineNum}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
    }, 60);
  }

  function resetFilters() {
    state.filters = {
      specsSearch: '',
      specsItem: '',
      specsSection: '',
      specsCrit: '',
      specsComp: '',
      itemsSearch: '',
      itemsLote: '',
      itemsCat: ''
    };
    const ss = document.getElementById('specsSearch');
    const is = document.getElementById('itemsSearch');
    if (ss) ss.value = '';
    if (is) is.value = '';
    ['filterSpecCrit', 'filterSpecComp'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  function applySavedTheme() {
    const saved = localStorage.getItem(STORAGE_THEME_KEY) || 'light';
    document.documentElement.setAttribute('data-theme', saved);
  }

  function showLoading(msg) {
    document.getElementById('loadingText').textContent = msg || 'Processando...';
    document.getElementById('loadingOverlay').hidden = false;
  }

  function hideLoading() {
    document.getElementById('loadingOverlay').hidden = true;
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function formatBrl(n) {
    return (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function critCssClass(c) {
    if (c === 'Obrigatório') return 'crit-obrigatorio';
    if (c === 'Mínimo') return 'crit-minimo';
    if (c === 'Restrição') return 'crit-restricao';
    return 'crit-desejavel';
  }

  function compCssClass(c) {
    if (c === 'Atende') return 'comp-atende';
    if (c === 'Parcial') return 'comp-parcial';
    if (c === 'Não Atende') return 'comp-nao-atende';
    if (c === 'Dúvida') return 'comp-duvida';
    return 'comp-pendente';
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function truncate(str, max) {
    if (!str || str.length <= max) return str || '';
    return str.slice(0, max - 1) + '…';
  }

  document.addEventListener('DOMContentLoaded', init);
})();
