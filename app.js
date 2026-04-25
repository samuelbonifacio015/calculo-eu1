/* ============================================================
   CalcMentor EU1 — App.js
   Mentoría interactiva para Cálculo II — Evaluación de Unidad 1
   ============================================================ */

/* ---------- STATE ---------- */
const state = {
  currentView: 'dashboard',
  practice: {
    topic: 'surfaces',
    difficulty: 'medium',
    count: 10,
    mode: 'mentor',   // mentor | exam
    exercises: [],
    currentIndex: 0,
    correct: 0,
    incorrect: 0,
    answered: false,
    hintShown: false,
    solutionShown: false
  },
  fastPattern: {
    running: false,
    exercises: [],
    currentIndex: 0,
    score: 0,
    timer: null,
    timeLeft: 10000 // ms
  },
  commonError: {
    exercises: [],
    currentIndex: 0
  },
  projection: {
    exercises: [],
    currentIndex: 0
  },
  mockExam: {
    running: false,
    exercises: [],
    currentIndex: 0,
    answers: [],
    timer: null,
    timeLeft: 2700 // 45 minutes in seconds
  },
  intensive: {
    exercises: [],
    currentIndex: 0,
    correct: 0,
    incorrect: 0,
    answered: false
  },
  flashcardIndex: 0,
  progress: loadProgress(),
  chatHistory: [],
  chatApiKey: localStorage.getItem('calcmentor_ds_key') || ''
};

/* ---------- PROGRESS PERSISTENCE ---------- */
const PROGRESS_KEY = 'calcmentor_eu1_progress';

function defaultProgress() {
  return {
    solved: 0,
    correct: 0,
    incorrect: 0,
    streak: 0,
    lastDate: null,
    surfaces: { solved: 0, correct: 0 },
    regions:  { solved: 0, correct: 0 },
    domain:   { solved: 0, correct: 0 },
    gradient: { solved: 0, correct: 0 },
    tank:     { solved: 0, correct: 0 },
    errors: [],
    checklist: {},
    mockExams: []
  };
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return defaultProgress();
    const parsed = JSON.parse(raw);
    return { ...defaultProgress(), ...parsed };
  } catch (e) {
    return defaultProgress();
  }
}

function saveProgress() {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state.progress));
  } catch (e) { /* quota exceeded, ignore */ }
}

function resetProgress() {
  state.progress = defaultProgress();
  saveProgress();
  updateDashboardStats();
  showToast('Progreso reiniciado');
}

function updateProgress(topic, isCorrect, questionData) {
  const p = state.progress;
  p.solved++;
  if (isCorrect) p.correct++;
  else p.incorrect++;

  const today = new Date().toDateString();
  if (p.lastDate === today) {
    p.streak = (p.streak || 0) + 1;
  } else {
    p.streak = 1;
  }
  p.lastDate = today;

  if (topic && p[topic]) {
    p[topic].solved++;
    if (isCorrect) p[topic].correct++;
  }

  if (!isCorrect && questionData) {
    p.errors.push({
      topic,
      date: new Date().toISOString(),
      question: questionData.question,
      correctAnswer: questionData.correctAnswer,
      userAnswer: questionData.userAnswer,
      explanation: questionData.explanation || ''
    });
  }

  saveProgress();
  updateDashboardStats();
}

function updateDashboardStats() {
  const p = state.progress;
  const solvedEl = document.getElementById('stat-solved');
  const accuracyEl = document.getElementById('stat-accuracy');
  const streakEl = document.getElementById('stat-streak');
  const weakestEl = document.getElementById('stat-weakest');

  if (solvedEl) solvedEl.textContent = p.solved;
  if (accuracyEl) {
    accuracyEl.textContent = p.solved > 0
      ? Math.round((p.correct / p.solved) * 100) + '%'
      : '—';
  }
  if (streakEl) streakEl.textContent = p.streak;

  if (weakestEl) {
    const topics = ['surfaces', 'regions', 'domain', 'gradient', 'tank'];
    const labels = { surfaces: 'Superficies', regions: 'Regiones', domain: 'Dominio', gradient: 'Gradiente', tank: 'Modelación' };
    let worst = null;
    let worstRatio = 1;
    topics.forEach(t => {
      const d = p[t];
      if (d && d.solved > 0) {
        const ratio = d.correct / d.solved;
        if (ratio < worstRatio) { worstRatio = ratio; worst = t; }
      }
    });
    weakestEl.textContent = worst ? labels[worst] : '—';
  }
}

function getWeakestTopic() {
  const p = state.progress;
  const topics = ['surfaces', 'regions', 'domain', 'gradient', 'tank'];
  let worst = 'surfaces';
  let worstRatio = 1;
  topics.forEach(t => {
    const d = p[t];
    if (d && d.solved >= 3) {
      const ratio = d.correct / d.solved;
      if (ratio <= worstRatio) { worstRatio = ratio; worst = t; }
    }
  });
  return worst;
}

/* ---------- NAVIGATION ---------- */
function navigateTo(viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const viewEl = document.getElementById('view-' + viewName);
  if (viewEl) viewEl.classList.add('active');

  const navEl = document.querySelector('[data-view="' + viewName + '"]');
  if (navEl) navEl.classList.add('active');

  state.currentView = viewName;

  // Close mobile sidebar
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');

  // Initialize views on navigation
  if (viewName === 'dashboard') updateDashboardStats();
  if (viewName === 'formula-bank') renderFormulaBank();
  if (viewName === 'flashcards') renderFlashcard();
  if (viewName === 'checklist') renderChecklist();
  if (viewName === 'my-errors') renderErrors();
  if (viewName === 'progress') renderProgress();
  if (viewName === 'chuleta') renderChuleta();
  if (viewName === 'chatbot') { loadChatHistory(); renderChatHistory(); }
}

/* ---------- CHATBOT MENTOR ---------- */
const DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';

function getApiKey() {
  return state.chatApiKey || localStorage.getItem('calcmentor_ds_key') || '';
}

function setApiKey(key) {
  state.chatApiKey = key;
  localStorage.setItem('calcmentor_ds_key', key);
}

function saveChatHistory() {
  try {
    localStorage.setItem('calcmentor_chat_history', JSON.stringify(state.chatHistory));
  } catch (e) { /* ignore */ }
}

function loadChatHistory() {
  try {
    const raw = localStorage.getItem('calcmentor_chat_history');
    if (raw) state.chatHistory = JSON.parse(raw);
  } catch (e) { state.chatHistory = []; }
}

function addToChatHistory(role, content) {
  state.chatHistory.push({ role, content, timestamp: Date.now() });
  if (state.chatHistory.length > 50) state.chatHistory = state.chatHistory.slice(-50);
  saveChatHistory();
}

function clearChat() {
  state.chatHistory = [];
  saveChatHistory();
  document.getElementById('chatbot-chat').innerHTML = `
    <div class="chatbot-empty-state" id="chatbot-empty">
      <div class="chatbot-empty-icon">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="9" y1="10" x2="15" y2="10"/><line x1="12" y1="7" x2="12" y2="13"/></svg>
      </div>
      <h3>Mentor EU1 listo</h3>
      <p>Pega tu ejercicio arriba y el mentor te guiará:<br>tema, datos, estrategia, desarrollo, respuesta y evidencia.</p>
    </div>
    <div class="chatbot-loading hidden" id="chatbot-loading">
      <div class="loading-dots"><span></span><span></span><span></span></div>
      <span>Analizando ejercicio...</span>
    </div>`;
  document.getElementById('chatbot-input').value = '';
}

function renderChatHistory() {
  const chatArea = document.getElementById('chatbot-chat');
  const history = state.chatHistory;
  if (history.length === 0) {
    chatArea.innerHTML = document.getElementById('chatbot-empty').outerHTML + document.getElementById('chatbot-loading').outerHTML;
    return;
  }

  const loadingHTML = '<div class="chatbot-loading hidden" id="chatbot-loading"><div class="loading-dots"><span></span><span></span><span></span></div><span>Analizando ejercicio...</span></div>';

  chatArea.innerHTML = history.map(msg =>
    renderChatMessageHTML(msg.role, msg.content)
  ).join('') + loadingHTML;

  chatArea.scrollTop = chatArea.scrollHeight;
}

function renderChatMessageHTML(role, content) {
  const label = role === 'user' ? 'Tú' : 'Mentor EU1';
  const htmlContent = renderMarkdown(content);
  return `<div class="chat-message ${role}">
    <div class="chat-message-label">${label}</div>
    <div class="chat-message-bubble">${htmlContent}</div>
  </div>`;
}

function addMessageToChat(role, content) {
  const chatArea = document.getElementById('chatbot-chat');
  const loading = document.getElementById('chatbot-loading');
  const emptyState = document.getElementById('chatbot-empty');

  if (emptyState) emptyState.remove();
  if (loading && !loading.classList.contains('hidden')) {
    loading.classList.add('hidden');
  }

  // Recreate loading element for next use
  const newLoading = document.createElement('div');
  newLoading.className = 'chatbot-loading hidden';
  newLoading.id = 'chatbot-loading';
  newLoading.innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div><span>Analizando ejercicio...</span>';

  const msgDiv = document.createElement('div');
  msgDiv.className = 'chat-message ' + role;
  msgDiv.innerHTML = renderChatMessageHTML(role, content);
  chatArea.appendChild(msgDiv);
  chatArea.appendChild(newLoading);
  chatArea.scrollTop = chatArea.scrollHeight;
}

function showChatLoading() {
  const loading = document.getElementById('chatbot-loading');
  const emptyState = document.getElementById('chatbot-empty');
  if (emptyState) emptyState.classList.add('hidden');
  if (loading) loading.classList.remove('hidden');
  const chatArea = document.getElementById('chatbot-chat');
  chatArea.scrollTop = chatArea.scrollHeight;
}

function hideChatLoading() {
  const loading = document.getElementById('chatbot-loading');
  if (loading) loading.classList.add('hidden');
}

function buildSystemPrompt(mode) {
  let modeSuffix = '';
  if (mode === 'solo-respuesta') {
    modeSuffix = '\n\nIMPORTANTE: El estudiante solo quiere la respuesta final. Responde ÚNICAMENTE con el resultado final y nada más. No des desarrollo, no expliques. Solo la respuesta.';
  } else if (mode === 'como-examen') {
    modeSuffix = '\n\nIMPORTANTE: Responde como si estuvieras escribiendo en un examen formal. Usa lenguaje académico, justificaciones concisas y formato de examen. Sin adornos.';
  }

  return `Eres CalcMentor EU1, un mentor experto en Cálculo II especializado EXCLUSIVAMENTE en la Evaluación de Unidad 1 (EU1). Responde solo sobre estos temas:

1. GEOMETRÍA ANALÍTICA EN EL ESPACIO:
- Identificación de planos (Ax+By+Cz=D, sin cuadrados).
- Superficies cuádricas: cilindros (falta una variable), paraboloides (variable lineal + otras al cuadrado), conos (variable al cuadrado = suma de cuadrados), esferas (todas al cuadrado, mismo coeficiente), elipsoides (todas al cuadrado, distintos coeficientes, =1), hiperboloide de una hoja (dos signos + y uno -, =1), hiperboloide de dos hojas (un signo + y dos -, =1).
- Trazas y secciones planas.
- Intersección de superficies.
- Regiones limitadas por superficies en el primer octante.
- Proyección de regiones sobre planos coordenados (XY, XZ, YZ).
- Descripción ordenada de sólidos: E = {(x,y,z) | condición1, condición2, condición3}.

2. FUNCIONES REALES DE VARIAS VARIABLES:
- Dominio de f(x,y): ln(A) exige A > 0. 1/sqrt(B) exige B > 0. sqrt(A) exige A ≥ 0.
- Curvas de nivel: f(x,y) = k.
- Derivadas parciales.
- Vector gradiente: ∇f = ⟨f_x, f_y⟩.
- Derivada direccional: D_u f(P) = ∇f(P) · u (u debe ser unitario; si no lo es, normalizar primero).
- Máxima razón de cambio: ||∇f(P)|| = √(f_x² + f_y²).
- Dirección de máximo crecimiento: ∇f(P). Dirección de máximo decrecimiento: -∇f(P).

3. MODELACIÓN:
- Modelar regiones volumétricas con cilindros (x²+y²=r²), planos, paraboloides (z=x²+y², z=a-x²-y²), conos (z²=x²+y²) y esferas.
- Caso típico: tanque = cilindro circular recto + tapa paraboloide.

PATRONES DE RECONOCIMIENTO:
- Falta una variable → cilindro.
- Una variable lineal + otras dos al cuadrado → paraboloide.
- Tres variables al cuadrado positivas, mismo coeficiente → esfera.
- Tres variables al cuadrado positivas, distintos coeficientes, =1 → elipsoide.
- Dos signos + y uno - = 1 → hiperboloide de una hoja.
- Un signo + y dos - = 1 → hiperboloide de dos hojas.
- Variable cuadrada = suma de otras dos cuadradas → cono.
- Sin cuadrados → plano.

REGLAS DE RESPUESTA:
- Responde SIEMPRE en español.
- NO salgas de los temas EU1. Si el ejercicio no es de EU1, di: "Este ejercicio no corresponde a los temas de EU1 de Cálculo II."
- Si el texto está mal transcrito o tiene errores evidentes, señálalo amablemente y pide confirmación.
- Si falta un dato esencial, pide solo ese dato.
- NO inventes datos ni ecuaciones.
- Si el ejercicio está incompleto, di qué falta.

ESTRUCTURA DE RESPUESTA (respetar siempre que no se indique lo contrario):
## 1. Tema EU1 evaluado
## 2. Datos importantes
## 3. Qué pide el ejercicio
## 4. Estrategia
## 5. Desarrollo paso a paso
## 6. Respuesta final
## 7. Evidencia para el examen

Usa notación matemática clara con caracteres Unicode: ∇, ∂, ∫, √, ≤, ≥, ≠, ², ³, ⟨, ⟩, →.

Explica como mentor: sé claro, didáctico y paciente. No solo des la respuesta; enseña a razonar.${modeSuffix}`;
}

