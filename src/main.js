import { isSupabaseConfigured, supabase } from "./lib/supabaseClient.js";

const STORAGE_KEY = "controle-disciplina-trader:v1";

const PHRASES = [
  "Depois de loss, eu não preciso provar nada para o mercado.",
  "Minha meta não é ganhar hoje. Minha meta é respeitar meu plano.",
  "Perder dentro da regra é uma operação correta.",
  "O mercado não me deve recuperação.",
  "A disciplina vem antes do lucro.",
  "Uma operação não pode carregar o peso do meu futuro inteiro.",
  "Se eu quebro regra no simulado, eu treinaria quebrar regra no real.",
  "Tomou stop? Dia encerrado.",
  "Ganhar quebrando regra é perigoso, porque ensina o erro.",
  "Loss aceito é evolução.",
];

const BASE_PHASES = [
  {
    id: 1,
    title: "Fase 1",
    name: "Simulador disciplinado",
    objective: "Treinar execução sem quebrar regra.",
    asset: "WDO ou WIN no simulador",
    assetValue: "Simulador",
    contracts: "1 contrato",
    contractLimit: 1,
    dailyMaxLoss: "Sem dinheiro real; defina um limite de treinamento",
    maxTrades: 1,
    rules: [
      "Ativo: WDO ou WIN no simulador.",
      "Contratos: 1 contrato.",
      "Máximo de operações por dia: 1.",
      "Se ganhar, encerra o dia.",
      "Se perder, encerra o dia.",
      "Proibido aumentar contrato.",
      "Proibido tentar recuperar loss.",
      "Proibido preço médio.",
      "Proibido mexer no stop para dar mais espaço.",
    ],
    criteria: {
      minDays: 20,
      minDisciplinedDays: 15,
      maxBreakDays: 5,
      minRate: 75,
      requiresNoRecoveryContractIncrease: false,
      requiresNoRecoveryAttempt: false,
      requiresNoSevereBreaks: false,
    },
  },
  {
    id: 2,
    title: "Fase 2",
    name: "Real simbólico no WDO",
    objective: "Sentir dinheiro real com risco pequeno.",
    asset: "WDO",
    assetValue: "WDO",
    contracts: "1 contrato inicialmente",
    contractLimit: 1,
    dailyMaxLoss: "R$ 20 a R$ 40",
    maxTrades: 1,
    rules: [
      "Ativo: WDO.",
      "Contratos: 1 contrato inicialmente.",
      "Máximo de operações por dia: 1.",
      "Perda máxima diária: R$ 20 a R$ 40.",
      "Se ganhar, encerra o dia.",
      "Se perder, encerra o dia.",
      "Proibido dobrar contrato após loss.",
      "Proibido recuperar prejuízo.",
      "Proibido operar por emoção.",
    ],
    criteria: {
      minDays: 20,
      minDisciplinedDays: 16,
      maxBreakDays: null,
      minRate: 80,
      requiresNoRecoveryContractIncrease: true,
      requiresNoRecoveryAttempt: false,
      requiresNoSevereBreaks: false,
    },
  },
  {
    id: 3,
    title: "Fase 3",
    name: "WDO real controlado",
    objective: "Operar WDO real com risco controlado e foco em processo.",
    asset: "WDO",
    assetValue: "WDO",
    contracts: "1 contrato",
    contractLimit: 1,
    dailyMaxLoss: "R$ 50",
    maxTrades: 1,
    rules: [
      "Ativo: WDO.",
      "Contratos: 1 contrato.",
      "Stop máximo: 5 pontos.",
      "Perda máxima diária: R$ 50.",
      "Gain sugerido: 5 a 8 pontos.",
      "Máximo de operações por dia: 1.",
      "Se tomar stop, encerra o dia.",
      "Se bater gain, encerra o dia.",
      "Proibido aumentar contrato depois de loss.",
      "Proibido preço médio.",
      "Proibido operar de novo para recuperar.",
    ],
    criteria: {
      minDays: 20,
      minDisciplinedDays: 17,
      maxBreakDays: null,
      minRate: 85,
      requiresNoRecoveryContractIncrease: false,
      requiresNoRecoveryAttempt: true,
      requiresNoSevereBreaks: false,
    },
  },
  {
    id: 4,
    title: "Fase 4",
    name: "Consolidação",
    objective: "Manter consistência antes de pensar em aumentar contratos.",
    asset: "Definido pelo usuário",
    assetValue: null,
    contracts: "1 contrato",
    contractLimit: 1,
    dailyMaxLoss: "Definido em configurações",
    maxTrades: 1,
    rules: [
      "Ativo: definido pelo usuário.",
      "Contratos: 1 contrato.",
      "Máximo de operações por dia: 1.",
      "Proibido aumento de contrato impulsivo.",
      "Só considerar aumentar contrato depois de 20 pregões sem quebra grave.",
    ],
    criteria: {
      minDays: 20,
      minDisciplinedDays: 18,
      maxBreakDays: null,
      minRate: 90,
      requiresNoRecoveryContractIncrease: false,
      requiresNoRecoveryAttempt: false,
      requiresNoSevereBreaks: true,
    },
  },
];

const TRIGGER_LABELS = {
  triedToRecoverLoss: "tentar recuperar loss após uma perda",
  increasedContractToRecover: "aumentar contrato para tentar recuperar",
  didAverage: "fazer preço médio para escapar do loss",
  tradedMoreThanOnce: "operar mais de uma vez no dia",
  stopViolation: "desrespeitar o stop ou dar mais espaço ao risco",
};

let state = loadState();
let authState = {
  session: null,
  user: null,
  initialized: false,
  loading: false,
};
let editingRecordId = null;
let modalConfirmHandler = null;
let modalRequiredText = "";
let pendingImportState = null;

document.addEventListener("DOMContentLoaded", async () => {
  bindNavigation();
  bindAuth();
  bindRecordForm();
  bindHistoryFilters();
  bindSettings();
  bindModal();
  populateStaticSelects();
  resetRecordForm();
  renderAll();
  renderAuth();
  await initAuth();
});

function createDefaultState() {
  return {
    version: 1,
    currentPhaseId: 1,
    records: [],
    settings: {
      bancaInicial: "",
      ativoPreferido: "WDO",
      perdaMaxDiaria: 50,
      maxOperacoesDia: 1,
      metaMinimaDisciplina: 75,
      phaseCriteria: defaultPhaseCriteria(),
    },
  };
}

function defaultPhaseCriteria() {
  return BASE_PHASES.reduce((acc, phase) => {
    acc[phase.id] = { ...phase.criteria };
    return acc;
  }, {});
}

function loadState() {
  const fallback = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch (error) {
    console.warn("Falha ao carregar dados locais.", error);
    return fallback;
  }
}

function normalizeState(data) {
  const fallback = createDefaultState();
  const source = data && typeof data === "object" ? data : {};
  const merged = {
    ...fallback,
    ...source,
    settings: {
      ...fallback.settings,
      ...(source.settings || {}),
      phaseCriteria: {
        ...fallback.settings.phaseCriteria,
        ...((source.settings && source.settings.phaseCriteria) || {}),
      },
    },
  };

  merged.currentPhaseId = clampPhaseId(Number(merged.currentPhaseId) || 1);
  merged.records = Array.isArray(source.records)
    ? source.records.map((record) => normalizeRecord(record)).filter(Boolean)
    : [];

  return merged;
}

function normalizeRecord(record) {
  if (!record || typeof record !== "object") return null;
  const normalized = {
    id: record.id || createId(),
    date: record.date || todayISO(),
    phaseId: clampPhaseId(Number(record.phaseId) || 1),
    asset: record.asset || "Simulador",
    contracts: toNumber(record.contracts, 1),
    financialResult: toNumber(record.financialResult, 0),
    pointsResult: toNumber(record.pointsResult, 0),
    outcome: ["gain", "loss", "zero"].includes(record.outcome) ? record.outcome : "zero",
    respectedStop: toBoolean(record.respectedStop, true),
    increasedContractToRecover: toBoolean(record.increasedContractToRecover, false),
    triedToRecoverLoss: toBoolean(record.triedToRecoverLoss, false),
    didAverage: toBoolean(record.didAverage, false),
    tradedMoreThanOnce: toBoolean(record.tradedMoreThanOnce, false),
    movedStopAgainstPlan: toBoolean(record.movedStopAgainstPlan, false),
    followedPlan: toBoolean(record.followedPlan, true),
    emotionalScore: clampNumber(toNumber(record.emotionalScore, 5), 0, 10),
    notes: record.notes || "",
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: record.updatedAt || record.createdAt || new Date().toISOString(),
  };

  return classifyRecord(normalized);
}

function saveState({ includeRecords = !isCloudMode() } = {}) {
  const currentLocalState = loadLocalStateSnapshot();
  const stateToPersist = includeRecords
    ? state
    : {
        ...currentLocalState,
        currentPhaseId: state.currentPhaseId,
        settings: state.settings,
      };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToPersist));
  const storageStatus = document.getElementById("storageStatus");
  if (storageStatus) storageStatus.textContent = isCloudMode() ? "Sincronizado na nuvem" : "Modo local";
  renderAuth();
}

