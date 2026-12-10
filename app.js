/* ZAKOPEDIYA MINI APP — Supabase + Alifbo filtri */

const SUPABASE_URL = 'https://yckayzhiutrvkmecjpbh.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_DiMeLr_LlNPJ3x9eaYcjtQ_s0Fdx-RS';
const WORKER_API = 'https://zakopediya-bot.zmurod814.workers.dev';
const PAGE_SIZE = 20;

const tg = window.Telegram?.WebApp;

if (tg) {
    tg.ready();
    tg.expand();

    try {
        tg.setHeaderColor('#101C2E');
        tg.setBackgroundColor('#101C2E');
    } catch (error) {
        console.info('Telegram rang sozlamalari qo‘llanmadi:', error);
    }
}

const supabaseLib = window.supabase;
const db = supabaseLib?.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

const state = {
    page: 'home',
    facts: [],
    allFacts: null,
    letter: '',
    categories: [],
    currentPage: 1,
    search: '',
    category: '',
    total: 0,
    selectedFact: null,
    lastPage: 'encyclopedia',
    quizTotal: 0,
    quizCountTimer: null
};

const $ = (id) => document.getElementById(id);

const pageElements = {
    home: $('homePage'),
    encyclopedia: $('encyclopediaPage'),
    categories: $('categoriesPage'),
    quiz: $('quizPage'),
    rating: $('ratingPage'),
    profile: $('profilePage'),
    factDetail: $('factDetailPage')
};

function notify(message) {
    if (tg?.showAlert) {
        tg.showAlert(message);
    } else {
        window.alert(message);
    }
}

function setStatus(message, kind = '') {
    const el = $('connectionStatus');

    if (!el) return;

    el.textContent = message;
    el.className = `status-line ${kind}`.trim();
}

function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function showPage(name) {
    if (!pageElements[name]) return;

    state.page = name;

    Object.entries(pageElements).forEach(([key, element]) => {
        element.classList.toggle('active', key === name);
    });

    document.querySelectorAll('.nav-item').forEach((item) => {
        item.classList.toggle(
            'active',
            item.dataset.page === name ||
            (name === 'factDetail' && item.dataset.page === 'encyclopedia')
        );
    });

    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });

    if (name === 'encyclopedia' && state.facts.length === 0) {
        loadFacts();
    }

    if (name === 'categories' && state.categories.length === 0 && db) {
        loadSummary().catch(err => console.error(err));
    }
    if (name === 'rating') loadLeaderboard();
    if (name === 'quiz') loadQuizCount();
    if (name === 'profile' && quizState.profile) loadParticipantHistory();
}

/* =========================
   UMUMIY MA'LUMOTLAR
========================= */

async function loadSummary() {
    if (!db) {
        throw new Error(
            'Supabase kutubxonasi yuklanmadi. Internet aloqasini tekshiring.'
        );
    }

    const [
        { count, error: countError },
        { data: categoryRows, error: categoryError }
    ] = await Promise.all([
        db.from('articles').select('id', {
            count: 'exact',
            head: true
        }),

        db.from('articles').select('category').limit(5000)
    ]);

    if (countError) throw countError;
    if (categoryError) throw categoryError;

    const counts = new Map();

    (categoryRows || []).forEach(({ category }) => {
        const name = (category || '').trim() || 'Boshqa';

        counts.set(
            name,
            (counts.get(name) || 0) + 1
        );
    });

    state.categories = [...counts.entries()]
        .map(([name, total]) => ({
            name,
            total
        }))
        .sort((a, b) =>
            b.total - a.total ||
            a.name.localeCompare(b.name, 'uz')
        );

    $('totalFacts').textContent =
        Number(count ?? 0).toLocaleString('uz-UZ');

    $('totalCategories').textContent =
        state.categories.length.toLocaleString('uz-UZ');

    renderCategoryOptions();
    renderCategories();

    return Number(count ?? 0);
}

/* =========================
   KUN FAKTI
========================= */