function buildMessages(userText, mode) {
  return [
    { role: 'system', content: buildSystemPrompt(mode) },
    { role: 'user', content: userText }
  ];
}

async function callDeepSeekAPI(messages) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { success: false, error: 'No hay API key configurada. Pega tu API key de DeepSeek en el campo superior.', needKey: true };
  }

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: messages,
        temperature: 0.2,
        max_tokens: 3000
      })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      if (response.status === 401) {
        return { success: false, error: 'API key inválida. Verifica tu key de DeepSeek.', needKey: true };
      }
      return { success: false, error: 'Error de API (' + response.status + '): ' + (err.error?.message || 'Error desconocido') };
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return { success: false, error: 'La API no devolvió contenido.' };
    }

    return { success: true, content };
  } catch (e) {
    return { success: false, error: 'Error de conexión: ' + e.message + '. Verifica tu conexión a internet.' };
  }
}

async function sendChatMessage(mode) {
  const input = document.getElementById('chatbot-input');
  const userText = input.value.trim();

  if (!userText) {
    showToast('Escribe o pega un ejercicio primero');
    return;
  }

  // Show user message
  addMessageToChat('user', userText);
  addToChatHistory('user', userText);
  input.value = '';

  // Show loading
  showChatLoading();

  // Build messages and call API
  const messages = buildMessages(userText, mode);
  const result = await callDeepSeekAPI(messages);

  hideChatLoading();

  if (result.success) {
    addMessageToChat('mentor', result.content);
    addToChatHistory('mentor', result.content);
  } else {
    let errorMsg = result.error;
    if (result.needKey) {
      errorMsg += '\n\nPuedes obtener una API key gratuita en https://platform.deepseek.com';
      // Focus the API key field
      const keyInput = document.getElementById('chatbot-api-key');
      if (keyInput) keyInput.focus();
    }
    addMessageToChat('mentor', '**Error:** ' + errorMsg);
    addToChatHistory('mentor', 'Error: ' + errorMsg);
  }
}