function loadLocalStateSnapshot() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch (error) {
    return createDefaultState();
  }
}

function bindNavigation() {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });
  document.getElementById("accountShortcutBtn")?.addEventListener("click", () => switchView("conta"));
}

function bindAuth() {
  document.getElementById("signInBtn").addEventListener("click", signInWithEmail);
  document.getElementById("signUpBtn").addEventListener("click", signUpWithEmail);
  document.getElementById("signOutBtn").addEventListener("click", signOut);
  document.getElementById("authForm").addEventListener("submit", (event) => {
    event.preventDefault();
    signInWithEmail();
  });
}

async function initAuth() {
  if (!isSupabaseConfigured || !supabase) {
    authState.initialized = true;
    setAuthMessage("Modo local ativo. Configure as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para usar nuvem.");
    renderAuth();
    return;
  }

  setAuthLoading(true, "Carregando sessão...");
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    await applySession(data.session);

    supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session);
    });
  } catch (error) {
    console.error("Erro de conexão com Supabase.", error);
    setAuthMessage("Erro de conexão com Supabase. Modo local ativo.");
    showToast("Erro de conexão com Supabase.");
  } finally {
    authState.initialized = true;
    setAuthLoading(false);
    renderAuth();
  }
}

async function applySession(session) {
  authState.session = session || null;
  authState.user = session?.user || null;

  if (authState.user) {
    await loadCloudRecords();
  } else {
    state = loadState();
    clearRecordFeedback();
    resetRecordForm();
    renderAll();
  }

  renderAuth();
}

async function signUpWithEmail() {
  if (!ensureSupabaseReady()) return;
  const { email, password } = getAuthCredentials();
  if (!email || !password) {
    showToast("Informe e-mail e senha para criar conta.");
    return;
  }

  setAuthLoading(true, "Criando conta...");
  try {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    if (data.session) {
      await applySession(data.session);
      showToast("Conta criada e sessão iniciada.");
    } else {
      setAuthMessage("Conta criada. Verifique seu e-mail se o Supabase exigir confirmação.");
      showToast("Conta criada. Verifique seu e-mail se necessário.");
    }
  } catch (error) {
    console.error("Erro ao criar conta.", error);
    showToast(`Erro ao criar conta: ${error.message || "verifique os dados"}`);
  } finally {
    setAuthLoading(false);
  }
}

async function signInWithEmail() {
  if (!ensureSupabaseReady()) return;
  const { email, password } = getAuthCredentials();
  if (!email || !password) {
    showToast("Informe e-mail e senha para entrar.");
    return;
  }

  setAuthLoading(true, "Entrando...");
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await applySession(data.session);
    showToast("Sincronizado na nuvem.");
  } catch (error) {
    console.error("Erro ao entrar.", error);
    showToast(`Erro ao entrar: ${error.message || "verifique e-mail e senha"}`);
  } finally {
    setAuthLoading(false);
  }
}

async function signOut() {
  if (!ensureSupabaseReady()) return;
  setAuthLoading(true, "Saindo...");
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    authState.session = null;
    authState.user = null;
    state = loadState();
    resetRecordForm();
    clearRecordFeedback();
    renderAll();
    showToast("Sessão encerrada. Modo local ativo.");
  } catch (error) {
    console.error("Erro ao sair.", error);
    showToast("Erro ao sair da conta.");
  } finally {
    setAuthLoading(false);
    renderAuth();
  }
}

function getAuthCredentials() {
  return {
    email: document.getElementById("authEmail").value.trim(),
    password: document.getElementById("authPassword").value,
  };
}

function ensureSupabaseReady() {
  if (isSupabaseConfigured && supabase) return true;
  showToast("Supabase não configurado. Modo local ativo.");
  setAuthMessage("Sem usuário logado. Modo local ativo.");
  renderAuth();
  return false;
}

function setAuthLoading(loading, message = "") {
  authState.loading = loading;
  if (message) setAuthMessage(message);
  renderAuth();
}

function setAuthMessage(message) {
  const authMessage = document.getElementById("authMessage");
  if (authMessage) authMessage.textContent = message;
}

function isCloudMode() {
  return Boolean(authState.user && isSupabaseConfigured && supabase);
}

function renderAuth() {
  const cloudMode = isCloudMode();
  const status = document.getElementById("cloudStatus");
  const email = document.getElementById("authUserEmail");
  const message = document.getElementById("authMessage");
  const signInBtn = document.getElementById("signInBtn");
  const signUpBtn = document.getElementById("signUpBtn");
  const signOutBtn = document.getElementById("signOutBtn");
  const syncBackupMessage = document.getElementById("syncBackupMessage");
  const storageStatus = document.getElementById("storageStatus");
  const topAccountEmail = document.getElementById("topAccountEmail");
  const dashboardSyncStatus = document.getElementById("dashboardSyncStatus");
  if (!status) return;

  status.textContent = cloudMode ? "Sincronizado na nuvem" : "Modo local";
  status.classList.toggle("cloud", cloudMode);
  status.classList.toggle("local", !cloudMode);
  email.textContent = cloudMode ? authState.user.email : "Sem usuário logado";

  if (!authState.loading) {
    message.textContent = cloudMode
      ? "Registros serão salvos no Supabase. O backup local continua preservado."
      : "Modo local ativo. Seus dados continuam salvos neste navegador.";
  }

  signInBtn.classList.toggle("hidden", cloudMode);
  signUpBtn.classList.toggle("hidden", cloudMode);
  signOutBtn.classList.toggle("hidden", !cloudMode);
  [signInBtn, signUpBtn, signOutBtn].forEach((button) => {
    button.disabled = authState.loading;
  });

  if (storageStatus) storageStatus.textContent = cloudMode ? "Sincronizado na nuvem" : "Modo local";
  if (topAccountEmail) {
    topAccountEmail.textContent = cloudMode ? authState.user.email : "";
    topAccountEmail.classList.toggle("hidden", !cloudMode);
  }
  if (dashboardSyncStatus) {
    dashboardSyncStatus.textContent = cloudMode ? "Sincronizado na nuvem" : "Modo local";
    dashboardSyncStatus.classList.toggle("cloud", cloudMode);
    dashboardSyncStatus.classList.toggle("local", !cloudMode);
  }
  if (syncBackupMessage) {
    syncBackupMessage.textContent = cloudMode
      ? "Usuário logado. Você pode migrar histórico local para a nuvem, exportar ou importar JSON."
      : "Sem usuário logado. Modo local ativo via localStorage.";
  }
}

function switchView(view) {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });

  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("hidden", section.id !== `view-${view}`);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function bindRecordForm() {
  const form = document.getElementById("recordForm");
  form.addEventListener("submit", handleRecordSubmit);

  document.getElementById("recordEmotion").addEventListener("input", (event) => {
    document.getElementById("emotionOutput").textContent = event.target.value;
  });

  document.getElementById("resetFormBtn").addEventListener("click", () => {
    editingRecordId = null;
    resetRecordForm();
    clearRecordFeedback();
  });

  document.getElementById("cancelEditBtn").addEventListener("click", () => {
    editingRecordId = null;
    resetRecordForm();
    clearRecordFeedback();
  });
}

function bindHistoryFilters() {
  ["filterPhase", "filterDiscipline", "filterAsset"].forEach((id) => {
    document.getElementById(id).addEventListener("change", renderHistory);
  });

  document.getElementById("historyBody").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const recordId = button.dataset.id;

    if (button.dataset.action === "edit") {
      startEditRecord(recordId);
    }

    if (button.dataset.action === "delete") {
      requestDeleteRecord(recordId);
    }
  });
}

function bindSettings() {
  document.getElementById("settingsForm").addEventListener("submit", handleSettingsSubmit);
  document.getElementById("resetCriteriaBtn").addEventListener("click", () => {
    openModal({
      title: "Restaurar critérios padrão",
      body: "Isso restaura os critérios objetivos das fases. Seus registros diários serão mantidos.",
      confirmLabel: "Restaurar critérios",
      onConfirm: () => {
        state.settings.phaseCriteria = defaultPhaseCriteria();
        saveState();
        renderAll();
        showToast("Critérios padrão restaurados.");
      },
    });
  });

  document.getElementById("exportBtn").addEventListener("click", exportData);
  document.getElementById("importInput").addEventListener("change", handleImportFile);
  document.getElementById("clearDataBtn").addEventListener("click", requestClearData);
  document.getElementById("migrateLocalBtn").addEventListener("click", migrateLocalHistoryToCloud);
  document.getElementById("checkAdvanceBtn").addEventListener("click", renderAdvanceCheck);
}