async function loadDailyFact() {
    if (!db) return;

    const { data, error } = await db
        .from('articles')
        .select('id,title,category,content')
        .order('id', { ascending: true })
        .limit(1);

    if (error) throw error;

    const total =
        Number($('totalFacts').textContent.replace(/\D/g, '')) || 0;

    if (!total) return;

    const offset = Math.floor(Math.random() * total);

    const {
        data: randomRows,
        error: randomError
    } = await db
        .from('articles')
        .select('id,title,category,content')
        .order('id', { ascending: true })
        .range(offset, offset);

    if (randomError) throw randomError;

    const fact = randomRows?.[0] || data?.[0];

    if (!fact) return;

    $('dailyFact').innerHTML = `
        <div class="fact-top">
            <span>KUN FAKTI · ${escapeHtml(fact.category || 'Boshqa')}</span>
            <span>✦</span>
        </div>

        <h2>${escapeHtml(fact.title)}</h2>

        <p>
            ${escapeHtml((fact.content || '').slice(0, 190))}
            ${(fact.content || '').length > 190 ? '…' : ''}
        </p>

        <button class="text-button" id="openDailyFact">
            Batafsil o‘qish ↗
        </button>
    `;

    $('openDailyFact').addEventListener('click', () => {
        openFact(fact, 'home');
    });
}

/* =========================
   KATEGORIYALAR
========================= */

function renderCategoryOptions() {
    const select = $('categoryFilter');

    if (!select) return;

    const selected = state.category;

    select.innerHTML =
        '<option value="">Barcha kategoriyalar</option>' +
        state.categories.map(({ name, total }) => `
            <option value="${escapeHtml(name)}">
                ${escapeHtml(name)} (${total})
            </option>
        `).join('');

    select.value = selected;
}

function renderCategories() {
    const container = $('categoriesList');

    if (!container) return;

    if (!state.categories.length) {
        container.innerHTML = `
            <div class="empty-state">
                Hozircha kategoriyalar topilmadi.
            </div>
        `;
        return;
    }

    container.innerHTML = state.categories.map(({ name, total }) => `
        <button
            class="category-card"
            data-category="${escapeHtml(name)}"
        >
            <span class="category-symbol">◈</span>

            <span class="category-name">
                ${escapeHtml(name)}
            </span>

            <span class="category-count">
                ${total} ta fakt
            </span>

            <span class="category-arrow">›</span>
        </button>
    `).join('');

    container.querySelectorAll('.category-card').forEach((button) => {
        button.addEventListener('click', () => {
            state.category = button.dataset.category;
            state.currentPage = 1;

            $('categoryFilter').value = state.category;

            showPage('encyclopedia');
            loadFacts();
        });
    });
}

/* =========================
   O'ZBEK ALIFBOSI
========================= */

const UZ_ALPHABET = [
    'A', 'B', 'D', 'E', 'F', 'G', 'G‘',
    'H', 'I', 'J', 'K', 'L', 'M', 'N',
    'O', 'O‘', 'P', 'Q', 'R', 'S', 'T',
    'U', 'V', 'X', 'Y', 'Z', 'Sh', 'Ch', 'Ng'
];

/* Sarlavha boshidagi belgilarni olib tashlash */

function cleanTitleStart(title = '') {
    return String(title)
        .trim()
        .replace(/^[\s\p{P}\p{S}]+/u, '')
        .toLocaleLowerCase('uz-UZ');
}

/* Fakt qaysi harf bilan boshlanishini aniqlash */