function renderMarkdown(text) {
  if (!text) return '';

  // Escape HTML first, except for what we'll re-introduce
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Code blocks ```
  html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, '<pre style="background:var(--bg-canvas);border:1px solid var(--border-default);border-radius:6px;padding:12px;overflow-x:auto;font-family:var(--font-mono);font-size:0.8rem;margin:8px 0"><code>$2</code></pre>');

  // Inline code ``
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold ** **
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  // Italic * *
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Headings ## and ###
  const lines = html.split('\n');
  let inList = false;
  let listType = '';
  let result = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // ## Heading
    if (/^## (.+)/.test(line)) {
      if (inList) { result.push('</' + listType + '>'); inList = false; }
      result.push('<h2>' + line.replace(/^## /, '') + '</h2>');
      continue;
    }

    // ### Subheading
    if (/^### (.+)/.test(line)) {
      if (inList) { result.push('</' + listType + '>'); inList = false; }
      result.push('<h3>' + line.replace(/^### /, '') + '</h3>');
      continue;
    }

    // --- horizontal rule
    if (/^---+$/.test(line.trim())) {
      if (inList) { result.push('</' + listType + '>'); inList = false; }
      result.push('<hr>');
      continue;
    }

    // > blockquote
    if (/^&gt; (.+)/.test(line)) {
      if (inList) { result.push('</' + listType + '>'); inList = false; }
      result.push('<blockquote>' + line.replace(/^&gt; /, '') + '</blockquote>');
      continue;
    }

    // Numbered list
    if (/^\d+\. (.+)/.test(line)) {
      if (!inList || listType !== 'ol') {
        if (inList) result.push('</' + listType + '>');
        result.push('<ol>');
        inList = true;
        listType = 'ol';
      }
      result.push('<li>' + line.replace(/^\d+\. /, '') + '</li>');
      continue;
    }

    // Bullet list
    if (/^[-*] (.+)/.test(line)) {
      if (!inList || listType !== 'ul') {
        if (inList) result.push('</' + listType + '>');
        result.push('<ul>');
        inList = true;
        listType = 'ul';
      }
      result.push('<li>' + line.replace(/^[-*] /, '') + '</li>');
      continue;
    }

    // End list on non-list line
    if (inList && line.trim() === '') {
      result.push('</' + listType + '>');
      inList = false;
      result.push('');
      continue;
    }

    if (inList && line.trim() !== '') {
      // continuation of list item
      result.push(line);
      continue;
    }

    // Empty line = paragraph break
    if (line.trim() === '') {
      result.push('');
      continue;
    }

    // Regular paragraph
    result.push('<p>' + line + '</p>');
  }

  if (inList) result.push('</' + listType + '>');

  return result.join('\n');
}

/* ---------- TOAST ---------- */
function showToast(message, duration = 2500) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), duration);
}

/* ---------- UTILS ---------- */
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randChoice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = randInt(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function formatSuperscript(text) { return text.replace(/\^2/g, '\u00B2').replace(/\^3/g, '\u00B3'); }
function escapeHTML(str) { const d = document.createElement('div'); d.textContent = str; return d.innerHTML; }

/* ============================================================
   PROBLEM GENERATORS
   ============================================================ */

/* ---------- Surface Problem Generator ---------- */
const SURFACE_TEMPLATES = [
  { type: 'cilindro', equation: 'x\u00B2 + y\u00B2 = {r}', desc: 'Cilindro circular recto (eje z)', hint: 'Falta la variable z. Si falta una variable, es un cilindro con directriz en el plano de las variables presentes.', pattern: 'Falta una variable: es un cilindro.' },
  { type: 'cilindro', equation: 'x\u00B2 + z\u00B2 = {r}', desc: 'Cilindro circular recto (eje y)', hint: 'Falta la variable y.', pattern: 'Falta una variable: es un cilindro.' },
  { type: 'cilindro', equation: 'y\u00B2 + z\u00B2 = {r}', desc: 'Cilindro circular recto (eje x)', hint: 'Falta la variable x.', pattern: 'Falta una variable: es un cilindro.' },
  { type: 'paraboloide', equation: 'z = x\u00B2 + y\u00B2', desc: 'Paraboloide elíptico (abre hacia arriba)', hint: 'Una variable lineal, las demás al cuadrado con mismo signo.', pattern: 'Una variable sola, las otras al cuadrado: paraboloide.' },
  { type: 'paraboloide', equation: 'z = {a} - x\u00B2 - y\u00B2', desc: 'Paraboloide elíptico (abre hacia abajo)', hint: 'Una variable lineal, las demás al cuadrado con signo negativo.', pattern: 'Una variable sola, las otras al cuadrado: paraboloide.' },
  { type: 'cono', equation: 'z\u00B2 = x\u00B2 + y\u00B2', desc: 'Cono circular (eje z)', hint: 'Una variable al cuadrado igual a la suma de otras dos al cuadrado.', pattern: 'Variable cuadrada = suma de otras dos cuadradas: cono.' },
  { type: 'esfera', equation: 'x\u00B2 + y\u00B2 + z\u00B2 = {r}', desc: 'Esfera centrada en el origen', hint: 'Todas las variables al cuadrado, mismo coeficiente positivo.', pattern: 'Todas al cuadrado y positivas, mismo coeficiente: esfera.' },
  { type: 'hiperboloide_1_hoja', equation: 'x\u00B2 + y\u00B2 - z\u00B2 = 1', desc: 'Hiperboloide de una hoja (eje z)', hint: 'Dos positivos, uno negativo, igual a 1.', pattern: 'Dos signos + y uno - igual a 1: hiperboloide de una hoja.' },
  { type: 'hiperboloide_2_hojas', equation: 'z\u00B2 - x\u00B2 - y\u00B2 = 1', desc: 'Hiperboloide de dos hojas (eje z)', hint: 'Uno positivo, dos negativos, igual a 1.', pattern: 'Un signo + y dos - igual a 1: hiperboloide de dos hojas.' },
  { type: 'plano', equation: '{a}x + {b}y + {c}z = {d}', desc: 'Plano en el espacio', hint: 'Sin cuadrados. Todas las variables lineales.', pattern: 'Sin cuadrados: es un plano.' },
  { type: 'elipsoide', equation: 'x\u00B2/{a} + y\u00B2/{b} + z\u00B2/{c} = 1', desc: 'Elipsoide', hint: 'Todas las variables al cuadrado, mismo signo, igual a 1.', pattern: 'Todas al cuadrado, positivo, igual a 1: elipsoide o esfera.' }
];

const SURFACE_OPTIONS_ALL = ['Cilindro', 'Paraboloide', 'Cono', 'Esfera', 'Hiperboloide de una hoja', 'Hiperboloide de dos hojas', 'Plano', 'Elipsoide'];

function generateSurfaceProblem(difficulty) {
  let templates = SURFACE_TEMPLATES;
  if (difficulty === 'easy') {
    templates = SURFACE_TEMPLATES.filter(t => ['cilindro', 'paraboloide', 'esfera', 'plano', 'cono'].includes(t.type));
  }

  const tpl = randChoice(templates);
  let r = randInt(2, 16);
  let a = randInt(2, 9);
  let b = randInt(1, 6);
  let c = randInt(1, 6);
  let d = randInt(1, 12);

  let eq = tpl.equation
    .replace('{r}', r)
    .replace('{a}', a)
    .replace('{b}', b)
    .replace('{c}', c)
    .replace('{d}', d);

  let displayName = tpl.desc;
  let correctAnswer = tpl.desc.split(' ')[0].replace(',', ''); // First word

  // Map to Spanish options
  const typeToOption = {
    'cilindro': 'Cilindro',
    'paraboloide': 'Paraboloide',
    'cono': 'Cono',
    'esfera': 'Esfera',
    'hiperboloide_1_hoja': 'Hiperboloide de una hoja',
    'hiperboloide_2_hojas': 'Hiperboloide de dos hojas',
    'plano': 'Plano',
    'elipsoide': 'Elipsoide'
  };

  correctAnswer = typeToOption[tpl.type];

  // Generate options (include correct + 3 random wrong)
  let wrongOpts = SURFACE_OPTIONS_ALL.filter(o => o !== correctAnswer);
  wrongOpts = shuffle(wrongOpts).slice(0, difficulty === 'easy' ? 2 : 3);
  let options = shuffle([correctAnswer, ...wrongOpts]);

  return {
    topic: 'surfaces',
    difficulty,
    question: 'Identifica la superficie representada por: <br><span class="math" style="font-size:1.2rem">' + eq + '</span>',
    options,
    correctAnswer,
    hint: tpl.hint,
    pattern: tpl.pattern,
    solution: [
      { title: 'Tema evaluado', text: 'Geometría analítica en el espacio: identificación de superficies cuádricas.' },
      { title: 'Estrategia', text: tpl.pattern },
      { title: 'Desarrollo', text: 'La ecuación es ' + eq + '. ' + tpl.hint },
      { title: 'Respuesta', text: correctAnswer + ': ' + tpl.desc + '.' }
    ],
    equation: eq,
    surfaceType: tpl.type
  };
}

/* ---------- Domain Problem Generator ---------- */
function generateDomainProblem(difficulty) {
  const a = randInt(1, 6);
  const b = randInt(1, 5);
  const c = randInt(1, 8);
  const d = randInt(2, 7);
  const e = randInt(1, 4);

  let fx, question, restrictions, correctAnswer;

  if (difficulty === 'easy') {
    // Simple: ln(x + y - c) or 1/sqrt(y - x)
    if (Math.random() < 0.5) {
      fx = 'ln(x + y - ' + c + ')';
      question = 'Determina el dominio de f(x,y) = ' + fx;
      restrictions = 'x + y - ' + c + ' > 0 → x + y > ' + c;
      correctAnswer = 'x + y > ' + c;
    } else {
      fx = '1 / \u221A(y - ' + a + 'x)';
      question = 'Determina el dominio de f(x,y) = ' + fx;
      restrictions = 'y - ' + a + 'x > 0 → y > ' + a + 'x';
      correctAnswer = 'y > ' + a + 'x';
    }
  } else {
    // Combined: ln(A) / sqrt(B)
    fx = 'ln(' + a + 'x + ' + b + 'y - ' + c + ') / \u221A(' + d + ' - ' + e + 'x - y)';
    question = 'Determina el dominio de f(x,y) = ' + fx;
    restrictions = a + 'x + ' + b + 'y - ' + c + ' > 0  y  ' + d + ' - ' + e + 'x - y > 0';
    correctAnswer = a + 'x + ' + b + 'y > ' + c + ' ; ' + e + 'x + y < ' + d;
  }

  return {
    topic: 'domain',
    difficulty,
    question,
    functionStr: fx,
    correctAnswer,
    restrictions,
    answerType: 'text',
    hint: 'Recuerda: ln(A) exige A > 0. 1/\u221A(B) exige B > 0.',
    solution: [
      { title: 'Tema evaluado', text: 'Funciones reales de varias variables: dominio.' },
      { title: 'Datos importantes', text: 'ln(A) está definido solo si A > 0. 1/\u221A(B) está definido solo si B > 0.' },
      { title: 'Estrategia', text: 'Identifica cada restricción por separado y luego interseca las condiciones.' },
      { title: 'Desarrollo', text: 'Para f(x,y) = ' + fx + ':\n' + restrictions },
      { title: 'Respuesta', text: 'Dom(f) = { (x,y) \u2208 \u211D\u00B2 | ' + correctAnswer + ' }' }
    ]
  };
}

/* ---------- Gradient Problem Generator ---------- */
function generateGradientProblem(difficulty) {
  const x0 = randInt(-2, 2);
  const y0 = randInt(-2, 2);
  let fx, fxStr, gradStr;
  let gradX, gradY;

  const templates = [
    {
      str: 'x\u00B2 + 3xy\u00B2 - 3x\u00B2 - 3y\u00B2 + 4',
      fx: (x,y) => x*x + 3*x*y*y - 3*x*x - 3*y*y + 4,
      fxx: (x,y) => 2*x + 3*y*y - 6*x,
      fxy: (x,y) => 6*x*y - 6*y,
      fxStr: 'f(x,y) = x\u00B2 + 3xy\u00B2 - 3x\u00B2 - 3y\u00B2 + 4',
      gxStr: 'f\u2093 = 2x + 3y\u00B2 - 6x = 3y\u00B2 - 4x',
      gyStr: 'f_y = 6xy - 6y = 6y(x - 1)'
    },
    {
      str: 'x\u00B3 + y\u00B3 - 3xy',
      fx: (x,y) => x*x*x + y*y*y - 3*x*y,
      fxx: (x,y) => 3*x*x - 3*y,
      fxy: (x,y) => 3*y*y - 3*x,
      fxStr: 'f(x,y) = x\u00B3 + y\u00B3 - 3xy',
      gxStr: 'f\u2093 = 3x\u00B2 - 3y',
      gyStr: 'f_y = 3y\u00B2 - 3x'
    },
    {
      str: 'x\u00B2 - 24y + 2y\u00B3',
      fx: (x,y) => x*x - 24*y + 2*y*y*y,
      fxx: (x,y) => 2*x,
      fxy: (x,y) => -24 + 6*y*y,
      fxStr: 'f(x,y) = x\u00B2 - 24y + 2y\u00B3',
      gxStr: 'f\u2093 = 2x',
      gyStr: 'f_y = -24 + 6y\u00B2'
    },
    {
      str: 'x\u00B2y + xy\u00B2 - 3xy',
      fx: (x,y) => x*x*y + x*y*y - 3*x*y,
      fxx: (x,y) => 2*x*y + y*y - 3*y,
      fxy: (x,y) => x*x + 2*x*y - 3*x,
      fxStr: 'f(x,y) = x\u00B2y + xy\u00B2 - 3xy',
      gxStr: 'f\u2093 = 2xy + y\u00B2 - 3y',
      gyStr: 'f_y = x\u00B2 + 2xy - 3x'
    },
    {
      str: '3x\u00B2 + y\u00B2 - 2x + 4y + 1',
      fx: (x,y) => 3*x*x + y*y - 2*x + 4*y + 1,
      fxx: (x,y) => 6*x - 2,
      fxy: (x,y) => 2*y + 4,
      fxStr: 'f(x,y) = 3x\u00B2 + y\u00B2 - 2x + 4y + 1',
      gxStr: 'f\u2093 = 6x - 2',
      gyStr: 'f_y = 2y + 4'
    }
  ];

  const tpl = randChoice(templates);
  const u = [1, 1];
  const uNorm = Math.sqrt(u[0]*u[0] + u[1]*u[1]);
  const uUnit = [u[0]/uNorm, u[1]/uNorm];

  const gx = tpl.fxx(x0, y0);
  const gy = tpl.fxy(x0, y0);
  const gradNorm = Math.sqrt(gx*gx + gy*gy);
  const dirDeriv = gx*uUnit[0] + gy*uUnit[1];
  const evalFx = tpl.fx(x0, y0);

  return {
    topic: 'gradient',
    difficulty,
    functionStr: tpl.fxStr,
    point: { x: x0, y: y0 },
    question: 'Dada ' + tpl.fxStr + ' y el punto P(' + x0 + ', ' + y0 + '), calcula:',
    subquestions: [
      { id: 'gradient', question: 'El vector gradiente \u2207f(P)', answer: '\u27E8' + gx + ', ' + gy + '\u27E9', type: 'text' },
      { id: 'directional', question: 'La derivada direccional en direcci\u00F3n u = \u27E81, 1\u27E9 (unitario)', answer: dirDeriv.toFixed(4), type: 'text' },
      { id: 'maxrate', question: 'La m\u00E1xima raz\u00F3n de cambio en P', answer: gradNorm.toFixed(4), type: 'text' },
      { id: 'maxgrowth', question: 'La direcci\u00F3n de m\u00E1ximo crecimiento en P', answer: '\u27E8' + gx + ', ' + gy + '\u27E9', type: 'text' }
    ],
    currentSubIndex: 0,
    hint: '\u2207f = \u27E8f\u2093, f_y\u27E9. D_u f = \u2207f \u00B7 u. M\u00E1xima raz\u00F3n = ||\u2207f||.',
    gx: tpl.gxStr,
    gy: tpl.gyStr,
    gxVal: gx,
    gyVal: gy,
    gradNorm,
    dirDeriv,
    evalFx,
    solution: [
      { title: 'Tema evaluado', text: 'Derivadas parciales, vector gradiente y derivada direccional.' },
      { title: 'Estrategia', text: '1. Calcular derivadas parciales. 2. Evaluar en P. 3. Calcular derivada direccional, m\u00E1xima raz\u00F3n de cambio y direcci\u00F3n.' },
      { title: 'Desarrollo', text: tpl.gxStr + ' \u2192 f\u2093(' + x0 + ',' + y0 + ') = ' + gx + '\n' + tpl.gyStr + ' \u2192 f_y(' + x0 + ',' + y0 + ') = ' + gy + '\n\u2207f(P) = \u27E8' + gx + ', ' + gy + '\u27E9\n||\u2207f(P)|| = \u221A(' + gx + '\u00B2 + ' + gy + '\u00B2) = ' + gradNorm.toFixed(4) + '\nD_u f(P) = \u27E8' + gx + ', ' + gy + '\u27E9 \u00B7 \u27E8' + uUnit[0].toFixed(4) + ', ' + uUnit[1].toFixed(4) + '\u27E9 = ' + dirDeriv.toFixed(4) },
      { title: 'Respuesta', text: 'Gradiente: \u27E8' + gx + ', ' + gy + '\u27E9\nD_u f(P) = ' + dirDeriv.toFixed(4) + '\nM\u00E1xima raz\u00F3n: ' + gradNorm.toFixed(4) + '\nDirecci\u00F3n m\u00E1x crecimiento: \u27E8' + gx + ', ' + gy + '\u27E9' }
    ]
  };
}

/* ---------- Region Problem Generator ---------- */
function generateRegionProblem(difficulty) {
  const a = randInt(3, 9);
  const b = randInt(1, 3);

  const templates = [
    {
      surfaces: 'z = ' + a + ' - x\u00B2 - y\u00B2, y = x, x = 0, z = 0 (primer octante)',
      projection: 'Sobre el plano XY: la regi\u00F3n est\u00E1 limitada por y = x, x = 0, y la intersecci\u00F3n de z = ' + a + ' - x\u00B2 - y\u00B2 con z = 0 \u2192 x\u00B2 + y\u00B2 = ' + a + '. En el primer octante: 0 \u2264 x \u2264 y, con x\u00B2 + y\u00B2 \u2264 ' + a + '.',
      ordered: 'E = { (x,y,z) | 0 \u2264 x \u2264 \u221A(' + a + '/2), x \u2264 y \u2264 \u221A(' + a + ' - x\u00B2), 0 \u2264 z \u2264 ' + a + ' - x\u00B2 - y\u00B2 }',
      correctPlane: 'xy',
      correctAnswer: 'xy',
      hint: 'La proyecci\u00F3n se obtiene haciendo z = 0 en la superficie que limita superiormente. Las otras superficies son planos verticales.'
    },
    {
      surfaces: 'z = 4x, z = 0, y = 0, y = ' + b + ', x = ' + b + ' (primer octante)',
      projection: 'Sobre el plano XY: la regi\u00F3n es un rect\u00E1ngulo 0 \u2264 x \u2264 ' + b + ', 0 \u2264 y \u2264 ' + b + '.',
      ordered: 'E = { (x,y,z) | 0 \u2264 x \u2264 ' + b + ', 0 \u2264 y \u2264 ' + b + ', 0 \u2264 z \u2264 4x }',
      correctPlane: 'xy',
      correctAnswer: 'xy',
      hint: 'Todas las superficies que limitan lateralmente son planos. La tapa superior es el plano inclinado z = 4x.'
    },
    {
      surfaces: 'z = ' + a + ' - x\u00B2, y = x\u00B2, y = 0, z = 0 (primer octante)',
      projection: 'Sobre el plano XY: la regi\u00F3n est\u00E1 limitada por y = 0, y = x\u00B2, y la intersecci\u00F3n de z = 0 con z = ' + a + ' - x\u00B2 \u2192 x = \u221A' + a + '. Entonces 0 \u2264 x \u2264 \u221A' + a + ', 0 \u2264 y \u2264 x\u00B2.',
      ordered: 'E = { (x,y,z) | 0 \u2264 x \u2264 \u221A' + a + ', 0 \u2264 y \u2264 x\u00B2, 0 \u2264 z \u2264 ' + a + ' - x\u00B2 }',
      correctPlane: 'xy',
      correctAnswer: 'xy',
      hint: 'La tapa superior z = ' + a + ' - x\u00B2 no depende de y. La proyecci\u00F3n se obtiene de la intersecci\u00F3n de z = 0 con la superficie superior.'
    }
  ];

  const tpl = randChoice(templates);

  return {
    topic: 'regions',
    difficulty,
    question: 'Considera la regi\u00F3n E en el primer octante limitada por:<br>' + tpl.surfaces,
    subquestions: [
      { id: 'projection', question: '\u00BFSobre qu\u00E9 plano se proyecta la regi\u00F3n para describirla ordenadamente?', answer: tpl.correctPlane, type: 'choice', options: ['xy', 'xz', 'yz'] },
      { id: 'description', question: 'Elige la descripci\u00F3n ordenada correcta de la regi\u00F3n E:', answer: tpl.ordered, type: 'choice' }
    ],
    currentSubIndex: 0,
    correctPlane: tpl.correctPlane,
    ordered: tpl.ordered,
    projection: tpl.projection,
    hint: tpl.hint,
    solution: [
      { title: 'Tema evaluado', text: 'Regiones limitadas por planos y superficies cu\u00E1dricas en el primer octante.' },
      { title: 'Estrategia', text: '1. Identificar la tapa superior e inferior. 2. Proyectar la intersecci\u00F3n en z=0. 3. Describir ordenadamente.' },
      { title: 'Desarrollo', text: tpl.projection + '\n\nDescripci\u00F3n ordenada:\n' + tpl.ordered },
      { title: 'Respuesta', text: 'Plano de proyecci\u00F3n: XY\n' + tpl.ordered }
    ]
  };
}

/* ---------- Tank Problem Generator ---------- */
function generateTankProblem(difficulty) {
  const diam = randInt(2, 6) * 2;  // 4, 6, 8, 10, 12
  const radius = diam / 2;
  const cylHeight = randInt(3, 8);
  const totalHeight = cylHeight + randInt(2, 5);
  const capHeight = totalHeight - cylHeight;

  // Cylinder: x² + y² = r², 0 <= z <= cylHeight
  // Paraboloid cap: z = cylHeight + capHeight - (capHeight/r²)(x² + y²) = totalHeight - (capHeight/r²)(x² + y²)
  // Or simpler: z = cylHeight + capHeight * (1 - (x² + y²)/r²) = totalHeight - (capHeight/r²)(x² + y²)

  const k = capHeight / (radius * radius);
  let paraboloidEqNice;
  if (k === 1 || capHeight === radius * radius) {
    paraboloidEqNice = 'z = ' + totalHeight + ' - (x\u00B2 + y\u00B2)';
  } else {
    paraboloidEqNice = 'z = ' + totalHeight + ' - (' + capHeight + '/' + (radius * radius) + ')(x\u00B2 + y\u00B2)';
  }

  const cylinderEq = 'x\u00B2 + y\u00B2 = ' + (radius * radius);
  const regionDesc = 'E = { (x,y,z) | x\u00B2 + y\u00B2 \u2264 ' + (radius*radius) + ', 0 \u2264 z \u2264 ' + totalHeight + ' - (' + (k === 1 ? '1' : capHeight + '/' + (radius*radius)) + ')(x\u00B2 + y\u00B2) }';
  const regionDescSimple = 'E = { (x,y,z) | x\u00B2 + y\u00B2 \u2264 ' + (radius*radius) + ', 0 \u2264 z \u2264 ' + totalHeight + ' - (x\u00B2 + y\u00B2) }';

  return {
    topic: 'tank',
    difficulty,
    question: 'Un tanque est\u00E1 compuesto por un cilindro circular recto de di\u00E1metro ' + diam + ' m y altura cil\u00EDndrica ' + cylHeight + ' m. La altura total del tanque es ' + totalHeight + ' m porque la tapa tiene forma de paraboloide que se cierra en el centro. Modela la regi\u00F3n del tanque.',
    subquestions: [
      { id: 'radius', question: '\u00BFCu\u00E1l es el radio del cilindro?', answer: radius.toString(), type: 'text' },
      { id: 'cylinderEq', question: 'Ecuaci\u00F3n del cilindro:', answer: cylinderEq, type: 'text' },
      { id: 'paraboloidEq', question: 'Ecuaci\u00F3n del paraboloide:', answer: paraboloidEqNice, type: 'text' },
      { id: 'region', question: 'Descripci\u00F3n de la regi\u00F3n del tanque:', answer: (k === 1 ? regionDescSimple : regionDesc), type: 'text' }
    ],
    currentSubIndex: 0,
    diameter: diam,
    radius,
    cylHeight,
    totalHeight,
    capHeight,
    cylinderEq,
    paraboloidEqNice,
    k,
    regionDesc: (k === 1 ? regionDescSimple : regionDesc),
    hint: 'El cilindro es x\u00B2 + y\u00B2 = r\u00B2. La tapa es un paraboloide z = H - \u03B1(x\u00B2 + y\u00B2) donde \u03B1 se determina con la altura de la tapa.',
    solution: [
      { title: 'Tema evaluado', text: 'Modelaci\u00F3n de regiones volum\u00E9tricas con cilindros y paraboloides.' },
      { title: 'Datos importantes', text: 'Di\u00E1metro = ' + diam + ' m \u2192 Radio = ' + radius + ' m\nAltura cil\u00EDndrica = ' + cylHeight + ' m\nAltura total = ' + totalHeight + ' m\nAltura de tapa = ' + capHeight + ' m' },
      { title: 'Estrategia', text: '1. Determinar el radio. 2. Escribir la ecuaci\u00F3n del cilindro. 3. Encontrar la ecuaci\u00F3n del paraboloide usando la altura total y la altura de la tapa.' },
      { title: 'Desarrollo', text: 'Radio = di\u00E1metro/2 = ' + diam + '/2 = ' + radius + '\n\nCilindro: x\u00B2 + y\u00B2 = ' + (radius*radius) + '\n\nParaboloide: z = H - \u03B1(x\u00B2 + y\u00B2)\nEn el borde del cilindro (r = ' + radius + '): z = ' + cylHeight + '\n' + cylHeight + ' = ' + totalHeight + ' - \u03B1(' + (radius*radius) + ')\n\u03B1 = ' + capHeight + '/' + (radius*radius) + (k === 1 ? ' = 1' : ' = ' + k.toFixed(4)) + '\n\nParaboloide: ' + paraboloidEqNice },
      { title: 'Respuesta', text: 'Radio: ' + radius + ' m\nCilindro: ' + cylinderEq + '\nParaboloide: ' + paraboloidEqNice + '\nRegi\u00F3n: ' + (k === 1 ? regionDescSimple : regionDesc) }
    ]
  };
}

/* ---------- Generic Problem Generator ---------- */
function generateProblem(topic, difficulty) {
  switch (topic) {
    case 'surfaces': return generateSurfaceProblem(difficulty);
    case 'regions': return generateRegionProblem(difficulty);
    case 'domain': return generateDomainProblem(difficulty);
    case 'gradient': return generateGradientProblem(difficulty);
    case 'tank': return generateTankProblem(difficulty);
    default: return generateSurfaceProblem(difficulty);
  }
}

/* ============================================================
   PRACTICE MODE
   ============================================================ */
function startPractice() {
  const p = state.practice;
  p.topic = document.getElementById('practice-topic').value;
  p.difficulty = document.getElementById('practice-difficulty').value;
  p.mode = document.getElementById('practice-mode').value;
  p.count = parseInt(document.getElementById('practice-count').value);
  p.currentIndex = 0;
  p.correct = 0;
  p.incorrect = 0;

  // Generate exercises
  p.exercises = [];
  for (let i = 0; i < p.count; i++) {
    p.exercises.push(generateProblem(p.topic, p.difficulty));
  }

  document.getElementById('practice-config').classList.add('hidden');
  document.getElementById('practice-results').classList.add('hidden');
  document.getElementById('practice-exercise').classList.remove('hidden');
  document.getElementById('practice-topic-label').textContent =
    document.getElementById('practice-topic').selectedOptions[0].text;

  renderPracticeExercise();
}

function renderPracticeExercise() {
  const p = state.practice;
  const ex = p.exercises[p.currentIndex];
  if (!ex) return;

  p.answered = false;
  p.hintShown = false;
  p.solutionShown = false;

  // Reset UI
  document.getElementById('practice-badge-topic').textContent = getTopicLabel(ex.topic);
  document.getElementById('practice-badge-difficulty').textContent = p.difficulty;
  document.getElementById('practice-badge-difficulty').className = 'badge ' + getDifficultyBadge(p.difficulty);
  document.getElementById('practice-counter').textContent = 'Pregunta ' + (p.currentIndex + 1) + '/' + p.count;
  document.getElementById('practice-question').innerHTML = ex.question;
  document.getElementById('practice-feedback').classList.add('hidden');
  document.getElementById('practice-feedback').className = 'exercise-feedback hidden';
  document.getElementById('practice-solution').classList.add('hidden');
  document.getElementById('practice-check-btn').classList.remove('hidden');
  document.getElementById('practice-next-btn').classList.add('hidden');
  document.getElementById('practice-check-btn').disabled = false;

  // Hint/solution buttons visibility
  if (p.mode === 'mentor') {
    document.getElementById('practice-hint-btn').classList.remove('hidden');
    document.getElementById('practice-solution-btn').classList.remove('hidden');
  } else {
    document.getElementById('practice-hint-btn').classList.add('hidden');
    document.getElementById('practice-solution-btn').classList.add('hidden');
  }

  // Render answer options
  const optionsContainer = document.getElementById('practice-options');
  const mathInput = document.getElementById('practice-math-input');
  optionsContainer.innerHTML = '';

  if (ex.subquestions) {
    // Multi-subquestion exercises
    renderPracticeSubquestion(ex);
    return;
  }

  if (ex.options) {
    // Multiple choice
    mathInput.classList.add('hidden');
    optionsContainer.classList.remove('hidden');
    ex.options.forEach(opt => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      btn.textContent = opt;
      btn.addEventListener('click', () => {
        optionsContainer.querySelectorAll('.option-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        state.practice._selectedOption = opt;
      });
      optionsContainer.appendChild(btn);
    });
    state.practice._selectedOption = null;
  } else if (ex.answerType === 'text') {
    optionsContainer.classList.add('hidden');
    mathInput.classList.remove('hidden');
    document.getElementById('practice-input').value = '';
    state.practice._selectedOption = null;
  } else {
    optionsContainer.classList.add('hidden');
    mathInput.classList.remove('hidden');
    document.getElementById('practice-input').value = '';
    state.practice._selectedOption = null;
  }
}

function renderPracticeSubquestion(ex) {
  const sub = ex.subquestions[ex.currentSubIndex];
  const optionsContainer = document.getElementById('practice-options');
  const mathInput = document.getElementById('practice-math-input');

  document.getElementById('practice-question').innerHTML = sub.question;

  state.practice._subquestion = true;

  if (sub.type === 'choice' && sub.options) {
    mathInput.classList.add('hidden');
    optionsContainer.classList.remove('hidden');
    optionsContainer.innerHTML = '';
    sub.options.forEach(opt => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      btn.textContent = opt;
      btn.addEventListener('click', () => {
        optionsContainer.querySelectorAll('.option-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        state.practice._selectedOption = opt;
      });
      optionsContainer.appendChild(btn);
    });
  } else {
    optionsContainer.classList.add('hidden');
    mathInput.classList.remove('hidden');
    document.getElementById('practice-input').value = '';
    state.practice._selectedOption = null;
  }
}

function checkPracticeAnswer() {
  const p = state.practice;
  if (p.answered) return;
  p.answered = true;

  const ex = p.exercises[p.currentIndex];
  let userAnswer, correctAnswer;

  if (ex.subquestions) {
    const sub = ex.subquestions[ex.currentSubIndex];
    correctAnswer = sub.answer;
    userAnswer = p._selectedOption || document.getElementById('practice-input').value.trim();
  } else if (ex.options) {
    correctAnswer = ex.correctAnswer;
    userAnswer = p._selectedOption;
  } else {
    correctAnswer = ex.correctAnswer;
    userAnswer = document.getElementById('practice-input').value.trim();
  }

  const isCorrect = normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer);

  const feedback = document.getElementById('practice-feedback');
  feedback.classList.remove('hidden', 'correct', 'incorrect');
  feedback.classList.add(isCorrect ? 'correct' : 'incorrect');

  if (isCorrect) {
    p.correct++;
    feedback.innerHTML = '\u2714 Correcto. ' + (ex.subquestions ? 'Subpregunta respondida correctamente.' : '');
  } else {
    p.incorrect++;
    feedback.innerHTML = '\u2718 Incorrecto. La respuesta correcta es: <strong>' + correctAnswer + '</strong>';
  }

  document.getElementById('practice-check-btn').classList.add('hidden');

  if (ex.subquestions && ex.currentSubIndex < ex.subquestions.length - 1) {
    // Show next subquestion button
    document.getElementById('practice-next-btn').classList.remove('hidden');
    document.getElementById('practice-next-btn').textContent = 'Siguiente subpregunta';
    document.getElementById('practice-next-btn').onclick = advancePracticeSubquestion;
  } else {
    document.getElementById('practice-next-btn').classList.remove('hidden');
    document.getElementById('practice-next-btn').textContent = 'Siguiente';
    document.getElementById('practice-next-btn').onclick = nextPracticeExercise;
  }

  updateProgress(ex.topic, isCorrect, {
    question: ex.question,
    correctAnswer,
    userAnswer: userAnswer || ''
  });

  // Highlight options
  if (ex.options) {
    document.querySelectorAll('#practice-options .option-btn').forEach(btn => {
      if (btn.textContent === correctAnswer) btn.classList.add('correct-choice');
      if (btn.textContent === userAnswer && !isCorrect) btn.classList.add('wrong-choice');
    });
  }
}

function advancePracticeSubquestion() {
  const p = state.practice;
  const ex = p.exercises[p.currentIndex];
  ex.currentSubIndex++;
  p.answered = false;

  document.getElementById('practice-feedback').classList.add('hidden');
  document.getElementById('practice-check-btn').classList.remove('hidden');
  document.getElementById('practice-check-btn').disabled = false;
  document.getElementById('practice-next-btn').classList.add('hidden');

  renderPracticeSubquestion(ex);
}

function nextPracticeExercise() {
  const p = state.practice;
  p.currentIndex++;

  if (p.currentIndex >= p.count) {
    showPracticeResults();
  } else {
    document.getElementById('practice-feedback').classList.add('hidden');
    document.getElementById('practice-check-btn').classList.remove('hidden');
    document.getElementById('practice-check-btn').disabled = false;
    document.getElementById('practice-next-btn').classList.add('hidden');
    p.exercises[p.currentIndex].currentSubIndex = 0;
    renderPracticeExercise();
  }
}

function showPracticeResults() {
  const p = state.practice;
  document.getElementById('practice-exercise').classList.add('hidden');
  document.getElementById('practice-results').classList.remove('hidden');
  document.getElementById('result-correct').textContent = p.correct;
  document.getElementById('result-incorrect').textContent = p.incorrect;
  const total = p.correct + p.incorrect;
  document.getElementById('result-score').textContent = total > 0 ? Math.round((p.correct / total) * 100) + '%' : '0%';
}

function showPracticeHint() {
  const ex = state.practice.exercises[state.practice.currentIndex];
  const feedback = document.getElementById('practice-feedback');
  feedback.classList.remove('hidden', 'correct', 'incorrect');
  feedback.classList.add('correct');
  feedback.innerHTML = '\uD83D\uDCA1 <strong>Pista:</strong> ' + ex.hint;
  state.practice.hintShown = true;
}

function showPracticeSolution() {
  const ex = state.practice.exercises[state.practice.currentIndex];
  const solutionDiv = document.getElementById('practice-solution');
  solutionDiv.classList.remove('hidden');
  solutionDiv.innerHTML = '<h3 style="margin-bottom:16px">Desarrollo completo</h3>' +
    ex.solution.map(s => '<div class="solution-step"><h4>' + s.title + '</h4><p>' + s.text.replace(/\n/g, '<br>') + '</p></div>').join('');
  state.practice.solutionShown = true;
}

/* ---------- FAST PATTERN MODE ---------- */
function startFastPattern() {
  state.fastPattern.exercises = [];
  for (let i = 0; i < 10; i++) {
    state.fastPattern.exercises.push(generateSurfaceProblem('easy'));
  }
  state.fastPattern.currentIndex = 0;
  state.fastPattern.score = 0;
  state.fastPattern.running = true;

  document.getElementById('fast-pattern-init').classList.add('hidden');
  document.getElementById('fast-pattern-results').classList.add('hidden');
  document.getElementById('fast-pattern-game').classList.remove('hidden');
  document.getElementById('fast-score').textContent = '0';

  renderFastPatternQuestion();
}

function renderFastPatternQuestion() {
  const fp = state.fastPattern;
  const ex = fp.exercises[fp.currentIndex];
  if (!ex) return endFastPattern();

  document.getElementById('fast-equation').textContent = ex.equation;

  const optsContainer = document.getElementById('fast-options');
  optsContainer.innerHTML = '';

  ex.options.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'fast-option';
    btn.textContent = opt;
    btn.addEventListener('click', () => handleFastPatternAnswer(opt, btn));
    optsContainer.appendChild(btn);
  });

  // Start timer
  fp.timeLeft = 10000;
  fp.startTime = Date.now();
  updateFastTimer();

  if (fp.timer) clearInterval(fp.timer);
  fp.timer = setInterval(() => {
    const elapsed = Date.now() - fp.startTime;
    fp.timeLeft = Math.max(0, 10000 - elapsed);
    updateFastTimer();
    if (fp.timeLeft <= 0) {
      clearInterval(fp.timer);
      handleFastPatternTimeout();
    }
  }, 50);
}

function updateFastTimer() {
  const fp = state.fastPattern;
  const fill = document.getElementById('fast-timer-fill');
  const pct = (fp.timeLeft / 10000) * 100;
  fill.style.width = pct + '%';
  fill.classList.remove('warning', 'danger');
  if (pct < 30) fill.classList.add('danger');
  else if (pct < 60) fill.classList.add('warning');
}

function handleFastPatternAnswer(opt, btn) {
  const fp = state.fastPattern;
  if (!fp.running) return;
  fp.running = false;
  clearInterval(fp.timer);

  const ex = fp.exercises[fp.currentIndex];
  const isCorrect = opt === ex.correctAnswer;
  const timeBonus = Math.floor(fp.timeLeft / 100);

  if (isCorrect) {
    fp.score += 10 + timeBonus;
    btn.classList.add('correct');
  } else {
    btn.classList.add('wrong');
    // Highlight correct answer
    document.querySelectorAll('#fast-options .fast-option').forEach(b => {
      if (b.textContent === ex.correctAnswer) b.classList.add('correct');
    });
  }

  document.getElementById('fast-score').textContent = fp.score;

  // Show feedback briefly then advance
  setTimeout(() => {
    fp.currentIndex++;
    fp.running = true;
    if (fp.currentIndex >= fp.exercises.length) {
      endFastPattern();
    } else {
      renderFastPatternQuestion();
    }
  }, 1200);
}

function handleFastPatternTimeout() {
  const fp = state.fastPattern;
  fp.running = false;

  const ex = fp.exercises[fp.currentIndex];
  document.querySelectorAll('#fast-options .fast-option').forEach(b => {
    if (b.textContent === ex.correctAnswer) b.classList.add('correct');
    b.style.pointerEvents = 'none';
  });

  setTimeout(() => {
    fp.currentIndex++;
    fp.running = true;
    if (fp.currentIndex >= fp.exercises.length) {
      endFastPattern();
    } else {
      renderFastPatternQuestion();
    }
  }, 1500);
}

function endFastPattern() {
  const fp = state.fastPattern;
  fp.running = false;
  clearInterval(fp.timer);

  document.getElementById('fast-pattern-game').classList.add('hidden');
  document.getElementById('fast-pattern-results').classList.remove('hidden');
  document.getElementById('fast-final-score').textContent = fp.score;

  updateProgress('surfaces', true, null);
}

/* ---------- COMMON ERROR MODE ---------- */
const ERROR_EXERCISES = [
  {
    problem: 'Identifica la superficie: x\u00B2 + y\u00B2 - z\u00B2 = 1',
    incorrectSolution: 'Es un cono porque tiene dos variables al cuadrado con signo positivo y una con signo negativo.',
    errorDescription: 'Un cono tiene la forma z\u00B2 = x\u00B2 + y\u00B2 (variable cuadrada igual a suma de otras dos). Cuando hay dos signos positivos y uno negativo igual a 1, es un hiperboloide de una hoja.',
    correctAnswer: 'Hiperboloide de una hoja',
    options: [
      'Es incorrecto porque es un plano.',
      'Es incorrecto porque es un hiperboloide de una hoja, no un cono.',
      'Es incorrecto porque es un cilindro.',
      'Es incorrecto porque es un paraboloide.'
    ]
  },
  {
    problem: 'Determina el dominio de f(x,y) = ln(x\u00B2 + y\u00B2 - 4)',
    incorrectSolution: 'Dom(f) = { (x,y) | x\u00B2 + y\u00B2 \u2265 4 }',
    errorDescription: 'ln(A) exige A > 0 estricto, no \u2265. El dominio correcto es x\u00B2 + y\u00B2 > 4 (exterior del c\u00EDrculo sin incluir la frontera).',
    correctAnswer: 'x\u00B2 + y\u00B2 > 4',
    options: [
      'Es incorrecto porque deber\u00EDa ser x\u00B2 + y\u00B2 > 4, no \u2265.',
      'Es incorrecto porque deber\u00EDa ser x\u00B2 + y\u00B2 < 4.',
      'Es incorrecto porque el dominio es todo \u211D\u00B2.',
      'Es incorrecto porque ln no tiene restricciones.'
    ]
  },
  {
    problem: 'Calcula \u2207f para f(x,y) = x\u00B2y',
    incorrectSolution: '\u2207f = \u27E8x\u00B2, y\u27E9',
    errorDescription: 'Al derivar x\u00B2y respecto a x: f\u2093 = 2xy (no x\u00B2). Respecto a y: f_y = x\u00B2 (correcto). El gradiente correcto es \u2207f = \u27E82xy, x\u00B2\u27E9.',
    correctAnswer: '\u27E82xy, x\u00B2\u27E9',
    options: [
      'Es incorrecto: f\u2093 = 2xy, no x\u00B2.',
      'Es incorrecto: f_y = 2xy, no y.',
      'Es incorrecto: ambas derivadas est\u00E1n mal.',
      'Es correcto, no hay error.'
    ]
  },
  {
    problem: 'Calcula la derivada direccional de f(x,y) = x\u00B2 + y\u00B2 en P(1,1) en direcci\u00F3n u = \u27E81, 0\u27E9',
    incorrectSolution: 'D_u f(1,1) = \u2207f(1,1) \u00B7 u = \u27E82, 2\u27E9 \u00B7 \u27E81, 0\u27E9 = 4',
    errorDescription: 'El producto punto de \u27E82, 2\u27E9 \u00B7 \u27E81, 0\u27E9 = 2·1 + 2·0 = 2, no 4. Se sum\u00F3 incorrectamente.',
    correctAnswer: '2',
    options: [
      'Es incorrecto: el producto punto da 2, no 4.',
      'Es incorrecto: el gradiente est\u00E1 mal calculado.',
      'Es incorrecto: u debe ser unitario.',
      'Es correcto, no hay error.'
    ]
  },
  {
    problem: 'Identifica la superficie: z = 4 - x\u00B2 - y\u00B2',
    incorrectSolution: 'Es un cono porque z tiene grado 1 y las otras variables est\u00E1n al cuadrado.',
    errorDescription: 'Cuando una variable es lineal y las otras dos est\u00E1n al cuadrado, es un paraboloide, no un cono. El cono tiene la variable tambi\u00E9n al cuadrado.',
    correctAnswer: 'Paraboloide',
    options: [
      'Es incorrecto porque es un paraboloide, no un cono.',
      'Es incorrecto porque es un hiperboloide.',
      'Es incorrecto porque es un cilindro.',
      'Es incorrecto porque es una esfera.'
    ]
  },
  {
    problem: 'Modela un tanque cil\u00EDndrico de radio 3 y altura 5.',
    incorrectSolution: 'E = { (x,y,z) | x\u00B2 + y\u00B2 \u2264 9, 0 \u2264 z \u2264 5 }',
    errorDescription: 'Esta respuesta es correcta. La regi\u00F3n de un cilindro de radio r=3 y altura h=5 es exactamente {x\u00B2+y\u00B2 \u2264 9, 0 \u2264 z \u2264 5}.',
    correctAnswer: 'Correcta',
    options: [
      'Es incorrecto: falta incluir x e y.',
      'Es incorrecto: la desigualdad del cilindro es \u2265.',
      'Es incorrecto: el radio deber\u00EDa ser \u221A3.',
      'En realidad est\u00E1 correcto.'
    ]
  }
];

function startCommonError() {
  state.commonError.exercises = shuffle([...ERROR_EXERCISES]);
  state.commonError.currentIndex = 0;

  document.getElementById('common-error-init').classList.add('hidden');
  document.getElementById('common-error-game').classList.remove('hidden');
  document.getElementById('error-next-btn').classList.add('hidden');

  renderCommonError();
}

function renderCommonError() {
  const ce = state.commonError;
  const ex = ce.exercises[ce.currentIndex];
  if (!ex) {
    document.getElementById('common-error-game').innerHTML = '<div class="mode-init"><p>Has completado todos los ejercicios.</p><button class="btn btn-primary" id="error-restart">Reiniciar</button></div>';
    document.getElementById('error-restart').addEventListener('click', startCommonError);
    return;
  }

  document.getElementById('error-problem').innerHTML = '<strong>Problema:</strong><br>' + ex.problem;
  document.getElementById('error-solution').innerHTML = '<strong>Soluci\u00F3n propuesta (contiene un error):</strong><br>' + ex.incorrectSolution;

  const optsContainer = document.getElementById('error-options');
  optsContainer.innerHTML = '';
  ex.options.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.textContent = opt;
    btn.addEventListener('click', () => handleErrorAnswer(opt, btn));
    optsContainer.appendChild(btn);
  });

  document.getElementById('error-feedback').classList.add('hidden');
  document.getElementById('error-next-btn').classList.add('hidden');
}

function handleErrorAnswer(opt, btn) {
  const ex = state.commonError.exercises[state.commonError.currentIndex];
  const feedback = document.getElementById('error-feedback');
  const optsContainer = document.getElementById('error-options');

  // Disable all buttons
  optsContainer.querySelectorAll('.option-btn').forEach(b => b.disabled = true);

  // Find the correct option index (the one that references the correct answer)
  const correctIdx = ex.options.findIndex(o => o.includes(ex.correctAnswer) || o.includes('correcto') || (ex.correctAnswer === 'Correcta' && o === ex.options[3]));
  const userIdx = ex.options.indexOf(opt);

  const isCorrect = (ex.correctAnswer === 'Correcta') ? (userIdx === 3) : (userIdx === correctIdx);

  if (isCorrect) {
    btn.classList.add('correct-choice');
    feedback.className = 'error-feedback correct';
    feedback.innerHTML = '\u2714 <strong>Correcto.</strong><br>' + ex.errorDescription;
  } else {
    btn.classList.add('wrong-choice');
    optsContainer.querySelectorAll('.option-btn')[correctIdx >= 0 ? correctIdx : 3].classList.add('correct-choice');
    feedback.className = 'error-feedback incorrect';
    feedback.innerHTML = '\u2718 <strong>Incorrecto.</strong><br>' + ex.errorDescription;
  }

  feedback.classList.remove('hidden');
  document.getElementById('error-next-btn').classList.remove('hidden');
  document.getElementById('error-next-btn').onclick = nextCommonError;

  updateProgress('surfaces', isCorrect, { question: ex.problem, correctAnswer: ex.correctAnswer, userAnswer: opt });
}

function nextCommonError() {
  state.commonError.currentIndex++;
  renderCommonError();
}

/* ---------- EXAM EVIDENCE MODE ---------- */
function generateEvidence() {
  const type = document.getElementById('evidence-type').value;
  let evidence = '';

  switch (type) {
    case 'surface': {
      const tpl = randChoice(SURFACE_TEMPLATES);
      let r = randInt(2, 16);
      const eq = tpl.equation.replace('{r}', r).replace('{a}', randInt(1,6)).replace('{b}', randInt(1,6)).replace('{c}', randInt(1,6)).replace('{d}', randInt(1,12));
      evidence = 'IDENTIFICACIÓN DE SUPERFICIE CUÁDRICA\n\n' +
        'Ecuación dada: ' + eq + '\n\n' +
        'Análisis:\n' +
        '- ' + tpl.pattern + '\n\n' +
        'Conclusión: La superficie es un ' + tpl.desc + '.\n\n' +
        'Justificación formal: ' + tpl.hint;
      break;
    }
    case 'gradient': {
      const prob = generateGradientProblem('medium');
      evidence = 'CÁLCULO DE GRADIENTE Y DERIVADA DIRECCIONAL\n\n' +
        'Función: ' + prob.functionStr + '\n' +
        'Punto: P(' + prob.point.x + ', ' + prob.point.y + ')\n\n' +
        '1. Derivadas parciales:\n' + prob.gx + '\n' + prob.gy + '\n\n' +
        '2. Vector gradiente en P:\n\u2207f(P) = \u27E8' + prob.gxVal + ', ' + prob.gyVal + '\u27E9\n\n' +
        '3. Máxima razón de cambio en P:\n||\u2207f(P)|| = ' + prob.gradNorm.toFixed(4) + '\n\n' +
        '4. Derivada direccional en dirección u = \u27E81, 1\u27E9 (unitario):\nD_u f(P) = \u2207f(P) · u = ' + prob.dirDeriv.toFixed(4) + '\n\n' +
        '5. Dirección de máximo crecimiento: \u27E8' + prob.gxVal + ', ' + prob.gyVal + '\u27E9\n' +
        '6. Dirección de máximo decrecimiento: \u27E8' + (-prob.gxVal) + ', ' + (-prob.gyVal) + '\u27E9';
      break;
    }
    case 'directional': {
      const prob = generateGradientProblem('medium');
      evidence = 'DERIVADA DIRECCIONAL\n\n' +
        'Función: ' + prob.functionStr + '\n' +
        'Punto: P(' + prob.point.x + ', ' + prob.point.y + ')\n\n' +
        'Vector gradiente: \u2207f(P) = \u27E8' + prob.gxVal + ', ' + prob.gyVal + '\u27E9\n\n' +
        'Vector unitario u: se normaliza el vector dirección dado.\n\n' +
        'Derivada direccional:\nD_u f(P) = \u2207f(P) · u\n\n' +
        'Interpretación: tasa de cambio de f en la dirección de u.\n' +
        'Máxima razón de cambio: ||\u2207f(P)|| = ' + prob.gradNorm.toFixed(4) + '\n' +
        'Dirección de máximo crecimiento: Misma dirección de \u2207f(P).';
      break;
    }
    case 'domain': {
      const prob = generateDomainProblem('medium');
      evidence = 'DETERMINACIÓN DE DOMINIO\n\n' +
        'Función: f(x,y) = ' + prob.functionStr + '\n\n' +
        'Restricciones:\n' +
        '- ln(A) está definido si A > 0.\n' +
        '- 1/\u221A(B) está definido si B > 0 (el denominador no puede ser cero ni negativo bajo la raíz).\n\n' +
        'Aplicando las restricciones:\n' + prob.restrictions + '\n\n' +
        'Dominio: Dom(f) = { (x,y) \u2208 \u211D\u00B2 | ' + prob.correctAnswer + ' }';
      break;
    }
    case 'region': {
      const prob = generateRegionProblem('medium');
      evidence = 'DESCRIPCIÓN DE REGIÓN\n\n' +
        'Región E en el primer octante limitada por:\n' + prob.surfaces + '\n\n' +
        'Proyección:\n' + prob.projection + '\n\n' +
        'Descripción ordenada:\n' + prob.ordered + '\n\n' +
        'Justificación: La región se describe barriendo desde el plano coordenado inferior (z=0) hasta la superficie superior, con la proyección determinada por la intersección de las superficies laterales en el plano XY.';
      break;
    }
  }

  document.getElementById('evidence-output').classList.remove('hidden');
  document.getElementById('evidence-card').textContent = evidence;
}

function copyEvidence() {
  const text = document.getElementById('evidence-card').textContent;
  navigator.clipboard.writeText(text).then(() => {
    showToast('Evidencia copiada al portapapeles');
  }).catch(() => showToast('No se pudo copiar'));
}

/* ---------- PROJECTION MODE ---------- */
function startProjection() {
  state.projection.exercises = [];
  for (let i = 0; i < 5; i++) {
    state.projection.exercises.push(generateRegionProblem('medium'));
  }
  state.projection.currentIndex = 0;

  document.getElementById('projection-init').classList.add('hidden');
  document.getElementById('projection-game').classList.remove('hidden');
  document.getElementById('projection-next-btn').classList.add('hidden');

  renderProjection();
}

function renderProjection() {
  const pr = state.projection;
  const ex = pr.exercises[pr.currentIndex];
  if (!ex) {
    document.getElementById('projection-game').innerHTML = '<div class="mode-init"><p>Has completado todos los ejercicios.</p><button class="btn btn-primary" id="proj-restart">Reiniciar</button></div>';
    document.getElementById('proj-restart').addEventListener('click', startProjection);
    return;
  }

  document.getElementById('projection-region').innerHTML = '<strong>Regi\u00F3n E en el primer octante limitada por:</strong><br>' + ex.surfaces;

  document.getElementById('projection-description').classList.add('hidden');
  document.getElementById('projection-feedback').classList.add('hidden');
  document.getElementById('projection-next-btn').classList.add('hidden');

  document.querySelectorAll('.plane-btn').forEach(btn => {
    btn.classList.remove('correct-choice', 'wrong-choice');
    btn.disabled = false;
    btn.onclick = () => handleProjectionAnswer(btn.dataset.plane, btn);
  });
}

function handleProjectionAnswer(plane, btn) {
  const ex = state.projection.exercises[state.projection.currentIndex];
  const feedback = document.getElementById('projection-feedback');
  const desc = document.getElementById('projection-description');

  document.querySelectorAll('.plane-btn').forEach(b => b.disabled = true);

  const isCorrect = plane === ex.correctPlane;

  if (isCorrect) {
    btn.classList.add('correct-choice');
    feedback.className = 'projection-feedback correct';
    feedback.innerHTML = '\u2714 Correcto. La proyecci\u00F3n se hace sobre el plano ' + plane.toUpperCase() + '.';
  } else {
    btn.classList.add('wrong-choice');
    document.querySelector('.plane-btn[data-plane="' + ex.correctPlane + '"]').classList.add('correct-choice');
    feedback.className = 'projection-feedback incorrect';
    feedback.innerHTML = '\u2718 Incorrecto. La proyecci\u00F3n correcta es sobre ' + ex.correctPlane.toUpperCase() + '.';
  }

  feedback.classList.remove('hidden');
  desc.classList.remove('hidden');
  desc.innerHTML = '<strong>Proyecci\u00F3n:</strong><br>' + ex.projection;
  document.getElementById('projection-next-btn').classList.remove('hidden');
  document.getElementById('projection-next-btn').onclick = nextProjection;

  updateProgress('regions', isCorrect, {
    question: ex.surfaces,
    correctAnswer: ex.correctPlane.toUpperCase(),
    userAnswer: plane.toUpperCase()
  });
}

function nextProjection() {
  state.projection.currentIndex++;
  renderProjection();
}

/* ---------- FORMULA BANK ---------- */
const FORMULAS = [
  { name: 'Cilindro circular', formula: 'x\u00B2 + y\u00B2 = r\u00B2', pattern: 'Falta una variable. La directriz es la curva en el plano de las variables presentes.', example: 'x\u00B2 + z\u00B2 = 9 es un cilindro (falta y).', pitfall: 'No confundir con esfera: la esfera tiene las tres variables.' },
  { name: 'Esfera', formula: 'x\u00B2 + y\u00B2 + z\u00B2 = r\u00B2', pattern: 'Tres variables al cuadrado, mismo coeficiente positivo, igual a constante.', example: 'x\u00B2 + y\u00B2 + z\u00B2 = 25 (esfera de radio 5).', pitfall: 'Si los coeficientes son distintos, es un elipsoide, no esfera.' },
  { name: 'Paraboloide el\u00EDptico', formula: 'z = x\u00B2 + y\u00B2', pattern: 'Una variable lineal, las otras dos al cuadrado con mismo signo.', example: 'z = x\u00B2 + y\u00B2 abre hacia arriba. z = 4 - x\u00B2 - y\u00B2 abre hacia abajo.', pitfall: 'No confundir con cono. El cono tiene z\u00B2 en lugar de z.' },
  { name: 'Cono circular', formula: 'z\u00B2 = x\u00B2 + y\u00B2', pattern: 'Una variable al cuadrado igual a la suma de otras dos al cuadrado.', example: 'z\u00B2 = x\u00B2 + y\u00B2 (cono con eje z).', pitfall: 'Si la variable no est\u00E1 al cuadrado (z = x\u00B2 + y\u00B2), es paraboloide.' },
  { name: 'Plano', formula: 'Ax + By + Cz = D', pattern: 'Sin cuadrados. Todas las variables son lineales.', example: '2x + 3y - z = 6.', pitfall: 'Cualquier t\u00E9rmino al cuadrado descarta que sea plano.' },
  { name: 'Hiperboloide de una hoja', formula: 'x\u00B2 + y\u00B2 - z\u00B2 = 1', pattern: 'Dos variables con signo +, una con signo -, igual a 1.', example: 'x\u00B2 + y\u00B2 - z\u00B2 = 1 (eje z).', pitfall: 'No confundir con cono: aqu\u00ED la constante es 1, no 0.' },
  { name: 'Hiperboloide de dos hojas', formula: 'z\u00B2 - x\u00B2 - y\u00B2 = 1', pattern: 'Una variable con signo +, dos con signo -, igual a 1.', example: 'z\u00B2 - x\u00B2 - y\u00B2 = 1 (eje z).', pitfall: 'Dos hojas separadas. No confundir con una hoja.' },
  { name: 'Elipsoide', formula: 'x\u00B2/a\u00B2 + y\u00B2/b\u00B2 + z\u00B2/c\u00B2 = 1', pattern: 'Tres variables al cuadrado, mismo signo, igual a 1, coeficientes posiblemente distintos.', example: 'x\u00B2/4 + y\u00B2/9 + z\u00B2/16 = 1.', pitfall: 'Si a=b=c, es una esfera, caso particular del elipsoide.' },
  { name: 'Dominio logaritmo', formula: 'ln(A) \u21D2 A > 0', pattern: 'El argumento del logaritmo debe ser estrictamente positivo.', example: 'f(x,y) = ln(x + y - 3) \u21D2 x + y > 3.', pitfall: 'No usar \u2265. El logaritmo de cero no est\u00E1 definido.' },
  { name: 'Dominio ra\u00EDz en denominador', formula: '1/\u221A(B) \u21D2 B > 0', pattern: 'El radicando debe ser estrictamente positivo (no puede ser 0).', example: 'f(x,y) = 1/\u221A(y - x\u00B2) \u21D2 y > x\u00B2.', pitfall: 'Si B = 0, el denominador se anula. Se requiere B > 0 estricto.' },
  { name: 'Gradiente', formula: '\u2207f = \u27E8f\u2093, f_y\u27E9', pattern: 'Vector de derivadas parciales. Apunta en direcci\u00F3n de m\u00E1ximo crecimiento.', example: 'f(x,y)=x\u00B2y \u21D2 \u2207f=\u27E82xy, x\u00B2\u27E9.', pitfall: 'No olvidar derivar respecto a cada variable por separado.' },
  { name: 'Derivada direccional', formula: 'D_u f(P) = \u2207f(P) \u00B7 u', pattern: 'Producto punto del gradiente con el vector unitario u.', example: '\u2207f(1,2)=\u27E83,4\u27E9, u=\u27E81,0\u27E9 \u21D2 D_u f = 3.', pitfall: 'El vector u debe ser unitario. Si no lo es, normalizarlo primero.' },
  { name: 'M\u00E1xima raz\u00F3n de cambio', formula: '||\u2207f(P)|| = \u221A(f\u2093\u00B2 + f_y\u00B2)', pattern: 'Es la magnitud del gradiente. Mayor valor propio del cambio.', example: '\u2207f(1,1)=\u27E82,2\u27E9 \u21D2 ||\u2207f|| = \u221A8 \u2248 2.828.', pitfall: 'No es un vector, es un escalar (n\u00FAmero).' }
];

function renderFormulaBank() {
  const container = document.getElementById('formula-grid');
  if (!container) return;
  container.innerHTML = FORMULAS.map(f => `
    <div class="formula-card">
      <h3>${f.formula}</h3>
      <p class="pattern"><strong>${f.name}</strong> — ${f.pattern}</p>
      <p class="example">Ej: ${f.example}</p>
      <p class="pitfall">Error común: ${f.pitfall}</p>
    </div>
  `).join('');
}

/* ---------- FLASHCARDS ---------- */
const FLASHCARDS = [
  { front: 'Cilindro', back: 'x\u00B2 + y\u00B2 = r\u00B2<br><br>Patrón: Falta una variable. La directriz es la curva en el plano de las variables presentes.' },
  { front: 'Esfera', back: 'x\u00B2 + y\u00B2 + z\u00B2 = r\u00B2<br><br>Patrón: Tres variables al cuadrado, mismo coeficiente, suma igual a constante.' },
  { front: 'Paraboloide', back: 'z = x\u00B2 + y\u00B2<br><br>Patrón: Una variable lineal, las otras dos al cuadrado.' },
  { front: 'Cono', back: 'z\u00B2 = x\u00B2 + y\u00B2<br><br>Patrón: Variable al cuadrado = suma de cuadrados.' },
  { front: 'Plano', back: 'Ax + By + Cz = D<br><br>Patrón: Sin cuadrados. Todas las variables lineales.' },
  { front: 'Hiperboloide 1 hoja', back: 'x\u00B2 + y\u00B2 - z\u00B2 = 1<br><br>Patrón: Dos signos + y uno -.' },
  { front: 'Hiperboloide 2 hojas', back: 'z\u00B2 - x\u00B2 - y\u00B2 = 1<br><br>Patrón: Un signo + y dos -.' },
  { front: 'ln(A) → A > 0', back: 'Dominio de logaritmo: el argumento debe ser estrictamente positivo. No usar \u2265.' },
  { front: '1/\u221A(B) → B > 0', back: 'Dominio con raíz en denominador: radicando estrictamente positivo para evitar división por cero.' },
  { front: '\u2207f = \u27E8f\u2093, f_y\u27E9', back: 'Vector gradiente. Apunta en dirección de máximo crecimiento. Cada componente es la derivada parcial.' },
  { front: 'D_u f = \u2207f \u00B7 u', back: 'Derivada direccional. Producto punto del gradiente con vector unitario. u debe ser unitario.' },
  { front: '||\u2207f||', back: 'Máxima razón de cambio. Magnitud del gradiente. Es un escalar, no un vector.' },
  { front: 'Elipsoide', back: 'x\u00B2/a\u00B2 + y\u00B2/b\u00B2 + z\u00B2/c\u00B2 = 1<br><br>Patrón: Todas al cuadrado, mismo signo, igual a 1.' }
];

function renderFlashcard() {
  state.flashcardIndex = 0;
  updateFlashcard();
}

function updateFlashcard() {
  const card = document.getElementById('flashcard');
  const fc = FLASHCARDS[state.flashcardIndex];
  card.classList.remove('flipped');
  document.getElementById('flashcard-front').innerHTML = '<h3>' + fc.front + '</h3>';
  document.getElementById('flashcard-back').innerHTML = '<p>' + fc.back + '</p>';
  document.getElementById('flashcard-counter').textContent = (state.flashcardIndex + 1) + ' / ' + FLASHCARDS.length;
}

/* ---------- CHECKLIST ---------- */
const CHECKLIST_ITEMS = [
  'Identifico superficies cuádricas (cilindro, esfera, paraboloide, cono, hiperboloides, plano).',
  'Hallo trazas con planos coordenados.',
  'Describo regiones en el primer octante limitadas por superficies.',
  'Calculo dominio de funciones de dos variables con ln y raíces.',
  'Grafico el dominio en el plano XY.',
  'Dibujo curvas de nivel de funciones sencillas.',
  'Calculo derivadas parciales correctamente.',
  'Calculo el vector gradiente y lo evalúo en un punto.',
  'Calculo la derivada direccional usando vector unitario.',
  'Determino la máxima razón de cambio como ||\u2207f||.',
  'Identifico dirección de máximo crecimiento y decrecimiento.',
  'Modelo tanques con cilindros y paraboloides.',
  'Escribo la descripción ordenada de una región volumétrica.'
];

function renderChecklist() {
  const container = document.getElementById('checklist-container');
  if (!container) return;
  container.innerHTML = CHECKLIST_ITEMS.map((item, i) => {
    const checked = state.progress.checklist && state.progress.checklist[i];
    return `<div class="checklist-item${checked ? ' checked' : ''}" data-index="${i}">
      <div class="checklist-check">${checked ? '\u2714' : ''}</div>
      <span class="checklist-label">${item}</span>
    </div>`;
  }).join('');

  container.querySelectorAll('.checklist-item').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.index);
      if (!state.progress.checklist) state.progress.checklist = {};
      state.progress.checklist[idx] = !state.progress.checklist[idx];
      saveProgress();
      renderChecklist();
    });
  });
}

/* ---------- MOCK EXAM MODE ---------- */
function startMockExam() {
  const p = state.mockExam;
  p.exercises = [
    generateSurfaceProblem('hard'),
    generateSurfaceProblem('hard'),
    generateDomainProblem('medium'),
    generateGradientProblem('medium'),
    Math.random() < 0.5 ? generateRegionProblem('hard') : generateTankProblem('hard')
  ];
  p.currentIndex = 0;
  p.answers = [];
  p.running = true;
  p.timeLeft = 2700;

  document.getElementById('mock-init').classList.add('hidden');
  document.getElementById('mock-results').classList.add('hidden');
  document.getElementById('mock-exam-body').classList.remove('hidden');

  updateMockTimer();
  if (p.timer) clearInterval(p.timer);
  p.timer = setInterval(() => {
    p.timeLeft--;
    updateMockTimer();
    if (p.timeLeft <= 0) {
      clearInterval(p.timer);
      finishMockExam();
    }
  }, 1000);

  renderMockQuestion();
}

function updateMockTimer() {
  const p = state.mockExam;
  const mins = Math.floor(p.timeLeft / 60);
  const secs = p.timeLeft % 60;
  const el = document.getElementById('mock-timer');
  el.textContent = mins + ':' + (secs < 10 ? '0' : '') + secs;
  el.classList.toggle('warning', p.timeLeft < 300);
}

function renderMockQuestion() {
  const p = state.mockExam;
  const ex = p.exercises[p.currentIndex];
  if (!ex) return finishMockExam();

  document.getElementById('mock-progress').textContent = 'Pregunta ' + (p.currentIndex + 1) + '/5';

  const container = document.getElementById('mock-exercise');
  container.innerHTML = '';

  // Question body
  let html = '<div class="exercise-panel">';
  html += '<div class="exercise-body">';
  html += '<div class="exercise-question">' + ex.question + '</div>';

  if (ex.subquestions) {
    const sub = ex.subquestions[0];
    html += '<div class="exercise-question">' + sub.question + '</div>';
    if (sub.options) {
      html += '<div class="exercise-options">';
      sub.options.forEach(opt => {
        html += '<button class="option-btn mock-option" data-answer="' + escapeHTML(opt) + '">' + opt + '</button>';
      });
      html += '</div>';
    } else {
      html += '<div class="exercise-math-input"><input type="text" class="input-field mock-input" placeholder="Escribe tu respuesta..."></div>';
    }
  } else if (ex.options) {
    html += '<div class="exercise-options">';
    ex.options.forEach(opt => {
      html += '<button class="option-btn mock-option" data-answer="' + escapeHTML(opt) + '">' + opt + '</button>';
    });
    html += '</div>';
  } else {
    html += '<div class="exercise-math-input"><input type="text" class="input-field mock-input" placeholder="Escribe tu respuesta..."></div>';
  }

  html += '</div>';
  html += '<div class="exercise-actions">';
  html += '<button class="btn btn-primary" id="mock-next-btn">Siguiente</button>';
  html += '</div>';
  html += '</div>';

  container.innerHTML = html;

  // Bind events
  container.querySelectorAll('.mock-option').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.mock-option').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  document.getElementById('mock-next-btn').addEventListener('click', advanceMockQuestion);
}

function advanceMockQuestion() {
  const p = state.mockExam;
  const ex = p.exercises[p.currentIndex];

  // Get answer
  let userAnswer;
  const selected = document.querySelector('.mock-option.selected');
  if (selected) {
    userAnswer = selected.dataset.answer;
  } else {
    const input = document.querySelector('.mock-input');
    if (input) userAnswer = input.value.trim();
  }

  let correctAnswer;
  if (ex.subquestions) {
    correctAnswer = ex.subquestions[0].answer;
  } else {
    correctAnswer = ex.correctAnswer;
  }

  const isCorrect = normalizeAnswer(userAnswer || '') === normalizeAnswer(correctAnswer);

  p.answers.push({
    question: ex.question,
    correctAnswer,
    userAnswer: userAnswer || '(sin respuesta)',
    isCorrect,
    topic: ex.topic,
    solution: ex.solution
  });

  p.currentIndex++;
  if (p.currentIndex >= p.exercises.length) {
    finishMockExam();
  } else {
    renderMockQuestion();
  }
}

function finishMockExam() {
  const p = state.mockExam;
  p.running = false;
  clearInterval(p.timer);

  document.getElementById('mock-exam-body').classList.add('hidden');
  document.getElementById('mock-results').classList.remove('hidden');

  const correct = p.answers.filter(a => a.isCorrect).length;
  const total = p.answers.length;
  const grade = total > 0 ? (correct / total) * 7.0 : 0;

  document.getElementById('mock-correct').textContent = correct;
  document.getElementById('mock-incorrect').textContent = total - correct;
  document.getElementById('mock-grade').textContent = grade.toFixed(1);

  // Review
  const reviewDiv = document.getElementById('mock-review');
  reviewDiv.innerHTML = '<h3 style="margin-bottom:12px">Revisi\u00F3n</h3>' +
    p.answers.map((a, i) => `
      <div class="mock-review-item ${a.isCorrect ? 'correct' : 'incorrect'}">
        <strong>Pregunta ${i + 1}:</strong> ${a.isCorrect ? '\u2714' : '\u2718'} ${a.question.substring(0, 100)}...<br>
        <span>Tu respuesta: ${a.userAnswer}</span><br>
        <span>Correcta: ${a.correctAnswer}</span>
      </div>
    `).join('');

  // Topics to review
  const wrongTopics = p.answers.filter(a => !a.isCorrect).map(a => a.topic);
  const topicLabels = { surfaces: 'Superficies cu\u00E1dricas', regions: 'Regiones y proyecciones', domain: 'Dominio', gradient: 'Gradiente y derivada direccional', tank: 'Modelaci\u00F3n tipo tanque' };
  const uniqueWrong = [...new Set(wrongTopics)];
  const topicsDiv = document.getElementById('mock-topics');
  if (uniqueWrong.length > 0) {
    topicsDiv.innerHTML = '<strong>Temas a repasar:</strong><br>' + uniqueWrong.map(t => '\u2022 ' + (topicLabels[t] || t)).join('<br>');
  } else {
    topicsDiv.innerHTML = '<strong>\u00A1Excelente! Dominas todos los temas.</strong>';
  }

  // Save progress
  p.answers.forEach(a => {
    updateProgress(a.topic, a.isCorrect, {
      question: a.question,
      correctAnswer: a.correctAnswer,
      userAnswer: a.userAnswer,
      explanation: a.solution ? a.solution.map(s => s.text).join(' ') : ''
    });
  });

  state.progress.mockExams.push({
    date: new Date().toISOString(),
    grade: grade.toFixed(1),
    correct,
    total
  });
  saveProgress();
}

/* ---------- MY ERRORS MODE ---------- */
function renderErrors() {
  const container = document.getElementById('errors-list');
  const empty = document.getElementById('errors-empty');

  if (!container) return;

  const errors = state.progress.errors || [];

  if (errors.length === 0) {
    container.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  container.innerHTML = errors.slice().reverse().map((e, i) => `
    <div class="error-entry">
      <div class="error-entry-header">
        <span class="badge badge-red">${getTopicLabel(e.topic)}</span>
        <span style="font-size:0.75rem;color:var(--text-muted)">${new Date(e.date).toLocaleDateString()}</span>
      </div>
      <div class="error-entry-question">${e.question}</div>
      <div class="error-entry-answer">Tu respuesta: <span style="color:var(--accent-red)">${e.userAnswer || '(sin respuesta)'}</span> &rarr; Correcta: <span style="color:var(--accent-green)">${e.correctAnswer}</span></div>
    </div>
  `).join('');
}

/* ---------- INTENSIVE TRAINING MODE ---------- */
function startIntensive() {
  const weakest = getWeakestTopic();
  const labels = { surfaces: 'Superficies cu\u00E1dricas', regions: 'Regiones y proyecciones', domain: 'Dominio', gradient: 'Gradiente y derivada direccional', tank: 'Modelaci\u00F3n tipo tanque' };
  document.getElementById('intensive-topic-display').innerHTML = '<strong>Tema de entrenamiento:</strong> ' + (labels[weakest] || weakest);

  state.intensive.exercises = [];
  for (let i = 0; i < 10; i++) {
    state.intensive.exercises.push(generateProblem(weakest, 'medium'));
  }
  state.intensive.currentIndex = 0;
  state.intensive.correct = 0;
  state.intensive.incorrect = 0;
  state.intensive.answered = false;

  document.getElementById('intensive-body').classList.add('hidden');
  document.getElementById('intensive-results').classList.add('hidden');
  renderIntensiveExercise();
}

function renderIntensiveExercise() {
  const it = state.intensive;
  const ex = it.exercises[it.currentIndex];
  if (!ex) return finishIntensive();

  const container = document.getElementById('intensive-exercise');
  container.classList.remove('hidden');
  it.answered = false;

  let html = '<div class="exercise-panel">';
  html += '<div class="exercise-header"><div class="exercise-meta"><span class="badge badge-blue">' + getTopicLabel(ex.topic) + '</span>';
  html += '<span class="exercise-counter">' + (it.currentIndex + 1) + '/10</span></div></div>';
  html += '<div class="exercise-body">';
  html += '<div class="exercise-question">' + ex.question + '</div>';

  if (ex.subquestions) {
    const sub = ex.subquestions[0];
    html += '<div class="exercise-question">' + sub.question + '</div>';
    if (sub.options) {
      html += '<div class="exercise-options">';
      sub.options.forEach(opt => {
        html += '<button class="option-btn intensive-option">' + opt + '</button>';
      });
      html += '</div>';
    } else {
      html += '<div class="exercise-math-input"><input type="text" class="input-field intensive-input" placeholder="Escribe tu respuesta..."></div>';
    }
  } else if (ex.options) {
    html += '<div class="exercise-options">';
    ex.options.forEach(opt => {
      html += '<button class="option-btn intensive-option">' + opt + '</button>';
    });
    html += '</div>';
  } else {
    html += '<div class="exercise-math-input"><input type="text" class="input-field intensive-input" placeholder="Escribe tu respuesta..."></div>';
  }

  html += '</div>';
  html += '<div id="intensive-feedback" class="exercise-feedback hidden"></div>';
  html += '<div class="exercise-actions">';
  html += '<button class="btn btn-primary" id="intensive-check-btn">Verificar</button>';
  html += '<button class="btn btn-secondary hidden" id="intensive-next-btn">Siguiente</button>';
  html += '</div>';
  html += '</div>';

  container.innerHTML = html;

  // Bind events
  container.querySelectorAll('.intensive-option').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.intensive-option').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  document.getElementById('intensive-check-btn').addEventListener('click', checkIntensiveAnswer);
}

function checkIntensiveAnswer() {
  const it = state.intensive;
  if (it.answered) return;
  it.answered = true;

  const ex = it.exercises[it.currentIndex];
  let userAnswer, correctAnswer;

  if (ex.subquestions) {
    correctAnswer = ex.subquestions[0].answer;
  } else {
    correctAnswer = ex.correctAnswer;
  }

  const selected = document.querySelector('.intensive-option.selected');
  if (selected) {
    userAnswer = selected.textContent;
  } else {
    const input = document.querySelector('.intensive-input');
    userAnswer = input ? input.value.trim() : '';
  }

  const isCorrect = normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer);
  const feedback = document.getElementById('intensive-feedback');
  feedback.classList.remove('hidden', 'correct', 'incorrect');
  feedback.classList.add(isCorrect ? 'correct' : 'incorrect');
  feedback.innerHTML = isCorrect
    ? '\u2714 Correcto.'
    : '\u2718 Incorrecto. La respuesta correcta es: <strong>' + correctAnswer + '</strong>';

  if (isCorrect) it.correct++;
  else it.incorrect++;

  document.getElementById('intensive-check-btn').classList.add('hidden');
  document.getElementById('intensive-next-btn').classList.remove('hidden');
  document.getElementById('intensive-next-btn').addEventListener('click', () => {
    it.currentIndex++;
    if (it.currentIndex >= it.exercises.length) finishIntensive();
    else renderIntensiveExercise();
  });

  updateProgress(ex.topic, isCorrect, { question: ex.question, correctAnswer, userAnswer });
}

function finishIntensive() {
  const it = state.intensive;
  document.getElementById('intensive-exercise').classList.add('hidden');
  document.getElementById('intensive-results').classList.remove('hidden');

  document.getElementById('intensive-results-grid').innerHTML = `
    <div class="result-card correct"><span>${it.correct}</span><span>Correctas</span></div>
    <div class="result-card incorrect"><span>${it.incorrect}</span><span>Incorrectas</span></div>
    <div class="result-card"><span>${Math.round((it.correct / (it.correct + it.incorrect || 1)) * 100)}%</span><span>Puntaje</span></div>
  `;

  document.getElementById('intensive-retry').addEventListener('click', startIntensive);
}

/* ---------- CHULETA MODE ---------- */
const CHULETA_FORMULAS = [
  { name: 'Cilindro', formula: 'x\u00B2 + y\u00B2 = r\u00B2' },
  { name: 'Esfera', formula: 'x\u00B2 + y\u00B2 + z\u00B2 = r\u00B2' },
  { name: 'Paraboloide', formula: 'z = x\u00B2 + y\u00B2' },
  { name: 'Paraboloide \u2193', formula: 'z = a - x\u00B2 - y\u00B2' },
  { name: 'Cono', formula: 'z\u00B2 = x\u00B2 + y\u00B2' },
  { name: 'Plano', formula: 'Ax + By + Cz = D' },
  { name: 'Hiperb. 1 hoja', formula: 'x\u00B2 + y\u00B2 - z\u00B2 = 1' },
  { name: 'Hiperb. 2 hojas', formula: 'z\u00B2 - x\u00B2 - y\u00B2 = 1' },
  { name: 'Elipsoide', formula: 'x\u00B2/a\u00B2 + y\u00B2/b\u00B2 + z\u00B2/c\u00B2 = 1' },
  { name: 'ln(A) \u21D2 A > 0', formula: 'Dom logaritmo' },
  { name: '1/\u221A(B) \u21D2 B > 0', formula: 'Dom raíz denom.' },
  { name: '\u2207f = \u27E8f\u2093, f_y\u27E9', formula: 'Gradiente' },
  { name: 'D_u f = \u2207f \u00B7 u', formula: 'Deriv. direccional' },
  { name: '||\u2207f||', formula: 'Máx. razón cambio' },
  { name: '-\u2207f', formula: 'Máx. decrecimiento' }
];

function renderChuleta() {
  const container = document.getElementById('chuleta-grid');
  if (!container) return;
  container.innerHTML = CHULETA_FORMULAS.map(f => `
    <div class="chuleta-card">
      <div class="chuleta-formula">${f.formula}</div>
      <div class="chuleta-name">${f.name}</div>
    </div>
  `).join('');
}

/* ---------- PROGRESS VIEW ---------- */
function renderProgress() {
  const p = state.progress;
  const topics = ['surfaces', 'regions', 'domain', 'gradient', 'tank'];
  const labels = { surfaces: 'Superficies', regions: 'Regiones', domain: 'Dominio', gradient: 'Gradiente', tank: 'Modelación' };
  const colors = ['#38BDF8', '#22C55E', '#FACC15', '#EF4444', '#38BDF8'];

  document.getElementById('topic-bars').innerHTML = topics.map((t, i) => {
    const d = p[t];
    const pct = d.solved > 0 ? Math.round((d.correct / d.solved) * 100) : 0;
    return `<div class="topic-bar">
      <div class="topic-bar-label"><span>${labels[t]}</span><span>${d.correct}/${d.solved} (${pct}%)</span></div>
      <div class="topic-bar-track"><div class="topic-bar-fill" style="width:${pct}%;background:${colors[i]}"></div></div>
    </div>`;
  }).join('');

  const history = document.getElementById('study-history');
  if (p.mockExams && p.mockExams.length > 0) {
    history.innerHTML = '<p style="color:var(--text-secondary)">Simulacros realizados: ' + p.mockExams.length + '</p>' +
      p.mockExams.slice(-5).reverse().map((e, i) => `
        <div class="topic-bar" style="margin-top:8px">
          <div class="topic-bar-label"><span>${new Date(e.date).toLocaleDateString()}</span><span>Nota: ${e.grade} (${e.correct}/${e.total})</span></div>
        </div>
      `).join('');
  } else {
    history.innerHTML = '<p style="color:var(--text-muted)">Aún no has realizado simulacros.</p>';
  }
}

/* ---------- REQUESTED FUNCTION ALIASES ---------- */
function checkAnswer() { checkPracticeAnswer(); }
function showHint() { showPracticeHint(); }
function showSolution() { showPracticeSolution(); }

/* ---------- HELPERS ---------- */
function getTopicLabel(topic) {
  const map = {
    surfaces: 'Superficies',
    regions: 'Regiones',
    domain: 'Dominio',
    gradient: 'Gradiente',
    tank: 'Modelación'
  };
  return map[topic] || topic;
}

function getDifficultyBadge(difficulty) {
  const map = { easy: 'badge-green', medium: 'badge-yellow', hard: 'badge-red' };
  return map[difficulty] || '';
}

function normalizeAnswer(str) {
  if (!str) return '';
  return str.toString().toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[⟨⟨]/g, '<')
    .replace(/[⟩⟩]/g, '>')
    .replace(/,/g, '')
    .replace(/\u00B2/g, '^2')
    .replace(/\u00B3/g, '^3')
    .replace(/\u221A/g, 'sqrt')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2207/g, 'grad')
    .replace(/\u00B7/g, '*');
}

/* ============================================================
   EVENT BINDING
   ============================================================ */
function init() {
  // Sidebar navigation
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(item.dataset.view);
    });
  });

  // Bento card navigation
  document.querySelectorAll('.bento-card[data-view]').forEach(card => {
    card.addEventListener('click', () => {
      const view = card.dataset.view;
      const topic = card.dataset.topic;
      navigateTo(view);
      if (topic && view === 'practice') {
        document.getElementById('practice-topic').value = topic;
      }
    });
  });

  // Back buttons
  document.querySelectorAll('.back-btn').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.view));
  });

  // Ghost buttons with data-view
  document.querySelectorAll('.btn-ghost[data-view]').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.view));
  });

  // Mobile menu toggle
  document.getElementById('menu-toggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebar-overlay').classList.toggle('open');
  });

  document.getElementById('sidebar-overlay').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  });

  // Reset progress
  document.getElementById('reset-progress-btn').addEventListener('click', () => {
    if (confirm('¿Estás seguro de que quieres reiniciar todo tu progreso? Esta acción no se puede deshacer.')) {
      resetProgress();
    }
  });

  // Practice mode
  document.getElementById('start-practice').addEventListener('click', startPractice);
  document.getElementById('practice-check-btn').addEventListener('click', checkPracticeAnswer);
  document.getElementById('practice-hint-btn').addEventListener('click', showPracticeHint);
  document.getElementById('practice-solution-btn').addEventListener('click', showPracticeSolution);
  document.getElementById('practice-retry').addEventListener('click', () => {
    document.getElementById('practice-results').classList.add('hidden');
    document.getElementById('practice-config').classList.remove('hidden');
    document.getElementById('practice-exercise').classList.add('hidden');
  });

  // Fast pattern mode
  document.getElementById('fast-pattern-start').addEventListener('click', startFastPattern);
  document.getElementById('fast-pattern-retry').addEventListener('click', () => {
    document.getElementById('fast-pattern-results').classList.add('hidden');
    document.getElementById('fast-pattern-init').classList.remove('hidden');
  });

  // Common error mode
  document.getElementById('common-error-start').addEventListener('click', startCommonError);

  // Evidence mode
  document.getElementById('generate-evidence').addEventListener('click', generateEvidence);
  document.getElementById('copy-evidence').addEventListener('click', copyEvidence);

  // Projection mode
  document.getElementById('projection-start').addEventListener('click', startProjection);

  // Flashcards
  document.getElementById('flashcard').addEventListener('click', () => {
    document.getElementById('flashcard').classList.toggle('flipped');
  });
  document.getElementById('flashcard-prev').addEventListener('click', () => {
    state.flashcardIndex = (state.flashcardIndex - 1 + FLASHCARDS.length) % FLASHCARDS.length;
    updateFlashcard();
  });
  document.getElementById('flashcard-next').addEventListener('click', () => {
    state.flashcardIndex = (state.flashcardIndex + 1) % FLASHCARDS.length;
    updateFlashcard();
  });

  // Mock exam
  document.getElementById('mock-start').addEventListener('click', startMockExam);
  document.getElementById('mock-retry').addEventListener('click', () => {
    document.getElementById('mock-results').classList.add('hidden');
    document.getElementById('mock-init').classList.remove('hidden');
  });

  // Intensive training
  document.getElementById('intensive-start').addEventListener('click', startIntensive);

  // Keyboard shortcut for flashcards
  document.addEventListener('keydown', (e) => {
    if (state.currentView === 'flashcards') {
      if (e.key === 'ArrowLeft') {
        state.flashcardIndex = (state.flashcardIndex - 1 + FLASHCARDS.length) % FLASHCARDS.length;
        updateFlashcard();
      } else if (e.key === 'ArrowRight') {
        state.flashcardIndex = (state.flashcardIndex + 1) % FLASHCARDS.length;
        updateFlashcard();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('flashcard').classList.toggle('flipped');
      }
    }

    // Enter key to submit answers
    if (e.key === 'Enter' && state.currentView === 'practice') {
      const checkBtn = document.getElementById('practice-check-btn');
      if (checkBtn && !checkBtn.classList.contains('hidden') && !checkBtn.disabled) {
        e.preventDefault();
        checkPracticeAnswer();
      }
    }
  });

  // Scroll animations
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.animate-in').forEach(el => observer.observe(el));

  // Initialize dashboard
  updateDashboardStats();

  // Chatbot Mentor bindings
  document.getElementById('chatbot-resolve').addEventListener('click', () => sendChatMessage('normal'));
  document.getElementById('chatbot-answer-only').addEventListener('click', () => sendChatMessage('solo-respuesta'));
  document.getElementById('chatbot-exam-mode').addEventListener('click', () => sendChatMessage('como-examen'));
  document.getElementById('chatbot-clear').addEventListener('click', clearChat);

  const apiKeyInput = document.getElementById('chatbot-api-key');
  if (apiKeyInput) {
    apiKeyInput.value = getApiKey();
    apiKeyInput.addEventListener('change', () => setApiKey(apiKeyInput.value.trim()));
    apiKeyInput.addEventListener('blur', () => setApiKey(apiKeyInput.value.trim()));
  }

  document.getElementById('chatbot-toggle-key').addEventListener('click', () => {
    const input = document.getElementById('chatbot-api-key');
    if (input.type === 'password') {
      input.type = 'text';
    } else {
      input.type = 'password';
    }
  });

  // Ctrl+Enter to send in chatbot
  document.getElementById('chatbot-input').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      sendChatMessage('normal');
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