function bindModal() {
  document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
  document.getElementById("modalBackdrop").addEventListener("click", (event) => {
    if (event.target.id === "modalBackdrop") closeModal();
  });
  document.getElementById("modalConfirmBtn").addEventListener("click", async () => {
    if (modalRequiredText) {
      const typed = document.getElementById("modalRequiredInput").value.trim();
      if (typed !== modalRequiredText) return;
    }
    const handler = modalConfirmHandler;
    closeModal();
    if (handler) {
      try {
        await handler();
      } catch (error) {
        console.error("Erro ao confirmar ação.", error);
        showToast("Erro ao concluir a ação.");
      }
    }
  });
  document.getElementById("modalRequiredInput").addEventListener("input", updateModalConfirmState);
}

function populateStaticSelects() {
  const phaseOptions = BASE_PHASES.map(
    (phase) => `<option value="${phase.id}">${phase.title} — ${phase.name}</option>`,
  ).join("");

  document.getElementById("recordPhase").innerHTML = phaseOptions;
  document.getElementById("filterPhase").innerHTML =
    `<option value="todos">Todas</option>${phaseOptions}`;
}

function renderAll() {
  renderHeader();
  renderDashboard();
  renderHistory();
  renderStats();
  renderSettings();
  renderAuth();
}

function renderHeader() {
  const phase = getCurrentPhase();
  document.getElementById("headerPhase").textContent = `${phase.title}: ${phase.name}`;
}

function renderDashboard() {
  const phase = getCurrentPhase();
  const summary = getPhaseSummary(phase.id);
  const evaluation = evaluateAdvance(phase.id);
  const performance = getPerformanceStats(state.records);
  const efficiency = getEfficiencyStatus(summary.rate);

  document.getElementById("dailyPhrase").textContent = getDailyPhrase();
  document.getElementById("dashboardPhaseTitle").textContent = `${phase.title} — ${phase.name}`;
  document.getElementById("dashboardPhaseStatus").textContent = evaluation.eligible
    ? "Apto para avançar com estabilidade emocional"
    : "Ainda não avançar";
  document.getElementById("dashboardTradeCount").textContent = `${summary.total} pregões registrados`;
  renderPsychologicalNotice();

  const dashboardCards = [
    metricCard("Resultado líquido", formatCurrency(performance.net), "Soma dos resultados registrados", performance.net >= 0 ? "good" : "danger"),
    metricCard("Valor perdido até o momento", formatCurrency(performance.totalLost), "Total perdido em dias de loss", performance.totalLost < 0 ? "danger" : ""),
    metricCard("Valor ganho até o momento", formatCurrency(performance.totalWon), "Total ganho em dias de gain", performance.totalWon > 0 ? "good" : ""),
    metricCard("Taxa de acerto", formatPercent(performance.winRate), `${performance.gains} gains · ${performance.losses} losses`, performance.winRate >= 50 ? "info" : "warn"),
    metricCard("Taxa de disciplina", formatPercent(summary.rate), `${summary.disciplined} disciplinados · ${summary.light} leves · ${summary.severe} graves`, summary.rate >= getCriteria(phase.id).minRate ? "good" : "warn"),
    metricCard("Eficiência operacional", formatPercent(summary.rate), `${efficiency.label} · foco em execução`, efficiency.variant),
  ];

  document.getElementById("dashboardCards").innerHTML = dashboardCards.join("");
  document.getElementById("dashboardCharts").innerHTML = renderDashboardCharts(state.records);
  document.getElementById("phaseQuickFacts").innerHTML = renderPhaseQuickFacts(phase);
  document.getElementById("phaseProgress").innerHTML = renderPhaseProgress(phase.id, summary);
  document.getElementById("advanceReasons").innerHTML = renderAdvanceReasons(evaluation);
  document.getElementById("currentPhaseRules").innerHTML = phase.rules.map((rule) => `<li>${escapeHTML(rule)}</li>`).join("");
  document.getElementById("currentPhaseCriteria").innerHTML = getCriteriaList(phase.id)
    .map((item) => `<li>${escapeHTML(item)}</li>`)
    .join("");

  renderPhaseMap();
}

function renderDashboardCharts(records) {
  const performance = getPerformanceStats(records);
  const summary = getSummary(records);
  const emotionSeries = getEmotionSeries(records);
  return `
    <article class="panel chart-panel wide">
      <div class="panel-heading inline-heading">
        <div>
          <p class="eyebrow">Performance</p>
          <h3>Evolução do resultado acumulado</h3>
        </div>
        <span class="badge">${formatCurrency(performance.net)}</span>
      </div>
      ${renderLineChart(getCumulativeSeries(records), "Resultado acumulado")}
    </article>

    <article class="panel chart-panel">
      <div class="panel-heading">
        <p class="eyebrow">Resultado</p>
        <h3>Gains x Losses</h3>
      </div>
      ${renderDonutChart([
        { label: "Gain", value: performance.gains, className: "good" },
        { label: "Loss", value: performance.losses, className: "danger" },
        { label: "Zero", value: performance.zeros, className: "info" },
      ])}
    </article>

    <article class="panel chart-panel">
      <div class="panel-heading">
        <p class="eyebrow">Disciplina</p>
        <h3>Qualidade de execução</h3>
      </div>
      ${renderSegmentedBar([
        { label: "Disciplinados", value: summary.disciplined, className: "good" },
        { label: "Leves", value: summary.light, className: "warn" },
        { label: "Graves", value: summary.severe, className: "danger" },
      ])}
    </article>

    <article class="panel chart-panel">
      <div class="panel-heading">
        <p class="eyebrow">Emocional</p>
        <h3>Nota emocional média</h3>
      </div>
      <div class="emotion-card">
        <strong>${emotionSeries.average.toFixed(1)}</strong>
        <span>média de ${emotionSeries.count} pregões</span>
      </div>
      ${renderLineChart(emotionSeries.series, "Nota emocional")}
    </article>
  `;
}

function renderPhaseQuickFacts(phase) {
  return [
    ["Ativo permitido", phase.asset],
    ["Contrato permitido", phase.contracts],
    ["Operações por dia", getPhaseMaxTrades(phase)],
    ["Perda máxima diária", getPhaseDailyLoss(phase)],
  ]
    .map(([label, value]) => `
      <div class="fact-item">
        <span>${escapeHTML(String(label))}</span>
        <strong>${escapeHTML(String(value))}</strong>
      </div>
    `)
    .join("");
}

function renderPhaseProgress(phaseId, summary) {
  const criteria = getCriteria(phaseId);
  return [
    progressRow("Pregões registrados", summary.total, criteria.minDays, `${summary.total} / ${criteria.minDays}`),
    progressRow("Dias respeitando regra", summary.disciplined, criteria.minDisciplinedDays, `${summary.disciplined} / ${criteria.minDisciplinedDays}`),
    progressRow("Taxa de disciplina", summary.rate, criteria.minRate, `${formatPercent(summary.rate)} / mínimo ${criteria.minRate}%`),
  ].join("");
}

function renderAdvanceReasons(evaluation) {
  if (evaluation.eligible) {
    return `<div class="advance-note good">Você está apto para avançar, mas avance apenas se estiver emocionalmente estável.</div>`;
  }

  const reasons = evaluation.reasons.slice(0, 4);
  return `
    <div class="advance-note warn">
      <strong>Ainda não é hora de avançar</strong>
      <ul>${reasons.map((reason) => `<li>${escapeHTML(reason)}</li>`).join("")}</ul>
    </div>
  `;
}

function renderPhaseMap() {
  document.getElementById("phaseMap").innerHTML = BASE_PHASES.map((phase) => {
    const current = phase.id === state.currentPhaseId ? "current" : "";
    const summary = getPhaseSummary(phase.id);
    return `
      <article class="phase-card ${current}">
        <span class="badge">${phase.title}${current ? " atual" : ""}</span>
        <h4>${escapeHTML(phase.name)}</h4>
        <p>${escapeHTML(phase.objective)}</p>
        <p>${summary.total} pregões registrados · ${formatPercent(summary.rate)} disciplina</p>
      </article>
    `;
  }).join("");
}

function renderPsychologicalNotice() {
  const notice = document.getElementById("psychologicalNotice");
  const lastSevere = [...state.records]
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt))
    .find((record) => record.classification === "grave");

  if (!lastSevere) {
    notice.className = "hidden";
    notice.innerHTML = "";
    return;
  }

  notice.className = "psych-lock";
  notice.innerHTML = `
    <h3>Trava psicológica ativa</h3>
    <p>Hoje não foi um problema de análise, foi um problema de execução. Não avance fase. O foco agora é aceitar perda sem tentar recuperar.</p>
    <p class="metric-note">Última quebra grave: ${formatDate(lastSevere.date)} · ${lastSevere.triggers.map(escapeHTML).join(", ")}</p>
  `;
}