function getInitialLetter(title = '') {
    const value = cleanTitleStart(title);

    if (!value) return '';

    if (/^\d/.test(value)) return '#';

    if (/^sh/.test(value)) return 'Sh';

    if (/^ch/.test(value)) return 'Ch';

    if (/^ng/.test(value)) return 'Ng';

    if (/^g['ʻʼ’‘`]/.test(value)) return 'G‘';

    if (/^o['ʻʼ’‘`]/.test(value)) return 'O‘';

    const first = value[0].toLocaleUpperCase('uz-UZ');

    return UZ_ALPHABET.includes(first) ? first : '';
}

/* Faktlarni alifbo tartibida saralash */

function compareUzbekTitles(a, b) {
    const aLetter = getInitialLetter(a.title);
    const bLetter = getInitialLetter(b.title);

    const aIndex =
        aLetter === '#' ? 99 : UZ_ALPHABET.indexOf(aLetter);

    const bIndex =
        bLetter === '#' ? 99 : UZ_ALPHABET.indexOf(bLetter);

    if (aIndex !== bIndex) {
        return aIndex - bIndex;
    }

    return cleanTitleStart(a.title).localeCompare(
        cleanTitleStart(b.title),
        'uz'
    );
}

/* Alifbo tugmalarini chiqarish */

function renderAlphabet() {
    const el = $('alphabetFilter');

    if (!el) return;

    const choices = [
        {
            label: 'Barchasi',
            value: ''
        },

        ...UZ_ALPHABET.map(letter => ({
            label: letter,
            value: letter
        })),

        {
            label: '0–9',
            value: '#'
        }
    ];

    el.innerHTML = choices.map(({ label, value }) => `
        <button
            type="button"
            class="alphabet-btn${state.letter === value ? ' active' : ''}"
            data-letter="${escapeHtml(value)}"
            aria-pressed="${state.letter === value ? 'true' : 'false'}"
        >
            ${escapeHtml(label)}
        </button>
    `).join('');

    const result = $('alphabetResult');

    if (result) {
        result.textContent = state.letter
            ? `${state.letter === '#' ? 'Raqamlar' : state.letter} bo‘yicha`
            : 'Barcha harflar';
    }
}

/* =========================
   BARCHA FAKTLARNI YUKLASH
========================= */

async function fetchAllFacts() {
    if (state.allFacts !== null) {
        return state.allFacts;
    }

    const all = [];

    let from = 0;

    const batchSize = 500;

    while (true) {
        const {
            data,
            error
        } = await db
            .from('articles')
            .select('id,title,category,content,created_at')
            .order('id', { ascending: true })
            .range(from, from + batchSize - 1);

        if (error) throw error;

        const batch = data || [];

        all.push(...batch);

        if (batch.length < batchSize) {
            break;
        }

        from += batchSize;
    }

    state.allFacts = all;

    return all;
}

/* =========================
   FAKTLARNI YUKLASH
========================= */

async function loadFacts() {
    if (!db) {
        $('factsList').innerHTML = `
            <div class="error-state">
                Supabase kutubxonasi yuklanmadi. Sahifani yangilang.
            </div>
        `;
        return;
    }

    const container = $('factsList');

    container.innerHTML = `
        <div class="loading">
            Faktlar yuklanmoqda…
        </div>
    `;

    $('prevPage').disabled = true;
    $('nextPage').disabled = true;

    try {
        let filtered = await fetchAllFacts();

        /* Kategoriya bo‘yicha filtrlash */

        if (state.category) {
            filtered = filtered.filter(f =>
                (f.category || 'Boshqa') === state.category
            );
        }

        /* Harf bo‘yicha filtrlash */

        if (state.letter) {
            filtered = filtered.filter(f =>
                getInitialLetter(f.title) === state.letter
            );
        }

        /* Qidiruv */

        if (state.search) {
            const term = state.search.toLocaleLowerCase('uz-UZ');

            filtered = filtered.filter(f =>
                `${f.title || ''} ${f.content || ''}`
                    .toLocaleLowerCase('uz-UZ')
                    .includes(term)
            );
        }

        /* Alifbo bo‘yicha saralash */

        filtered = [...filtered].sort(compareUzbekTitles);

        state.total = filtered.length;

        const totalPages = Math.max(
            1,
            Math.ceil(state.total / PAGE_SIZE)
        );

        if (state.currentPage > totalPages) {
            state.currentPage = totalPages;
        }

        const from = (state.currentPage - 1) * PAGE_SIZE;

        state.facts = filtered.slice(
            from,
            from + PAGE_SIZE
        );

        renderAlphabet();
        renderFacts();

        $('resultCount').textContent =
            `${state.total.toLocaleString('uz-UZ')} ta natija`;

        $('pageInfo').textContent =
            `${state.currentPage} / ${totalPages}`;

        $('prevPage').disabled =
            state.currentPage <= 1;

        $('nextPage').disabled =
            state.currentPage >= totalPages;

    } catch (error) {
        console.error('Faktlarni yuklash xatosi:', error);

        container.innerHTML = `
            <div class="error-state">
                <strong>Faktlarni yuklab bo‘lmadi.</strong>
                <p>${escapeHtml(error.message)}</p>
            </div>
        `;

        $('resultCount').textContent = '';
        $('pageInfo').textContent = '—';
    }
}

/* =========================
   FAKTLARNI EKRANGA CHIQARISH
========================= */

function renderFacts() {
    const container = $('factsList');

    if (!state.facts.length) {
        container.innerHTML = `
            <div class="empty-state">
                Bu so‘rov bo‘yicha fakt topilmadi.
            </div>
        `;
        return;
    }

    container.innerHTML = state.facts.map((fact) => `
        <button
            class="fact-card"
            data-id="${fact.id}"
        >
            <span class="fact-card-meta">
                ${escapeHtml(fact.category || 'Boshqa')}
                <span>№ ${fact.id}</span>
            </span>

            <strong>
                ${escapeHtml(fact.title)}
            </strong>

            <span class="fact-preview">
                ${escapeHtml((fact.content || '').slice(0, 150))}
                ${(fact.content || '').length > 150 ? '…' : ''}
            </span>

            <span class="read-more">
                Batafsil o‘qish ↗
            </span>
        </button>
    `).join('');

    container.querySelectorAll('.fact-card').forEach((button) => {
        button.addEventListener('click', () => {
            const fact = state.facts.find(
                item => String(item.id) === button.dataset.id
            );

            if (fact) {
                openFact(fact, 'encyclopedia');
            }
        });
    });
}

/* =========================
   FAKTNI BATAFSIL OCHISH
========================= */

function openFact(fact, fromPage) {
    state.selectedFact = fact;
    state.lastPage = fromPage;

    $('factDetail').innerHTML = `
        <span class="fact-card-meta">
            ${escapeHtml(fact.category || 'Boshqa')}
            <span>№ ${fact.id}</span>
        </span>

        <h2>${escapeHtml(fact.title)}</h2>

        <div class="fact-content">
            ${escapeHtml(fact.content || '').replace(/\n/g, '<br>')}
        </div>
    `;

    showPage('factDetail');
}

/* =========================
   QIDIRUV
========================= */

function debounce(callback, delay = 350) {
    let timer;

    return (...args) => {
        clearTimeout(timer);

        timer = setTimeout(() => {
            callback(...args);
        }, delay);
    };
}

const runSearch = debounce((value, source) => {
    state.search = value.trim();
    state.currentPage = 1;

    if (source === 'home') {
        $('factSearchInput').value = state.search;
        showPage('encyclopedia');
    } else {
        $('searchInput').value = state.search;
    }

    loadFacts();
}, 350);


/* =========================
   TESTLAR SONI — SUPABASE'DAN
========================= */
async function loadQuizCount() {
    if (!db) return;
    const countEl = $('quizBankCount');
    const homeEl = $('homeQuizCount');
    try {
        const countData = await workerApi('/api/quiz/count');
        state.quizTotal = Number(countData.count || 0);
        if (countEl) countEl.textContent = `${state.quizTotal.toLocaleString('uz-UZ')} ta`;
        if (homeEl) homeEl.textContent = state.quizTotal.toLocaleString('uz-UZ');
        const updated = $('quizBankUpdated');
        if (updated) updated.textContent = `Oxirgi tekshiruv: ${new Date().toLocaleTimeString('uz-UZ', {hour:'2-digit',minute:'2-digit'})}`;
        document.querySelectorAll('.test-lengths button').forEach(button => button.disabled = state.quizTotal < Number(button.dataset.count));
    } catch (error) {
        console.error('Testlar sonini olish xatosi:', error);
        if (countEl) countEl.textContent = 'Aniqlanmadi';
        if (homeEl) homeEl.textContent = '—';
        if ($('quizBankUpdated')) $('quizBankUpdated').textContent = 'Testlar sonini yuklashda xatolik';
    }
}

/* =========================
   TEST TIZIMI
========================= */
const quizState = {
    profile: null,
    attemptId: null,
    questions: [], answers: {}, feedback: {}, checking: {},
    index: 0, startedAt: 0, timerHandle: null, busy: false
};

function rpcRows(data) { return Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []); }
function setAuthMessage(message, error = false) {
    const el = $('authMessage');
    if (el) { el.textContent = message; el.style.color = error ? 'var(--danger)' : 'var(--gold-light)'; }
}
function setQuizMessage(message, error = false) {
    const el = $('quizMessage');
    if (el) { el.textContent = message; el.style.color = error ? 'var(--danger)' : 'var(--gold-light)'; }
}
async function workerApi(path, payload = {}) {
    const initData = tg?.initData || '';
    if (!initData) throw new Error('Zakopediya Telegram ichidan ochilishi kerak. Botdagi Mini App tugmasidan kiring.');
    const response = await fetch(`${WORKER_API}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, initData })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.error || `Server xatosi (${response.status})`);
    return data;
}
function setParticipant(profile) {
    quizState.profile = profile;
    $('quizAuth').hidden = true;
    $('quizProfile').hidden = false;
    $('quizPlay').hidden = true;
    $('quizResult').hidden = true;
    $('quizParticipantName').textContent = profile.nickname;
    $('profileName').textContent = profile.nickname;
    $('profileHint').textContent = profile.telegram_username ? `@${profile.telegram_username}` : 'Telegram akkauntingizga bog‘langan profil';
    $('profileCoins').textContent = Number(profile.coins || 0).toLocaleString('uz-UZ');
    $('profileRatingPoints').textContent = Number(profile.rating_points || 0).toLocaleString('uz-UZ');
    const avatar = $('profileAvatar');
    if (avatar) {
        if (profile.photo_url) avatar.innerHTML = `<img src="${escapeHtml(profile.photo_url)}" alt="Telegram avatari">`;
        else avatar.textContent = '👤';
    }
    setQuizMessage('Profil tayyor. Test turini tanlang.');
    loadParticipantHistory();
}
function clearParticipant() {
    quizState.profile = null;
    $('quizAuth').hidden = false;
    $('quizProfile').hidden = true;
    $('quizPlay').hidden = true;
    $('quizResult').hidden = true;
    $('profileName').textContent = 'Mehmon';
    $('profileHint').textContent = 'Telegram profilingiz yuklanmoqda.';
    $('historyList').innerHTML = '<p class="muted-text">Profilga ulanish kutilmoqda…</p>';
}
async function loadTelegramProfile(nickname = '') {
    const data = await workerApi('/api/profile', nickname ? { nickname } : {});
    if (data.needs_nickname) {
        $('quizAuth').hidden = false;
        $('quizProfile').hidden = true;
        setAuthMessage('Xush kelibsiz! Davom etish uchun 3–20 belgili nickname tanlang.');
        return null;
    }
    setParticipant(data.profile);
    return data.profile;
}
async function createTelegramProfile() {
    const nickname = $('quizNickname').value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(nickname)) {
        setAuthMessage('Nickname 3–20 belgidan iborat bo‘lsin. Faqat lotin harflari, raqam va _ ishlating.', true);
        return;
    }
    $('createProfileBtn').disabled = true;
    setAuthMessage('Profil yaratilmoqda…');
    try {
        const profile = await loadTelegramProfile(nickname);
        if (profile?.created) notify('Profil muvaffaqiyatli yaratildi! Sizga 500 coin berildi.');
    } catch (error) {
        console.error(error);
        setAuthMessage(error.message || 'Profil yaratilmadi.', true);
    } finally { $('createProfileBtn').disabled = false; }
}
async function startQuiz(count) {
    if (!quizState.profile) return notify('Avval Telegram profilingizni yarating.');
    setQuizMessage('Savollar tayyorlanmoqda…');
    document.querySelectorAll('.test-lengths button').forEach(b => b.disabled = true);
    try {
        const data = await workerApi('/api/quiz/start', { count });
        const rows = data.questions || [];
        if (rows.length !== count || !data.attempt_id) throw new Error(`${count} ta savolni yuklab bo‘lmadi.`);
        quizState.attemptId = data.attempt_id;
        quizState.questions = rows.map(q => ({ id: Number(q.id), question: q.question, options: Array.isArray(q.options) ? q.options : [] }));
        quizState.answers = {}; quizState.feedback = {}; quizState.checking = {}; quizState.index = 0;
        quizState.startedAt = Date.now();
        $('quizProfile').hidden = true; $('quizPlay').hidden = false; $('quizResult').hidden = true;
        renderQuizQuestion();
        if (quizState.timerHandle) clearInterval(quizState.timerHandle);
        quizState.timerHandle = setInterval(updateQuizTimer, 1000);
    } catch (e) { console.error(e); setQuizMessage(e.message || 'Savollarni yuklashda xatolik.', true); }
    finally { document.querySelectorAll('.test-lengths button').forEach(b => b.disabled = state.quizTotal < Number(b.dataset.count)); }
}
function updateQuizTimer() {
    if (!quizState.startedAt) return;
    const seconds = Math.floor((Date.now() - quizState.startedAt) / 1000);
    $('quizTimer').textContent = `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}
function renderQuizQuestion() {
    const q = quizState.questions[quizState.index]; if (!q) return;
    const selectedAnswer = quizState.answers[q.id];
    const feedback = quizState.feedback[q.id];
    const isChecking = Boolean(quizState.checking[q.id]);
    $('quizProgressText').textContent = `${quizState.index + 1} / ${quizState.questions.length}`;
    $('quizProgressBar').style.width = `${((quizState.index + 1) / quizState.questions.length) * 100}%`;
    $('questionText').textContent = q.question;
    $('answerOptions').innerHTML = q.options.map((option, i) => {
        let cls = '';
        if (feedback) { if (option === feedback.correctAnswer) cls = ' answer-correct'; else if (option === selectedAnswer && !feedback.isCorrect) cls = ' answer-wrong'; }
        else if (option === selectedAnswer) cls = ' selected';
        return `<button class="answer-option${cls}" data-option-index="${i}" ${selectedAnswer !== undefined || isChecking ? 'disabled' : ''}><span class="option-letter">${String.fromCharCode(65+i)}.</span><span>${escapeHtml(option)}</span></button>`;
    }).join('');
    const box = $('answerFeedback');
    if (isChecking) { box.textContent = 'Javob tekshirilmoqda…'; box.className = 'answer-feedback checking'; }
    else if (feedback) { box.textContent = feedback.isCorrect ? '✓ To‘g‘ri javob!' : `✕ Noto‘g‘ri. To‘g‘ri javob: ${feedback.correctAnswer}`; box.className = `answer-feedback ${feedback.isCorrect ? 'success' : 'error'}`; }
    else { box.textContent = 'Javob variantini tanlang.'; box.className = 'answer-feedback'; }
    $('answerOptions').querySelectorAll('.answer-option').forEach(btn => btn.addEventListener('click', () => checkQuizAnswer(q, q.options[Number(btn.dataset.optionIndex)])));
    $('questionPrev').disabled = quizState.index === 0 || isChecking;
    $('questionNext').disabled = isChecking;
    $('questionNext').textContent = quizState.index === quizState.questions.length - 1 ? 'Oxirgi savol' : 'Keyingi →';
    $('answeredCount').textContent = `Javob berilgan: ${Object.keys(quizState.answers).length} / ${quizState.questions.length}`;
}
async function checkQuizAnswer(question, selectedAnswer) {
    const id = question.id;
    if (quizState.answers[id] !== undefined || quizState.checking[id]) return;
    quizState.answers[id] = selectedAnswer; quizState.checking[id] = true; renderQuizQuestion();
    try {
        const row = await workerApi('/api/quiz/check', { attempt_id: quizState.attemptId, question_id: id, selected_answer: selectedAnswer });
        if (typeof row.is_correct !== 'boolean' || typeof row.correct_answer !== 'string') throw new Error('Server javobi noto‘g‘ri.');
        quizState.feedback[id] = { isCorrect: row.is_correct, correctAnswer: row.correct_answer };
    } catch (error) { console.error(error); delete quizState.answers[id]; notify(`Javobni tekshirib bo‘lmadi: ${error.message}`); }
    finally { delete quizState.checking[id]; renderQuizQuestion(); }
}
async function finishQuiz() {
    if (quizState.busy) return;
    const unanswered = quizState.questions.length - Object.keys(quizState.answers).length;
    if (!confirm(unanswered ? `${unanswered} ta savol javobsiz. Testni yakunlaysizmi?` : 'Testni yakunlashni tasdiqlaysizmi?')) return;
    quizState.busy = true; $('submitQuizBtn').disabled = true;
    try {
        if (quizState.timerHandle) clearInterval(quizState.timerHandle);
        const duration = Math.max(0, Math.floor((Date.now() - quizState.startedAt) / 1000));
        const answers = quizState.questions.filter(q => quizState.answers[q.id] !== undefined).map(q => ({ id: q.id, answer: quizState.answers[q.id] }));
        const data = await workerApi('/api/quiz/submit', { attempt_id: quizState.attemptId, answers, duration_seconds: duration });
        const row = data.result || {};
        const correct = Number(row.correct_count || 0), total = Number(row.question_count || quizState.questions.length), percent = Number(row.percent || 0);
        $('resultScore').textContent = `${correct} / ${total} (${percent}%)`;
        $('resultDetails').textContent = `Sarflangan vaqt: ${Math.floor(duration/60)} daqiqa ${duration%60} soniya. Natija saqlandi.`;
        $('quizPlay').hidden = true; $('quizResult').hidden = false;
        await loadParticipantHistory(); await loadLeaderboard();
    } catch (e) { console.error(e); notify(`Natijani saqlashda xatolik: ${e.message}`); $('submitQuizBtn').disabled = false; }
    finally { quizState.busy = false; }
}
async function loadParticipantHistory() {
    if (!quizState.profile) return;
    const box = $('historyList'); if (!box) return;
    box.innerHTML = '<div class="loading">Tarix yuklanmoqda…</div>';
    try {
        const data = await workerApi('/api/quiz/history'); const rows = data.results || [];
        const average = rows.length ? Math.round(rows.reduce((sum,r)=>sum+Number(r.percent||0),0)/rows.length) : null;
        const best = rows.length ? Math.max(...rows.map(r=>Number(r.percent||0))) : null;
        $('profileTestsDone').textContent = rows.length.toLocaleString('uz-UZ');
        $('profileAverage').textContent = average === null ? '—' : `${average}%`;
        $('profileBest').textContent = best === null ? '—' : `${best}%`;
        box.innerHTML = rows.length ? rows.map(r => `<div class="history-row"><div class="history-top"><span>${Number(r.question_count)} ta savol</span><strong>${Number(r.correct_count)}/${Number(r.question_count)} · ${Number(r.percent)}%</strong></div><div class="history-meta">${new Date(r.created_at).toLocaleString('uz-UZ')} · ${Math.floor(Number(r.duration_seconds||0)/60)} daqiqa</div></div>`).join('') : '<p class="muted-text">Hozircha test tarixi mavjud emas.</p>';
    } catch (e) { console.error(e); box.innerHTML = `<p class="muted-text">Tarixni yuklab bo‘lmadi: ${escapeHtml(e.message)}</p>`; }
}
async function loadLeaderboard() {
    const box = $('leaderboardList'); if (!box) return;
    box.innerHTML = '<div class="loading">Reyting yuklanmoqda…</div>';
    try {
        const data = await workerApi('/api/quiz/leaderboard'); const rows = data.leaders || [];
        box.innerHTML = rows.length ? rows.map((r,i)=>`<div class="leader-row"><div class="leader-left"><span class="leader-rank">${i+1}.</span><div><div class="leader-name">${escapeHtml(r.participant_name)}</div><div class="leader-meta">${Number(r.tests_count)} ta test · ${Number(r.total_correct)}/${Number(r.total_questions)} to‘g‘ri</div></div></div><div class="leader-score">${Number(r.average_percent)}%</div></div>`).join('') : '<p class="muted-text">Hozircha reyting uchun natijalar yo‘q.</p>';
    } catch (e) { console.error(e); box.innerHTML = `<p class="muted-text">Reytingni ko‘rish uchun Telegram profilingiz kerak. ${escapeHtml(e.message)}</p>`; }
}
function bindQuizEvents() {
    $('createProfileBtn').addEventListener('click', createTelegramProfile);
    $('quizNickname').addEventListener('keydown', e => { if (e.key === 'Enter') createTelegramProfile(); });
    document.querySelectorAll('.test-lengths button').forEach(b => b.addEventListener('click', () => startQuiz(Number(b.dataset.count))));
    $('questionPrev').addEventListener('click', () => { if (quizState.index > 0) { quizState.index--; renderQuizQuestion(); } });
    $('questionNext').addEventListener('click', () => { if (quizState.index < quizState.questions.length - 1) { quizState.index++; renderQuizQuestion(); } });
    $('submitQuizBtn').addEventListener('click', finishQuiz);
    $('newQuizBtn').addEventListener('click', () => { $('quizResult').hidden = true; $('quizProfile').hidden = false; setQuizMessage('Yangi testni tanlang.'); $('submitQuizBtn').disabled = false; });
}


/* =========================
   TUGMALAR VA HODISALAR
========================= */

function bindEvents() {
    bindQuizEvents();

    /* Navigatsiya */

    document.querySelectorAll('[data-page]').forEach((button) => {
        button.addEventListener('click', () => {
            const page = button.dataset.page;

            if (
                page === 'encyclopedia' &&
                state.page !== 'encyclopedia'
            ) {
                state.search = '';
                state.category = '';
                state.letter = '';
                state.currentPage = 1;

                $('factSearchInput').value = '';
                $('categoryFilter').value = '';
            }

            showPage(page);
        });
    });

    $('profileBtn').addEventListener('click', () => {
        showPage('profile');
    });

    /* Bosh sahifadagi qidiruv */

    $('searchInput').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            runSearch($('searchInput').value, 'home');
        }
    });

    /* Ensiklopediyadagi qidiruv */

    $('factSearchInput').addEventListener('input', (event) => {
        runSearch(event.target.value, 'facts');
    });

    /* Qidiruvni tozalash */

    $('clearSearch').addEventListener('click', () => {
        $('searchInput').value = '';
        state.search = '';

        showPage('encyclopedia');
        loadFacts();
    });

    $('clearFactSearch').addEventListener('click', () => {
        $('factSearchInput').value = '';
        state.search = '';
        state.currentPage = 1;

        loadFacts();
    });

    /* Kategoriya filtri */

    $('categoryFilter').addEventListener('change', (event) => {
        state.category = event.target.value;
        state.currentPage = 1;

        loadFacts();
    });

    /* ALIFBO FILTRI */

    $('alphabetFilter')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-letter]');

        if (!button) return;

        state.letter = button.dataset.letter;
        state.currentPage = 1;

        renderAlphabet();
        loadFacts();
    });

    /* Sahifalar */

    $('prevPage').addEventListener('click', () => {
        if (state.currentPage > 1) {
            state.currentPage--;
            loadFacts();
        }
    });

    $('nextPage').addEventListener('click', () => {
        state.currentPage++;
        loadFacts();
    });

    /* Faktdan orqaga qaytish */

    $('backFromFact').addEventListener('click', () => {
        showPage(state.lastPage);
    });
}