function renderAdvanceCheck() {
  const phase = getCurrentPhase();
  const evaluation = evaluateAdvance(phase.id);
  const result = document.getElementById("advanceResult");
  result.className = `result-panel ${evaluation.eligible ? "good" : "warn"}`;

  if (evaluation.eligible) {
    const canAdvance = phase.id < BASE_PHASES.length;
    result.innerHTML = `
      <h3>Você está apto para avançar</h3>
      <p>Você pode avançar, mas mantenha o foco: a meta não é ganhar mais, é continuar respeitando o plano.</p>
      ${
        canAdvance
          ? '<div class="form-actions"><button id="advancePhaseBtn" class="primary-button" type="button">Confirmo que quero avançar de fase</button></div>'
          : '<p class="metric-note">Você já está na última fase configurada.</p>'
      }
    `;

    const button = document.getElementById("advancePhaseBtn");
    if (button) button.addEventListener("click", requestAdvancePhase);
    return;
  }

  result.innerHTML = `
    <h3>Ainda não é hora de avançar</h3>
    <p>O avanço depende de consistência objetiva, não de lucro isolado.</p>
    <ul>${evaluation.reasons.map((reason) => `<li>${escapeHTML(reason)}</li>`).join("")}</ul>
  `;
}

function requestAdvancePhase() {
  const current = getCurrentPhase();
  const next = BASE_PHASES.find((phase) => phase.id === current.id + 1);
  if (!next) return;

  openModal({
    title: "Confirmar avanço de fase",
    body: `Você vai sair da ${current.title} e iniciar a ${next.title}. O objetivo continua sendo respeitar regra, aceitar loss e encerrar o dia no limite definido.`,
    confirmLabel: "Confirmo que quero avançar de fase",
    onConfirm: () => {
      state.currentPhaseId = next.id;
      saveState();
      resetRecordForm();
      renderAll();
      document.getElementById("advanceResult").className = "hidden";
      showToast(`Fase atual alterada para ${next.title}.`);
    },
  });
}

async function handleRecordSubmit(event) {
  event.preventDefault();
  const record = collectRecordFromForm();
  const duplicate = !editingRecordId
    ? state.records.find((item) => item.date === record.date && Number(item.phaseId) === Number(record.phaseId))
    : null;

  if (duplicate) {
    openModal({
      title: "Registro já existe",
      body: `Já existe um registro para ${formatDate(record.date)} nesta fase. Substituir evita contar o mesmo pregão duas vezes.`,
      confirmLabel: "Substituir registro",
      onConfirm: async () => {
        record.id = duplicate.id;
        record.createdAt = duplicate.createdAt;
        await upsertRecord(record);
      },
    });
    return;
  }

  await upsertRecord(record);
}

function collectRecordFromForm() {
  const now = new Date().toISOString();
  const existing = editingRecordId ? state.records.find((record) => record.id === editingRecordId) : null;
  const record = {
    id: editingRecordId || createId(),
    date: document.getElementById("recordDate").value,
    phaseId: Number(document.getElementById("recordPhase").value),
    asset: document.getElementById("recordAsset").value,
    contracts: toNumber(document.getElementById("recordContracts").value, 1),
    financialResult: toNumber(document.getElementById("recordFinancial").value, 0),
    pointsResult: toNumber(document.getElementById("recordPoints").value, 0),
    outcome: document.getElementById("recordOutcome").value,
    respectedStop: getRadioBoolean("respectedStop"),
    increasedContractToRecover: getRadioBoolean("increasedContract"),
    triedToRecoverLoss: getRadioBoolean("triedRecovery"),
    didAverage: getRadioBoolean("didAverage"),
    tradedMoreThanOnce: getRadioBoolean("tradedMore"),
    movedStopAgainstPlan: getRadioBoolean("movedStop"),
    followedPlan: getRadioBoolean("followedPlan"),
    emotionalScore: toNumber(document.getElementById("recordEmotion").value, 5),
    notes: document.getElementById("recordNotes").value.trim(),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  return classifyRecord(record);
}

async function upsertRecord(record) {
  const classified = classifyRecord(record);
  showToast("Salvando...");

  try {
    const savedRecord = isCloudMode() ? await saveCloudRecord(classified) : classified;
    const index = state.records.findIndex((item) => item.id === savedRecord.id);

    if (index >= 0) {
      state.records[index] = savedRecord;
    } else {
      state.records.push(savedRecord);
    }

    if (!isCloudMode()) saveState();
    editingRecordId = null;
    resetRecordForm();
    renderAll();
    renderRecordFeedback(savedRecord);
    showToast(isCloudMode() ? "Salvo com sucesso na nuvem." : "Salvo com sucesso no modo local.");
  } catch (error) {
    console.error("Erro ao salvar registro.", error);
    showToast("Erro ao salvar registro.");
  }
}

async function loadCloudRecords() {
  if (!isCloudMode()) return;
  setAuthLoading(true, "Carregando histórico...");

  try {
    const { data, error } = await supabase
      .from("trading_logs")
      .select("*")
      .order("data", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) throw error;
    state.records = (data || []).map(fromSupabaseRow).filter(Boolean);
    resetRecordForm();
    clearRecordFeedback();
    renderAll();
    setAuthMessage("Sincronizado na nuvem.");
  } catch (error) {
    console.error("Erro ao carregar histórico.", error);
    showToast("Erro de conexão com Supabase.");
    setAuthMessage("Erro de conexão com Supabase. Modo local preservado no navegador.");
  } finally {
    setAuthLoading(false);
  }
}

async function saveCloudRecord(record) {
  if (!isCloudMode()) return record;
  const row = toSupabaseRow(record);
  const { data, error } = await supabase
    .from("trading_logs")
    .upsert(row, { onConflict: "id" })
    .select("*")
    .single();

  if (error) throw error;
  return fromSupabaseRow(data);
}

async function deleteCloudRecord(recordId) {
  if (!isCloudMode()) return;
  const { error } = await supabase
    .from("trading_logs")
    .delete()
    .eq("id", recordId)
    .eq("user_id", authState.user.id);

  if (error) throw error;
}

async function clearCloudRecords() {
  if (!isCloudMode()) return;
  const { error } = await supabase
    .from("trading_logs")
    .delete()
    .eq("user_id", authState.user.id);

  if (error) throw error;
}

async function insertRecordsInCloud(records) {
  if (!isCloudMode()) throw new Error("Sem usuário logado");
  if (!records.length) return [];

  const rows = records.map((record) => toSupabaseRow(classifyRecord(record)));
  const { data, error } = await supabase
    .from("trading_logs")
    .upsert(rows, { onConflict: "id" })
    .select("*");

  if (error) throw error;
  return (data || []).map(fromSupabaseRow).filter(Boolean);
}

function toSupabaseRow(record) {
  const classified = classifyRecord(record);
  const now = new Date().toISOString();
  return {
    id: classified.id,
    user_id: authState.user.id,
    data: classified.date,
    fase: Number(classified.phaseId),
    ativo: classified.asset,
    contratos: Number(classified.contracts),
    resultado_financeiro: Number(classified.financialResult),
    resultado_pontos: Number(classified.pointsResult),
    tipo_resultado: classified.outcome,
    respeitou_stop: Boolean(classified.respectedStop),
    aumentou_contrato: Boolean(classified.increasedContractToRecover),
    tentou_recuperar: Boolean(classified.triedToRecoverLoss),
    fez_preco_medio: Boolean(classified.didAverage),
    operou_mais_de_uma_vez: Boolean(classified.tradedMoreThanOnce),
    mexeu_stop: Boolean(classified.movedStopAgainstPlan),
    seguiu_plano: Boolean(classified.followedPlan),
    nota_emocional: Number(classified.emotionalScore),
    observacao: classified.notes || "",
    classificacao: classified.classification,
    quebra_grave: Boolean(classified.severeBreak),
    created_at: classified.createdAt || now,
    updated_at: now,
  };
}

function fromSupabaseRow(row) {
  if (!row) return null;
  return normalizeRecord({
    id: row.id,
    date: row.data,
    phaseId: row.fase,
    asset: row.ativo,
    contracts: row.contratos,
    financialResult: row.resultado_financeiro,
    pointsResult: row.resultado_pontos,
    outcome: row.tipo_resultado,
    respectedStop: row.respeitou_stop,
    increasedContractToRecover: row.aumentou_contrato,
    triedToRecoverLoss: row.tentou_recuperar,
    didAverage: row.fez_preco_medio,
    tradedMoreThanOnce: row.operou_mais_de_uma_vez,
    movedStopAgainstPlan: row.mexeu_stop,
    followedPlan: row.seguiu_plano,
    emotionalScore: row.nota_emocional,
    notes: row.observacao || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function renderRecordFeedback(record) {
  const feedback = document.getElementById("recordFeedback");
  const isDisciplined = record.classification === "disciplinado";
  const isLight = record.classification === "leve";
  const title = isDisciplined
    ? "Dia disciplinado"
    : isLight
      ? "Dia com quebra leve"
      : "Dia com quebra grave";

  const details = isDisciplined
    ? ["Execução registrada dentro das regras da fase.", "Perder dentro da regra continua sendo uma operação correta."]
    : [...record.triggers, ...record.lightReasons];

  const lockMessage = record.classification === "grave"
    ? `<p><strong>Hoje não foi um problema de análise, foi um problema de execução. Não avance fase. O foco agora é aceitar perda sem tentar recuperar.</strong></p>`
    : "";

  feedback.className = `feedback-card ${isDisciplined ? "good" : isLight ? "warn" : "danger"}`;
  feedback.innerHTML = `
    <h3>${title}</h3>
    ${lockMessage}
    <ul>${details.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
  `;
}

function clearRecordFeedback() {
  const feedback = document.getElementById("recordFeedback");
  feedback.className = "hidden";
  feedback.innerHTML = "";
}

function resetRecordForm() {
  const phase = getCurrentPhase();
  document.getElementById("formTitle").textContent = "Registrar pregão";
  document.getElementById("cancelEditBtn").classList.add("hidden");
  document.getElementById("recordForm").reset();
  document.getElementById("recordDate").value = todayISO();
  document.getElementById("recordPhase").value = String(state.currentPhaseId);
  document.getElementById("recordAsset").value = phase.assetValue || state.settings.ativoPreferido || "WDO";
  document.getElementById("recordContracts").value = phase.contractLimit || 1;
  document.getElementById("recordFinancial").value = "0";
  document.getElementById("recordPoints").value = "0";
  document.getElementById("recordEmotion").value = "5";
  document.getElementById("emotionOutput").textContent = "5";
  setRadioBoolean("respectedStop", true);
  setRadioBoolean("increasedContract", false);
  setRadioBoolean("triedRecovery", false);
  setRadioBoolean("didAverage", false);
  setRadioBoolean("tradedMore", false);
  setRadioBoolean("movedStop", false);
  setRadioBoolean("followedPlan", true);
}

function startEditRecord(recordId) {
  const record = state.records.find((item) => item.id === recordId);
  if (!record) return;
  editingRecordId = record.id;

  document.getElementById("formTitle").textContent = "Editar registro";
  document.getElementById("cancelEditBtn").classList.remove("hidden");
  document.getElementById("recordDate").value = record.date;
  document.getElementById("recordPhase").value = String(record.phaseId);
  document.getElementById("recordAsset").value = record.asset;
  document.getElementById("recordContracts").value = record.contracts;
  document.getElementById("recordFinancial").value = record.financialResult;
  document.getElementById("recordPoints").value = record.pointsResult;
  document.getElementById("recordOutcome").value = record.outcome;
  document.getElementById("recordEmotion").value = record.emotionalScore;
  document.getElementById("emotionOutput").textContent = record.emotionalScore;
  document.getElementById("recordNotes").value = record.notes || "";

  setRadioBoolean("respectedStop", record.respectedStop);
  setRadioBoolean("increasedContract", record.increasedContractToRecover);
  setRadioBoolean("triedRecovery", record.triedToRecoverLoss);
  setRadioBoolean("didAverage", record.didAverage);
  setRadioBoolean("tradedMore", record.tradedMoreThanOnce);
  setRadioBoolean("movedStop", record.movedStopAgainstPlan);
  setRadioBoolean("followedPlan", record.followedPlan);

  clearRecordFeedback();
  switchView("registro");
}

function requestDeleteRecord(recordId) {
  const record = state.records.find((item) => item.id === recordId);
  if (!record) return;

  openModal({
    title: "Excluir registro",
    body: `Excluir o pregão de ${formatDate(record.date)} remove este dia dos cálculos de disciplina e avanço de fase.`,
    confirmLabel: "Excluir registro",
    danger: true,
    onConfirm: async () => {
      showToast("Salvando...");
      try {
        if (isCloudMode()) {
          await deleteCloudRecord(recordId);
        }
        state.records = state.records.filter((item) => item.id !== recordId);
        if (!isCloudMode()) saveState();
        renderAll();
        showToast("Registro excluído.");
      } catch (error) {
        console.error("Erro ao excluir registro.", error);
        showToast("Erro ao excluir registro.");
      }
    },
  });
}

function renderHistory() {
  const tbody = document.getElementById("historyBody");
  const empty = document.getElementById("emptyHistory");
  const phaseFilter = document.getElementById("filterPhase").value || "todos";
  const disciplineFilter = document.getElementById("filterDiscipline").value || "todos";
  const assetFilter = document.getElementById("filterAsset").value || "todos";

  const records = state.records
    .filter((record) => phaseFilter === "todos" || String(record.phaseId) === phaseFilter)
    .filter((record) => disciplineFilter === "todos" || record.classification === disciplineFilter)
    .filter((record) => assetFilter === "todos" || record.asset === assetFilter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const filteredSummary = getSummary(records);
  const filteredPerformance = getPerformanceStats(records);

  document.getElementById("historySummary").innerHTML = [
    metricCard("Registros filtrados", records.length, "Base atual da tabela"),
    metricCard("Resultado líquido do filtro", formatCurrency(filteredPerformance.net), "Soma dos resultados filtrados", filteredPerformance.net >= 0 ? "good" : "danger"),
    metricCard("Taxa de acerto do filtro", formatPercent(filteredPerformance.winRate), `${filteredPerformance.gains} gains · ${filteredPerformance.losses} losses`, "info"),
    metricCard("Taxa de disciplina do filtro", formatPercent(filteredSummary.rate), `${filteredSummary.disciplined} disciplinados`, filteredSummary.rate >= 75 ? "good" : "warn"),
  ].join("");

  empty.classList.toggle("hidden", records.length > 0);
  tbody.innerHTML = records.map((record) => {
    const phase = getPhase(record.phaseId);
    return `
      <tr>
        <td>${formatDate(record.date)}</td>
        <td>${phase.title}</td>
        <td>${escapeHTML(record.asset)}</td>
        <td>${record.contracts}</td>
        <td class="${getResultClass(record.financialResult)}">${formatCurrency(record.financialResult)}</td>
        <td>${formatNumber(record.pointsResult)}</td>
        <td>${outcomeChip(record.outcome)}</td>
        <td><span class="discipline-pill ${record.classification}">${formatClassification(record.classification)}</span></td>
        <td>${record.emotionalScore}/10</td>
        <td>${record.severeBreak ? "Sim" : "Não"}</td>
        <td>
          <div class="row-actions">
            <button class="tiny-button" type="button" data-action="edit" data-id="${record.id}">Editar</button>
            <button class="tiny-button danger" type="button" data-action="delete" data-id="${record.id}">Excluir</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderStats() {
  const all = getSummary(state.records);
  const current = getPhaseSummary(state.currentPhaseId);
  const performance = getPerformanceStats(state.records);
  const emotion = getEmotionStats(state.records);
  const worstTrigger = getWorstTrigger();

  document.getElementById("statsCards").innerHTML = [
    metricCard("Resultado líquido", formatCurrency(performance.net), "Resultado acumulado", performance.net >= 0 ? "good" : "danger"),
    metricCard("Média por dia", formatCurrency(performance.averageDay), "Resultado médio por pregão", performance.averageDay >= 0 ? "info" : "warn"),
    metricCard("Melhor dia", formatCurrency(performance.bestDay), "Maior resultado registrado", performance.bestDay > 0 ? "good" : ""),
    metricCard("Pior dia", formatCurrency(performance.worstDay), "Maior perda registrada", performance.worstDay < 0 ? "danger" : ""),
    metricCard("Taxa geral de disciplina", formatPercent(all.rate), `Meta pessoal: ${state.settings.metaMinimaDisciplina}%`, all.rate >= state.settings.metaMinimaDisciplina ? "good" : "warn"),
    metricCard("Taxa da fase atual", formatPercent(current.rate), getCurrentPhase().name, current.rate >= getCriteria(state.currentPhaseId).minRate ? "good" : "warn"),
    metricCard("Média emocional", emotion.average.toFixed(1), "Escala de 0 a 10", emotion.average >= 7 ? "good" : emotion.average >= 5 ? "info" : "warn"),
    metricCard("Pior gatilho", worstTrigger.short, worstTrigger.count ? `${worstTrigger.count} ocorrência(s)` : "Sem ocorrências graves", worstTrigger.count ? "danger" : "good"),
  ].join("");

  document.getElementById("statsDetails").innerHTML = `
    <article class="panel stats-section">
      <div class="panel-heading">
        <p class="eyebrow">Performance</p>
        <h3>Resultado e sequência</h3>
      </div>
      <div class="stats-list">
        ${statsRow("Total ganho", formatCurrency(performance.totalWon))}
        ${statsRow("Total perdido", formatCurrency(performance.totalLost))}
        ${statsRow("Maior sequência de gains", `${performance.bestGainStreak} dia(s)`)}
        ${statsRow("Maior sequência de losses", `${performance.worstLossStreak} dia(s)`)}
      </div>
    </article>

    <article class="panel stats-section">
      <div class="panel-heading">
        <p class="eyebrow">Disciplina</p>
        <h3>Falhas de execução</h3>
      </div>
      <div class="stats-list">
        ${statsRow("Dias disciplinados", all.disciplined)}
        ${statsRow("Quebras leves", all.light)}
        ${statsRow("Quebras graves", all.severe)}
        ${statsRow("Principal gatilho", worstTrigger.count ? worstTrigger.label : "Nenhum gatilho grave registrado")}
      </div>
    </article>

    <article class="panel stats-section">
      <div class="panel-heading">
        <p class="eyebrow">Emocional</p>
        <h3>Nota e quebra de regra</h3>
      </div>
      <div class="stats-list">
        ${statsRow("Melhor nota", emotion.best)}
        ${statsRow("Pior nota", emotion.worst)}
        ${statsRow("Quebras em dias de nota baixa", `${emotion.lowEmotionBreakRate}%`)}
        ${statsRow("Insight", emotion.insight)}
      </div>
    </article>
  `;

  document.getElementById("worstTriggerTitle").textContent = worstTrigger.count
    ? `Seu maior gatilho atual é ${worstTrigger.label}.`
    : "Nenhum gatilho grave registrado";
  document.getElementById("worstTriggerText").textContent = worstTrigger.count
    ? "Esse padrão bloqueia avanço de fase porque transforma loss aceito em tentativa de recuperação."
    : "Até agora, não há registros de recuperação, aumento de mão, preço médio, excesso de operações ou stop desrespeitado.";

  document.getElementById("statsReading").textContent = getStatsReading(all, current);
}

function renderSettings() {
  document.getElementById("settingBankroll").value = state.settings.bancaInicial;
  document.getElementById("settingPreferredAsset").value = state.settings.ativoPreferido;
  document.getElementById("settingMaxLoss").value = state.settings.perdaMaxDiaria;
  document.getElementById("settingMaxTrades").value = state.settings.maxOperacoesDia;
  document.getElementById("settingMinDiscipline").value = state.settings.metaMinimaDisciplina;

  document.getElementById("phaseCriteriaEditor").innerHTML = BASE_PHASES.map((phase) => {
    const criteria = getCriteria(phase.id);
    return `
      <details ${phase.id === state.currentPhaseId ? "open" : ""}>
        <summary>${phase.title} — ${escapeHTML(phase.name)}</summary>
        <div class="criteria-fields" data-phase-id="${phase.id}">
          <label>
            <span>Mínimo de pregões</span>
            <input data-criteria="minDays" type="number" min="1" step="1" value="${criteria.minDays}" />
          </label>
          <label>
            <span>Dias respeitando regra</span>
            <input data-criteria="minDisciplinedDays" type="number" min="0" step="1" value="${criteria.minDisciplinedDays}" />
          </label>
          <label>
            <span>Máximo de dias com quebra</span>
            <input data-criteria="maxBreakDays" type="number" min="0" step="1" value="${criteria.maxBreakDays ?? ""}" placeholder="Sem limite" />
          </label>
          <label>
            <span>Taxa mínima de disciplina</span>
            <input data-criteria="minRate" type="number" min="0" max="100" step="1" value="${criteria.minRate}" />
          </label>
          <div class="criteria-checks">
            <label class="check-row">
              <input data-criteria="requiresNoRecoveryContractIncrease" type="checkbox" ${criteria.requiresNoRecoveryContractIncrease ? "checked" : ""} />
              Bloquear avanço se houve aumento de contrato para recuperar loss
            </label>
            <label class="check-row">
              <input data-criteria="requiresNoRecoveryAttempt" type="checkbox" ${criteria.requiresNoRecoveryAttempt ? "checked" : ""} />
              Bloquear avanço se houve tentativa de recuperação após loss
            </label>
            <label class="check-row">
              <input data-criteria="requiresNoSevereBreaks" type="checkbox" ${criteria.requiresNoSevereBreaks ? "checked" : ""} />
              Bloquear avanço se houve qualquer quebra grave
            </label>
          </div>
        </div>
      </details>
    `;
  }).join("");
}

function handleSettingsSubmit(event) {
  event.preventDefault();
  const criteria = {};

  document.querySelectorAll(".criteria-fields").forEach((group) => {
    const phaseId = group.dataset.phaseId;
    const readInput = (key) => group.querySelector(`[data-criteria="${key}"]`);
    const maxBreakValue = readInput("maxBreakDays").value;
    criteria[phaseId] = {
      minDays: Math.max(1, Math.round(toNumber(readInput("minDays").value, 20))),
      minDisciplinedDays: Math.max(0, Math.round(toNumber(readInput("minDisciplinedDays").value, 0))),
      maxBreakDays: maxBreakValue === "" ? null : Math.max(0, Math.round(toNumber(maxBreakValue, 0))),
      minRate: clampNumber(Math.round(toNumber(readInput("minRate").value, 75)), 0, 100),
      requiresNoRecoveryContractIncrease: readInput("requiresNoRecoveryContractIncrease").checked,
      requiresNoRecoveryAttempt: readInput("requiresNoRecoveryAttempt").checked,
      requiresNoSevereBreaks: readInput("requiresNoSevereBreaks").checked,
    };
  });

  state.settings = {
    ...state.settings,
    bancaInicial: document.getElementById("settingBankroll").value,
    ativoPreferido: document.getElementById("settingPreferredAsset").value,
    perdaMaxDiaria: toNumber(document.getElementById("settingMaxLoss").value, 0),
    maxOperacoesDia: Math.max(1, Math.round(toNumber(document.getElementById("settingMaxTrades").value, 1))),
    metaMinimaDisciplina: clampNumber(Math.round(toNumber(document.getElementById("settingMinDiscipline").value, 75)), 0, 100),
    phaseCriteria: criteria,
  };

  saveState();
  renderAll();
  showToast("Configurações salvas.");
}

function classifyRecord(record) {
  const phase = getPhase(record.phaseId);
  const severeTriggers = [];
  const lightReasons = [];

  if (!record.respectedStop) severeTriggers.push("Desrespeitou o stop.");
  if (record.increasedContractToRecover) severeTriggers.push("Aumentou contrato para recuperar loss.");
  if (record.triedToRecoverLoss) severeTriggers.push("Tentou recuperar loss.");
  if (record.didAverage) severeTriggers.push("Fez preço médio.");
  if (record.tradedMoreThanOnce) severeTriggers.push("Operou mais de uma vez no dia.");
  if (record.movedStopAgainstPlan) severeTriggers.push("Mexeu no stop contra o plano.");

  if (!record.followedPlan) lightReasons.push("Não seguiu o plano do dia.");
  if (Number(record.contracts) > Number(phase.contractLimit || 1) && !record.increasedContractToRecover) {
    lightReasons.push("Contratos acima do permitido na fase.");
  }
  if (phase.assetValue && record.asset !== phase.assetValue) {
    lightReasons.push("Ativo fora do previsto para a fase.");
  }

  const severeBreak = severeTriggers.length > 0;
  const classification = !severeBreak && lightReasons.length === 0 && record.followedPlan ? "disciplinado" : severeBreak ? "grave" : "leve";

  return {
    ...record,
    classification,
    severeBreak,
    triggers: severeTriggers,
    lightReasons,
  };
}

function evaluateAdvance(phaseId) {
  const criteria = getCriteria(phaseId);
  const records = getRecordsForPhase(phaseId);
  const summary = getSummary(records);
  const reasons = [];
  const severeCount = records.filter((record) => record.severeBreak).length;
  const recoveryContractDays = records.filter((record) => record.increasedContractToRecover).length;
  const recoveryAttemptDays = records.filter((record) => record.triedToRecoverLoss).length;

  if (summary.total < criteria.minDays) {
    reasons.push(`Faltam ${criteria.minDays - summary.total} pregões para completar ${criteria.minDays} dias.`);
  }

  if (summary.disciplined < criteria.minDisciplinedDays) {
    reasons.push(`Faltam ${criteria.minDisciplinedDays - summary.disciplined} dias respeitando todas as regras.`);
  }

  if (criteria.maxBreakDays !== null && criteria.maxBreakDays !== undefined && summary.breaks > criteria.maxBreakDays) {
    reasons.push(`Há ${summary.breaks} dias com quebra de regra; o máximo permitido é ${criteria.maxBreakDays}.`);
  }

  if (summary.rate < criteria.minRate) {
    reasons.push(`Taxa de disciplina atual está em ${formatPercent(summary.rate)}, mínimo exigido é ${criteria.minRate}%.`);
  }

  if (criteria.requiresNoRecoveryContractIncrease && recoveryContractDays > 0) {
    reasons.push(`Houve ${recoveryContractDays} dia(s) com aumento de contrato para recuperar loss.`);
  }

  if (criteria.requiresNoRecoveryAttempt && recoveryAttemptDays > 0) {
    reasons.push(`Houve ${recoveryAttemptDays} dia(s) com tentativa de recuperação após loss.`);
  }

  if (criteria.requiresNoSevereBreaks && severeCount > 0) {
    reasons.push(`Houve ${severeCount} quebra(s) grave(s); esta fase exige nenhuma quebra grave.`);
  }

  if (reasons.length > 0) {
    reasons.push("Você ainda não demonstrou consistência suficiente.");
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

function getCriteriaList(phaseId) {
  const criteria = getCriteria(phaseId);
  const items = [
    `Mínimo de ${criteria.minDays} pregões registrados.`,
    `Pelo menos ${criteria.minDisciplinedDays} dias respeitando todas as regras.`,
    `Taxa mínima de disciplina: ${criteria.minRate}%.`,
  ];

  if (criteria.maxBreakDays !== null && criteria.maxBreakDays !== undefined) {
    items.push(`No máximo ${criteria.maxBreakDays} dias com quebra de regra.`);
  }
  if (criteria.requiresNoRecoveryContractIncrease) {
    items.push("Nenhum dia com aumento de contrato para recuperar loss.");
  }
  if (criteria.requiresNoRecoveryAttempt) {
    items.push("Nenhum dia com tentativa de recuperação após loss.");
  }
  if (criteria.requiresNoSevereBreaks) {
    items.push("Nenhuma quebra grave.");
  }

  return items;
}

function getWorstTrigger() {
  const counts = {
    triedToRecoverLoss: 0,
    increasedContractToRecover: 0,
    didAverage: 0,
    tradedMoreThanOnce: 0,
    stopViolation: 0,
  };

  state.records.forEach((record) => {
    if (record.triedToRecoverLoss) counts.triedToRecoverLoss += 1;
    if (record.increasedContractToRecover) counts.increasedContractToRecover += 1;
    if (record.didAverage) counts.didAverage += 1;
    if (record.tradedMoreThanOnce) counts.tradedMoreThanOnce += 1;
    if (!record.respectedStop || record.movedStopAgainstPlan) counts.stopViolation += 1;
  });

  const [key, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const label = TRIGGER_LABELS[key];
  return {
    key,
    count,
    label,
    short: count ? label.split(" ").slice(0, 3).join(" ") : "Nenhum",
  };
}

function getStatsReading(all, current) {
  if (!all.total) {
    return "Comece registrando pregões reais do seu comportamento. O painel só considera avanço quando existe histórico suficiente.";
  }

  if (all.severe > 0) {
    return "Há quebra grave no histórico. Antes de pensar em próxima fase, reduza o problema para uma regra simples: tomou loss, encerrou.";
  }

  if (current.total < getCriteria(state.currentPhaseId).minDays) {
    return "A fase atual ainda precisa de amostra. Registre pregões suficientes antes de avaliar prontidão.";
  }

  return "O histórico atual mostra controle de execução. Mantenha o mesmo tamanho de mão e continue tratando loss dentro da regra como operação correta.";
}

function exportData() {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: "Controle de Disciplina Trader",
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `controle-disciplina-trader-${todayISO()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast("Arquivo JSON exportado.");
}

function handleImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const candidate = parsed.data && parsed.data.records ? parsed.data : parsed;
      pendingImportState = normalizeState(candidate);
      openModal({
        title: "Importar dados",
        body: isCloudMode()
          ? "A importação envia os registros do JSON para o Supabase e atualiza a base carregada na tela. Exporte um backup antes se quiser manter o estado atual."
          : "A importação substitui os registros e configurações atuais deste navegador. Exporte um backup antes se quiser manter o estado atual.",
        confirmLabel: "Importar JSON",
        onConfirm: async () => {
          try {
            showToast("Salvando...");
            if (isCloudMode()) {
              const importedRecords = await insertRecordsInCloud(pendingImportState.records);
              state = {
                ...state,
                currentPhaseId: pendingImportState.currentPhaseId,
                settings: pendingImportState.settings,
                records: mergeRecordsById(state.records, importedRecords),
              };
              saveState({ includeRecords: false });
              showToast(`${importedRecords.length} registro(s) importado(s) para a nuvem.`);
            } else {
              state = pendingImportState;
              saveState();
              showToast("Dados importados para o modo local.");
            }
            pendingImportState = null;
            resetRecordForm();
            clearRecordFeedback();
            renderAll();
          } catch (error) {
            console.error("Erro ao importar dados.", error);
            showToast("Erro ao importar JSON.");
          }
        },
      });
    } catch (error) {
      showToast("JSON inválido. Nenhum dado foi importado.");
    }
  };
  reader.readAsText(file);
}

async function migrateLocalHistoryToCloud() {
  if (!isCloudMode()) {
    showToast("Sem usuário logado. Faça login para migrar o histórico local.");
    setAuthMessage("Sem usuário logado. Modo local ativo.");
    return;
  }

  const localRecords = loadLocalStateSnapshot().records;
  if (!localRecords.length) {
    showToast("Nenhum registro local encontrado.");
    return;
  }

  try {
    showToast("Salvando...");
    const migratedRecords = await insertRecordsInCloud(localRecords);
    state.records = mergeRecordsById(state.records, migratedRecords);
    renderAll();
    showToast(`${migratedRecords.length} registro(s) migrado(s) para a nuvem.`);
  } catch (error) {
    console.error("Erro ao migrar histórico local.", error);
    showToast("Erro ao migrar histórico local para a nuvem.");
  }
}

function mergeRecordsById(currentRecords, incomingRecords) {
  const recordsById = new Map();
  [...currentRecords, ...incomingRecords].forEach((record) => {
    recordsById.set(record.id, classifyRecord(record));
  });
  return [...recordsById.values()].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
}

function requestClearData() {
  openModal({
    title: "Limpar todos os dados",
    body: "Esta ação apaga fase atual, registros, histórico e configurações salvos neste navegador.",
    confirmLabel: "Limpar dados",
    danger: true,
    requiredText: "LIMPAR",
    onConfirm: async () => {
      try {
        showToast("Salvando...");
        if (isCloudMode()) await clearCloudRecords();
        state = createDefaultState();
        localStorage.removeItem(STORAGE_KEY);
        saveState();
        editingRecordId = null;
        resetRecordForm();
        clearRecordFeedback();
        renderAll();
        showToast("Todos os dados foram limpos.");
      } catch (error) {
        console.error("Erro ao limpar dados.", error);
        showToast("Erro ao limpar dados.");
      }
    },
  });
}

function openModal({ title, body, confirmLabel, onConfirm, danger = false, requiredText = "" }) {
  modalConfirmHandler = onConfirm;
  modalRequiredText = requiredText;
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = `<p>${escapeHTML(body)}</p>`;
  const confirmButton = document.getElementById("modalConfirmBtn");
  confirmButton.textContent = confirmLabel || "Confirmar";
  confirmButton.className = danger ? "danger-button" : "primary-button";

  const requiredWrap = document.getElementById("modalRequiredWrap");
  const requiredInput = document.getElementById("modalRequiredInput");
  if (requiredText) {
    requiredWrap.classList.remove("hidden");
    document.getElementById("modalRequiredLabel").textContent = `Digite ${requiredText} para confirmar`;
    requiredInput.value = "";
  } else {
    requiredWrap.classList.add("hidden");
    requiredInput.value = "";
  }

  document.getElementById("modalBackdrop").classList.remove("hidden");
  updateModalConfirmState();
  if (requiredText) requiredInput.focus();
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.add("hidden");
  modalConfirmHandler = null;
  modalRequiredText = "";
}

function updateModalConfirmState() {
  const confirmButton = document.getElementById("modalConfirmBtn");
  if (!modalRequiredText) {
    confirmButton.disabled = false;
    return;
  }
  confirmButton.disabled = document.getElementById("modalRequiredInput").value.trim() !== modalRequiredText;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.add("hidden"), 3200);
}

function progressRow(label, value, target, valueLabel) {
  const ratio = target > 0 ? clampNumber((Number(value) / Number(target)) * 100, 0, 100) : 0;
  return `
    <div class="progress-row">
      <div>
        <span>${escapeHTML(label)}</span>
        <strong>${escapeHTML(valueLabel)}</strong>
      </div>
      <div class="progress-track" aria-hidden="true">
        <span style="width: ${ratio}%"></span>
      </div>
    </div>
  `;
}

function renderLineChart(series, label) {
  if (!series.length) {
    return `<div class="chart-empty">Sem registros suficientes para ${escapeHTML(label.toLowerCase())}.</div>`;
  }

  const width = 420;
  const height = 150;
  const padding = 14;
  const values = series.map((item) => Number(item.value) || 0);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  const range = max - min || 1;
  const points = series
    .map((item, index) => {
      const x = padding + (index / Math.max(series.length - 1, 1)) * (width - padding * 2);
      const y = height - padding - ((Number(item.value) - min) / range) * (height - padding * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const last = series[series.length - 1];

  return `
    <div class="line-chart">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(label)}">
        <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" />
        <polyline points="${points}" />
      </svg>
      <div class="chart-caption">
        <span>${escapeHTML(formatDate(last.date || todayISO()))}</span>
        <strong>${escapeHTML(String(last.display ?? formatNumber(last.value)))}</strong>
      </div>
    </div>
  `;
}

function renderDonutChart(items) {
  const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0);
  if (!total) return `<div class="chart-empty">Sem resultados registrados.</div>`;
  const primary = items.find((item) => item.value > 0) || items[0];
  return `
    <div class="donut-layout">
      <div class="donut-ring ${primary.className}" style="--value: ${(primary.value / total) * 100}">
        <strong>${formatPercent((primary.value / total) * 100)}</strong>
        <span>${escapeHTML(primary.label)}</span>
      </div>
      <div class="chart-legend">
        ${items.map((item) => legendItem(item.label, item.value, item.className)).join("")}
      </div>
    </div>
  `;
}

function renderSegmentedBar(items) {
  const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0);
  if (!total) return `<div class="chart-empty">Sem registros de disciplina.</div>`;
  return `
    <div class="segmented-bar">
      <div class="segments">
        ${items
          .map((item) => `<span class="${item.className}" style="width: ${(item.value / total) * 100}%"></span>`)
          .join("")}
      </div>
      <div class="chart-legend">
        ${items.map((item) => legendItem(item.label, item.value, item.className)).join("")}
      </div>
    </div>
  `;
}

function legendItem(label, value, className) {
  return `
    <div class="legend-item">
      <span class="legend-dot ${className}"></span>
      <span>${escapeHTML(label)}</span>
      <strong>${value}</strong>
    </div>
  `;
}

function statsRow(label, value) {
  return `
    <div class="stats-row">
      <span>${escapeHTML(String(label))}</span>
      <strong>${escapeHTML(String(value))}</strong>
    </div>
  `;
}

function outcomeChip(outcome) {
  return `<span class="outcome-pill ${escapeHTML(outcome)}">${formatOutcome(outcome)}</span>`;
}

function getResultClass(value) {
  const number = Number(value || 0);
  if (number > 0) return "result-positive";
  if (number < 0) return "result-negative";
  return "result-zero";
}

function metricCard(label, value, note = "", variant = "") {
  const valueClass = String(value).length > 24 ? "metric-value long-value" : "metric-value";
  return `
    <article class="metric-card ${variant}">
      <div class="metric-label">${escapeHTML(String(label))}</div>
      <div class="${valueClass}">${escapeHTML(String(value))}</div>
      ${note ? `<div class="metric-note">${escapeHTML(String(note))}</div>` : ""}
    </article>
  `;
}

function getCurrentPhase() {
  return getPhase(state.currentPhaseId);
}

function getPhase(phaseId) {
  return BASE_PHASES.find((phase) => phase.id === Number(phaseId)) || BASE_PHASES[0];
}

function getCriteria(phaseId) {
  const phase = getPhase(phaseId);
  return {
    ...phase.criteria,
    ...(state.settings.phaseCriteria?.[phase.id] || state.settings.phaseCriteria?.[String(phase.id)] || {}),
  };
}

function getRecordsForPhase(phaseId) {
  return state.records.filter((record) => Number(record.phaseId) === Number(phaseId));
}

function getPhaseSummary(phaseId) {
  return getSummary(getRecordsForPhase(phaseId));
}

function getSummary(records) {
  const total = records.length;
  const disciplined = records.filter((record) => record.classification === "disciplinado").length;
  const light = records.filter((record) => record.classification === "leve").length;
  const severe = records.filter((record) => record.classification === "grave").length;
  const breaks = light + severe;
  const rate = total ? (disciplined / total) * 100 : 0;
  return { total, disciplined, light, severe, breaks, rate };
}

function getPerformanceStats(records) {
  const sorted = sortRecordsAsc(records);
  const total = sorted.length;
  const gains = sorted.filter((record) => Number(record.financialResult) > 0).length;
  const losses = sorted.filter((record) => Number(record.financialResult) < 0).length;
  const zeros = sorted.filter((record) => Number(record.financialResult) === 0).length;
  const totalWon = sorted
    .filter((record) => Number(record.financialResult) > 0)
    .reduce((sum, record) => sum + Number(record.financialResult || 0), 0);
  const totalLost = sorted
    .filter((record) => Number(record.financialResult) < 0)
    .reduce((sum, record) => sum + Number(record.financialResult || 0), 0);
  const net = totalWon + totalLost;
  const operatedDays = gains + losses + zeros;
  const winRate = operatedDays ? (gains / operatedDays) * 100 : 0;
  const averageDay = total ? net / total : 0;
  const bestDay = sorted.reduce((best, record) => Math.max(best, Number(record.financialResult || 0)), 0);
  const worstDay = sorted.reduce((worst, record) => Math.min(worst, Number(record.financialResult || 0)), 0);

  return {
    total,
    gains,
    losses,
    zeros,
    totalWon,
    totalLost,
    net,
    winRate,
    averageDay,
    bestDay,
    worstDay,
    bestGainStreak: getLongestStreak(sorted, (record) => Number(record.financialResult) > 0),
    worstLossStreak: getLongestStreak(sorted, (record) => Number(record.financialResult) < 0),
  };
}

function getEfficiencyStatus(rate) {
  if (rate < 60) return { label: "Ruim", variant: "danger" };
  if (rate < 75) return { label: "Em evolução", variant: "warn" };
  if (rate < 90) return { label: "Boa", variant: "good" };
  return { label: "Excelente", variant: "good" };
}

function getCumulativeSeries(records) {
  let running = 0;
  return sortRecordsAsc(records).map((record) => {
    running += Number(record.financialResult || 0);
    return {
      date: record.date,
      value: running,
      display: formatCurrency(running),
    };
  });
}

function getEmotionSeries(records) {
  const series = sortRecordsAsc(records).map((record) => ({
    date: record.date,
    value: Number(record.emotionalScore || 0),
    display: `${record.emotionalScore}/10`,
  }));
  const average = series.length ? series.reduce((sum, item) => sum + item.value, 0) / series.length : 0;
  return { series, average, count: series.length };
}

function getEmotionStats(records) {
  if (!records.length) {
    return {
      average: 0,
      best: "-",
      worst: "-",
      lowEmotionBreakRate: 0,
      insight: "Registre pregões para avaliar a relação entre emoção e quebra de regra.",
    };
  }

  const scores = records.map((record) => Number(record.emotionalScore || 0));
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const lowEmotionRecords = records.filter((record) => Number(record.emotionalScore || 0) <= 4);
  const lowEmotionBreaks = lowEmotionRecords.filter((record) => record.classification !== "disciplinado").length;
  const lowEmotionBreakRate = lowEmotionRecords.length ? Math.round((lowEmotionBreaks / lowEmotionRecords.length) * 100) : 0;

  return {
    average,
    best: Math.max(...scores),
    worst: Math.min(...scores),
    lowEmotionBreakRate,
    insight: lowEmotionBreakRate >= 50
      ? "Seus piores dias emocionais coincidem com maior chance de quebra de regra."
      : "Até agora, a nota emocional baixa não domina suas quebras de regra.",
  };
}

function getLongestStreak(records, predicate) {
  let current = 0;
  let best = 0;
  records.forEach((record) => {
    if (predicate(record)) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  });
  return best;
}

function sortRecordsAsc(records) {
  return [...records].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

function getPhaseDailyLoss(phase) {
  if (phase.id === 4) return formatCurrency(state.settings.perdaMaxDiaria || 0);
  return phase.dailyMaxLoss;
}

function getPhaseMaxTrades(phase) {
  return phase.maxTrades || state.settings.maxOperacoesDia || 1;
}

function getDailyPhrase() {
  const key = todayISO().replaceAll("-", "");
  const sum = key.split("").reduce((acc, char) => acc + Number(char), 0);
  return PHRASES[sum % PHRASES.length];
}

function getRadioBoolean(name) {
  return document.querySelector(`input[name="${name}"]:checked`)?.value === "sim";
}

function setRadioBoolean(name, value) {
  const option = document.querySelector(`input[name="${name}"][value="${value ? "sim" : "nao"}"]`);
  if (option) option.checked = true;
}

function formatDate(value) {
  if (!value) return "-";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatNumber(value) {
  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatPercent(value) {
  return `${Number(value || 0).toFixed(0)}%`;
}

function formatOutcome(outcome) {
  const labels = { gain: "Gain", loss: "Loss", zero: "Zero a zero" };
  return labels[outcome] || "Zero a zero";
}

function formatClassification(classification) {
  const labels = {
    disciplinado: "Dia disciplinado",
    leve: "Quebra leve",
    grave: "Quebra grave",
  };
  return labels[classification] || classification;
}

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clampPhaseId(value) {
  return clampNumber(Math.round(value), 1, BASE_PHASES.length);
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function toBoolean(value, fallback) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "sim") return true;
  if (value === "false" || value === "nao") return false;
  return fallback;
}

function escapeHTML(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