/* =========================
   BOSHLANG‘ICH ISHGA TUSHIRISH
========================= */

async function init() {
    bindEvents();

    renderAlphabet();
    clearParticipant();

    if (!tg?.initData) {
        setAuthMessage('Mini App’ni Telegram bot ichidagi tugma orqali oching.', true);
    } else {
        try { await loadTelegramProfile(); }
        catch (profileError) { console.error('Telegram profil xatosi:', profileError); setAuthMessage(profileError.message || 'Telegram profilini aniqlab bo‘lmadi.', true); }
    }

    if (!db) {
        setStatus(
            'Supabase kutubxonasi yuklanmadi. Internetni tekshiring.',
            'error'
        );
        return;
    }

    try {
        const total = await loadSummary();

        await loadQuizCount();
        if (state.quizCountTimer) clearInterval(state.quizCountTimer);
        state.quizCountTimer = setInterval(() => { if (!document.hidden) loadQuizCount(); }, 30000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) loadQuizCount(); });

        await loadDailyFact();
        await loadLeaderboard();

        setStatus(
            `Supabase bilan aloqa muvaffaqiyatli · ${total.toLocaleString('uz-UZ')} ta fakt`,
            'success'
        );

    } catch (error) {
        console.error('Supabase ulanish xatosi:', error);

        setStatus(
            `Bazaga ulanishda xatolik: ${error.message}`,
            'error'
        );
    }
}

init();
