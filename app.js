/* ZAKOPEDIYA MINI APP — Supabase + Alifbo filtri */

const SUPABASE_URL = 'https://yckayzhiutrvkmecjpbh.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_DiMeLr_LlNPJ3x9eaYcjtQ_s0Fdx-RS';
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

const FEATURE_API = 'https://zakopediya-bot.zmurod814.workers.dev';
const featureState = { profile: null, dashboard: null, liveCode: '', liveTimer: null, quizAttemptId: null, favorites: [] };

const $ = (id) => document.getElementById(id);

const pageElements = {
    home: $('homePage'),
    encyclopedia: $('encyclopediaPage'),
    categories: $('categoriesPage'),
    quiz: $('quizPage'),
    rating: $('ratingPage'),
    profile: $('profilePage'),
    factDetail: $('factDetailPage'),
    daily: $('dailyPage'),
    achievements: $('achievementsPage'),
    live: $('livePage'),
    favorites: $('favoritesPage'),
    stats: $('statsPage'),
    shop: $('shopPage')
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
    if (name === 'profile' && featureState.profile) loadFeatureDashboard();
    if (name === 'profile' && quizState.participantId && !featureState.profile) loadParticipantHistory();
    if (['daily','achievements','stats'].includes(name)) loadFeatureDashboard();
    if (name === 'favorites') loadFavorites();
    if (name === 'shop') loadShop();
    if (name === 'live' && featureState.liveCode) startLivePolling();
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
        <button class="secondary-button favorite-toggle" id="factFavoriteToggle" type="button">☆ Sevimlilarga qo‘shish</button>

        <div class="fact-content">
            ${escapeHtml(fact.content || '').replace(/\n/g, '<br>')}
        </div>
    `;

    showPage('factDetail');
    if (featureState.profile) {
        apiFeatures('mark_fact_read', { article_id: Number(fact.id) }).then(() => loadFeatureDashboard()).catch(err => console.warn('Fakt o‘qilganini belgilash:', err));
        apiFeatures('favorites_list').then(({ data }) => {
            const list = Array.isArray(data) ? data : [];
            const saved = list.some(item => Number(item.id) === Number(fact.id));
            const btn = $('factFavoriteToggle');
            if (btn) btn.textContent = saved ? '★ Sevimlilardan olib tashlash' : '☆ Sevimlilarga qo‘shish';
        }).catch(() => {});
    } else {
        const btn = $('factFavoriteToggle');
        if (btn) btn.textContent = '☆ Sevimlilar uchun Telegramda oching';
    }
    $('factFavoriteToggle')?.addEventListener('click', async () => {
        if (!featureState.profile) return notify('Sevimli faktlarni saqlash uchun Mini App’ni Telegram orqali oching.');
        try {
            const result = await apiFeatures('favorite_toggle', { article_id: Number(fact.id) });
            $('factFavoriteToggle').textContent = result.data?.favorite ? '★ Sevimlilardan olib tashlash' : '☆ Sevimlilarga qo‘shish';
            notify(result.data?.favorite ? 'Fakt sevimlilarga qo‘shildi.' : 'Fakt sevimlilardan olib tashlandi.');
            loadFeatureDashboard();
        } catch (e) { notify(e.message); }
    });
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
   TELEGRAM PROFIL + YANGI MODULLAR
========================= */
async function apiFeatures(action, extra = {}) {
    if (!tg?.initData) throw new Error('Bu funksiya Telegram Mini App ichida ishlaydi.');
    const response = await fetch(`${FEATURE_API}/api/features`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: tg.initData, action, ...extra })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || `Server xatosi (${response.status})`);
    return result;
}

async function initializeTelegramProfile() {
    if (!tg?.initData) return;
    try {
        const response = await fetch(`${FEATURE_API}/api/profile`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData: tg.initData, auto_nickname: true })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok || result.needs_nickname) throw new Error(result.error || 'Telegram profilini ochib bo‘lmadi.');
        const raw = result.profile || {};
        const profile = raw.profile || raw.user_profile || raw;
        if (!profile.id) throw new Error('Profil ma’lumotlari to‘liq qaytmadi.');
        featureState.profile = profile;
        $('profileName').textContent = profile.nickname || tg.initDataUnsafe?.user?.first_name || 'Zakopediya a’zosi';
        $('profileHint').textContent = 'Telegram profilingiz avtomatik ulandi.';
        $('profileCoins').textContent = Number(profile.coins || 0).toLocaleString('uz-UZ');
        $('quizAuth').hidden = true;
        $('quizProfile').hidden = false;
        $('quizPlay').hidden = true;
        $('quizResult').hidden = true;
        $('quizParticipantName').textContent = profile.nickname || 'Ishtirokchi';
        $('logoutBtn').hidden = true;
        $('profileLogoutBtn').hidden = true;
        setQuizMessage('Telegram profilingiz ulandi. Test turini tanlang.');
        await loadFeatureDashboard();
    } catch (e) {
        console.warn('Telegram profil ulanishi:', e);
        $('profileHint').textContent = 'Telegram profilini ulashda xatolik. Ilovani qayta ochib ko‘ring.';
    }
}

async function loadFeatureDashboard() {
    if (!featureState.profile) return null;
    try {
        const { data } = await apiFeatures('dashboard');
        featureState.dashboard = data || {};
        const profile = data.profile || featureState.profile;
        const stats = data.stats || {};
        const coins = Number(profile.coins ?? featureState.profile.coins ?? 0);
        $('profileName').textContent = profile.nickname || featureState.profile.nickname || 'Zakopediya a’zosi';
        $('profileCoins').textContent = coins.toLocaleString('uz-UZ');
        if ($('profileRatingPoints')) $('profileRatingPoints').textContent = Number(profile.rating_points ?? featureState.profile.rating_points ?? 0).toLocaleString('uz-UZ');
        if ($('dailyCoins')) $('dailyCoins').textContent = coins.toLocaleString('uz-UZ');
        if ($('shopCoins')) $('shopCoins').textContent = coins.toLocaleString('uz-UZ');
        if ($('profileTestsDone')) $('profileTestsDone').textContent = Number(stats.tests || 0).toLocaleString('uz-UZ');
        if ($('profileAverage')) $('profileAverage').textContent = stats.tests ? `${Number(stats.average || 0)}%` : '—';
        if ($('profileBest')) $('profileBest').textContent = stats.tests ? `${Number(stats.best || 0)}%` : '—';
        if ($('dailyTasksList')) renderDailyTasks(data.tasks || []);
        if ($('achievementsList')) renderAchievements(data.achievements || []);
        if ($('personalStats')) renderPersonalStats(stats, data.history || []);
        if ($('activityChart')) renderActivityChart(data.activity || []);
        applyProfileItems(data.equipped || []);
        if ($('statsHistory')) renderStatsHistory(data.history || []);
        if ($('historyList')) renderStatsHistory(data.history || [], 'historyList');
        featureState.profile = { ...featureState.profile, ...profile };
        return data;
    } catch (e) {
        console.error('Statistika yuklanmadi:', e);
        ['dailyTasksList','achievementsList','personalStats'].forEach(id => { if ($(id)) $(id).innerHTML = `<p class="muted-text">${escapeHtml(e.message)}</p>`; });
        return null;
    }
}

function renderDailyTasks(tasks) {
    const box = $('dailyTasksList'); if (!box) return;
    box.innerHTML = tasks.map(task => `
      <article class="task-card ${task.claimed ? 'task-claimed' : task.done ? 'task-done' : ''}">
        <div><strong>${escapeHtml(task.title)}</strong><p>${escapeHtml(task.description)}</p><small>🪙 ${Number(task.reward)} coin</small></div>
        <button class="primary-button" data-claim-task="${escapeHtml(task.code)}" ${task.claimed || !task.done ? 'disabled' : ''}>${task.claimed ? 'Olingan ✓' : task.done ? 'Mukofotni olish' : 'Bajarilmagan'}</button>
      </article>`).join('') || '<p class="muted-text">Bugungi vazifalar topilmadi.</p>';
}

const ACHIEVEMENT_CATALOG = [
 ['first_quiz','Birinchi qadam','Birinchi testni yakunlang.','🎯'],['quiz_10','Izlanuvchi','10 ta testni yakunlang.','📘'],
 ['quiz_50','Bilimdon','50 ta testni yakunlang.','🧠'],['accuracy_80','Aniq nishon','5 ta testdan keyin o‘rtacha 80% oling.','🎖️'],
 ['read_10','Mutolaa ustasi','10 ta turli faktni o‘qing.','📚'],['favorites_10','To‘plovchi','10 ta faktni saqlang.','⭐'],['live_1','Jamoaviy ruh','Jonli Zakovatda qatnashing.','⚡'],['streak_7','Barqaror bilimdon','7 kun ketma-ket mukofot oling.','🔥']
];
function renderAchievements(unlocked) {
    const box = $('achievementsList'); if (!box) return;
    const map = new Map((unlocked || []).map(x => [x.code, x]));
    box.innerHTML = ACHIEVEMENT_CATALOG.map(([code,title,desc,icon]) => {
        const item = map.get(code); return `<article class="achievement-card ${item ? 'unlocked' : 'locked'}"><span>${icon}</span><strong>${title}</strong><small>${desc}</small><em>${item ? 'Ochilgan ✓' : 'Hali ochilmagan'}</em></article>`;
    }).join('');
}
function renderPersonalStats(stats, history) {
    const box = $('personalStats'); if (!box) return;
    const cells = [['Testlar',stats.tests || 0],['O‘rtacha natija',stats.tests ? `${stats.average}%` : '—'],['Eng yaxshi natija',stats.tests ? `${stats.best}%` : '—'],['O‘qilgan faktlar',stats.facts_read || 0],['Sevimli faktlar',stats.favorites || 0],['Jonli xonalar',stats.live_rooms || 0],['Ketma-ket kunlar',stats.current_streak || 0],['Eng yaxshi streak',stats.best_streak || 0]];
    box.innerHTML = cells.map(([label,value]) => `<div class="stat-tile"><strong>${escapeHtml(value)}</strong><span>${label}</span></div>`).join('');
}
function applyProfileItems(items) {
    const avatar = document.querySelector('#profilePage .avatar');
    const card = document.querySelector('#profilePage .profile-card');
    if (!avatar || !card) return;
    avatar.textContent = '👤';
    card.classList.remove('profile-frame-blue','profile-frame-gold','profile-theme-night','profile-theme-aurora');
    (items || []).forEach(item => {
        if (item.item_type === 'avatar') avatar.textContent = item.icon || '👤';
        if (item.code === 'frame_blue') card.classList.add('profile-frame-blue');
        if (item.code === 'frame_gold') card.classList.add('profile-frame-gold');
        if (item.code === 'theme_night') card.classList.add('profile-theme-night');
        if (item.code === 'theme_aurora') card.classList.add('profile-theme-aurora');
    });
}

function renderActivityChart(rows) {
    const box = $('activityChart'); if (!box) return;
    const max = Math.max(1, ...(rows || []).map(x => Number(x.tests || 0) + Number(x.reads || 0)));
    box.innerHTML = (rows || []).map(x => {
        const tests = Number(x.tests || 0), reads = Number(x.reads || 0);
        const testHeight = Math.max(3, tests / max * 100), readHeight = Math.max(3, reads / max * 100);
        return `<div class="activity-day"><div class="activity-bars"><span class="activity-bar tests-bar" style="height:${testHeight}%" title="${tests} ta test"></span><span class="activity-bar reads-bar" style="height:${readHeight}%" title="${reads} ta fakt"></span></div><small>${escapeHtml(x.day || '')}</small></div>`;
    }).join('') || '<p class="muted-text">Faollik ma’lumotlari yo‘q.</p>';
}

function renderStatsHistory(rows, targetId = 'statsHistory') {
    const box = $(targetId); if (!box) return;
    box.innerHTML = rows?.length ? rows.map(r => `<div class="history-row"><div class="history-top"><span>${Number(r.question_count)} ta savol</span><strong>${Number(r.correct_count)}/${Number(r.question_count)} · ${Number(r.percent)}%</strong></div><div class="history-meta">${new Date(r.created_at).toLocaleString('uz-UZ')}</div></div>`).join('') : '<p class="muted-text">Hozircha test tarixi yo‘q.</p>';
}

async function loadFavorites() {
    const box = $('favoritesList'); if (!box) return;
    if (!featureState.profile) { box.innerHTML = '<p class="muted-text">Sevimli faktlar uchun Telegram Mini App orqali kiring.</p>'; return; }
    box.innerHTML = '<div class="loading">Sevimli faktlar yuklanmoqda…</div>';
    try {
        const { data } = await apiFeatures('favorites_list');
        featureState.favorites = Array.isArray(data) ? data : [];
        renderFavorites(featureState.favorites);
    } catch (e) { box.innerHTML = `<p class="muted-text">${escapeHtml(e.message)}</p>`; }
}

function renderFavorites(rows) {
    const box = $('favoritesList'); if (!box) return;
    const term = ($('favoritesSearch')?.value || '').trim().toLocaleLowerCase('uz-UZ');
    const filtered = (rows || []).filter(f => !term || `${f.title || ''} ${f.content || ''} ${f.category || ''}`.toLocaleLowerCase('uz-UZ').includes(term));
    box.innerHTML = filtered.length ? filtered.map(f => `<article class="fact-card favorite-fact"><div class="fact-card-meta">${escapeHtml(f.category || 'Boshqa')} · № ${Number(f.id)}</div><h3>${escapeHtml(f.title)}</h3><p>${escapeHtml(String(f.content || '').slice(0,150))}${String(f.content || '').length>150?'…':''}</p><button class="link-button" data-open-favorite="${Number(f.id)}">Batafsil o‘qish ↗</button></article>`).join('') : (rows?.length ? '<p class="muted-text">Qidiruv bo‘yicha fakt topilmadi.</p>' : '<p class="muted-text">Hali sevimli fakt qo‘shilmagan. Fakt ichidagi ☆ tugmasini bosing.</p>');
    box.querySelectorAll('[data-open-favorite]').forEach(btn => btn.addEventListener('click', () => { const f=(rows || []).find(x=>Number(x.id)===Number(btn.dataset.openFavorite)); if(f) openFact(f,'favorites'); }));
}

async function loadShop() {
    if (!featureState.profile) { $('shopList').innerHTML = '<p class="muted-text">Do‘kon uchun Telegram profilingizni ulang.</p>'; return; }
    $('shopList').innerHTML = '<div class="loading">Do‘kon yuklanmoqda…</div>';
    try {
        const { data } = await apiFeatures('shop_list');
        const owned = new Map((data.inventory || []).map(x => [x.item_code,x]));
        $('shopCoins').textContent = Number(data.coins || 0).toLocaleString('uz-UZ');
        $('shopList').innerHTML = (data.items || []).map(item => {
            const have = owned.has(item.code);
            return `<article class="shop-item"><span class="shop-icon">${escapeHtml(item.icon)}</span><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.description)}</p><div class="shop-item-bottom"><b>🪙 ${Number(item.price)}</b><button class="primary-button" data-buy-item="${escapeHtml(item.code)}" ${have?'disabled':''}>${have?'Sotib olingan':'Sotib olish'}</button></div></article>`;
        }).join('');
        $('inventoryList').innerHTML = (data.inventory || []).length ? data.inventory.map(item => {
            const source=(data.items||[]).find(x=>x.code===item.item_code); return `<div class="inventory-row"><span>${escapeHtml(source?.icon || '🎁')} ${escapeHtml(source?.title || item.item_code)}</span><button class="secondary-button" data-equip-item="${escapeHtml(item.item_code)}">${item.equipped?'Faol ✓':'Jihozlash'}</button></div>`;
        }).join('') : '<p class="muted-text">Inventaringiz hozircha bo‘sh.</p>';
        $('coinHistory').innerHTML = (data.history || []).length ? data.history.map(x => `<div class="history-row"><div class="history-top"><span>${escapeHtml(x.description || x.transaction_type)}</span><strong>${Number(x.amount)>0?'+':''}${Number(x.amount)} coin</strong></div><div class="history-meta">${new Date(x.created_at).toLocaleString('uz-UZ')}</div></div>`).join('') : '<p class="muted-text">Coinlar harakati hozircha yo‘q.</p>';
    } catch (e) { $('shopList').innerHTML = `<p class="muted-text">${escapeHtml(e.message)}</p>`; }
}

async function claimDailyTask(code) {
    try { const { data } = await apiFeatures('daily_claim',{task_code:code}); notify(`Tabriklaymiz! ${Number(data.reward)} coin hisobingizga qo‘shildi.`); await loadFeatureDashboard(); }
    catch (e) { notify(e.message); }
}

function stopLivePolling() { if (featureState.liveTimer) clearInterval(featureState.liveTimer); featureState.liveTimer = null; }
function startLivePolling() { if (!featureState.liveCode || featureState.liveTimer) return; pollLiveState(); featureState.liveTimer=setInterval(pollLiveState,3500); }
async function pollLiveState() {
    if (!featureState.liveCode) return;
    try { const { data }=await apiFeatures('live_state',{room_code:featureState.liveCode}); renderLiveState(data); }
    catch(e) { if (!/yaroqsiz|eskirgan/.test(e.message)) console.warn('Jonli xona yangilanishi:',e.message); }
}
function renderLiveState(data) {
    $('liveLobby').hidden=true; $('liveRoomPanel').hidden=false;
    $('liveRoomCode').textContent=data.room_code; $('liveRoomStatus').textContent=data.status==='waiting'?'Ishtirokchilar kutilmoqda…':data.status==='active'?`Savol ${data.question_number} / ${data.question_total}`:'O‘yin yakunlandi';
    $('livePlayers').innerHTML=(data.players||[]).map((p,i)=>`<div class="live-player"><span>${i+1}. ${escapeHtml(p.nickname)} ${p.is_me?'(siz)':''}</span><strong>${Number(p.score)} ball</strong></div>`).join('');
    $('startLiveRoom').hidden=!(data.is_host && data.status==='waiting');
    $('nextLiveQuestion').hidden=!(data.is_host && data.status==='active');
    const area=$('liveQuestionArea');
    if(data.status==='waiting') area.innerHTML='<p class="muted-text">Xona kodi do‘stlaringizga yuborildi. Hamma qo‘shilgach, boshlang.</p>';
    else if(data.status==='finished') {
      stopLivePolling();
      const players=data.players||[]; const top=players.length?Math.max(...players.map(p=>Number(p.score||0))):0;
      const winners=players.filter(p=>Number(p.score||0)===top).map(p=>escapeHtml(p.nickname)).join(', ');
      area.innerHTML=`<h3>🏆 O‘yin yakunlandi!</h3><p class="muted-text">G‘olib: <strong>${winners || 'Aniqlanmadi'}</strong> · ${top} ball. ${winners?'G‘olib(lar)ga 20 coin va 10 reyting balli berildi.':''}</p>`;
      loadFeatureDashboard();
    }
    else if(data.question) {
      const answered=Boolean(data.my_answer);
      area.innerHTML=`<h3 class="live-question">${escapeHtml(data.question.text)}</h3><div class="live-options">${(data.question.options||[]).map((op,i)=>`<button class="answer-option" data-live-answer="${escapeHtml(op)}" ${answered?'disabled':''}>${String.fromCharCode(65+i)}. ${escapeHtml(op)}</button>`).join('')}</div>${answered?`<p class="answer-feedback ${data.my_answer.is_correct?'success':'error'}">${data.my_answer.is_correct?'To‘g‘ri javob!':'Javob qabul qilindi.'} Keyingi savolni kuting.</p>`:''}`;
      area.querySelectorAll('[data-live-answer]').forEach(btn=>btn.addEventListener('click',async()=>{ btn.disabled=true; try { await apiFeatures('live_answer',{room_code:featureState.liveCode,answer:btn.dataset.liveAnswer}); await pollLiveState(); } catch(e){notify(e.message);btn.disabled=false;} }));
    }
}
async function createLiveRoom() {
    try { const {data}=await apiFeatures('live_create',{question_count:Number($('liveQuestionCount').value)}); featureState.liveCode=data.room_code; $('liveMessage').textContent=`Xona yaratildi: ${data.room_code}`; $('liveRoomCodeInput').value=data.room_code; startLivePolling(); }
    catch(e){$('liveMessage').textContent=e.message;}
}
async function joinLiveRoom() {
    const code=$('liveRoomCodeInput').value.trim().toUpperCase(); if(!/^[A-Z0-9]{6}$/.test(code)) return $('liveMessage').textContent='6 belgili xona kodini kiriting.';
    try { await apiFeatures('live_join',{room_code:code}); featureState.liveCode=code; $('liveMessage').textContent='Xonaga qo‘shildingiz.'; startLivePolling(); }
    catch(e){$('liveMessage').textContent=e.message;}
}

function bindFeatureEvents() {
    $('favoritesSearch')?.addEventListener('input',()=>renderFavorites(featureState.favorites));
    $('dailyTasksList')?.addEventListener('click',e=>{const b=e.target.closest('[data-claim-task]');if(b)claimDailyTask(b.dataset.claimTask);});
    $('createLiveRoom')?.addEventListener('click',createLiveRoom);
    $('joinLiveRoom')?.addEventListener('click',joinLiveRoom);
    $('startLiveRoom')?.addEventListener('click',async()=>{try{await apiFeatures('live_start',{room_code:featureState.liveCode});await pollLiveState();}catch(e){notify(e.message);}});
    $('nextLiveQuestion')?.addEventListener('click',async()=>{try{await apiFeatures('live_next',{room_code:featureState.liveCode});await pollLiveState();}catch(e){notify(e.message);}});
    $('leaveLiveRoom')?.addEventListener('click',async()=>{try{if(featureState.liveCode)await apiFeatures('live_leave',{room_code:featureState.liveCode});}catch(e){console.warn(e.message);}stopLivePolling();featureState.liveCode='';$('liveRoomPanel').hidden=true;$('liveLobby').hidden=false;});
    $('copyLiveCode')?.addEventListener('click',()=>{if(featureState.liveCode)navigator.clipboard?.writeText(featureState.liveCode).then(()=>notify('Xona kodi nusxalandi.')).catch(()=>notify(`Xona kodi: ${featureState.liveCode}`));});
    $('liveRoomCodeInput')?.addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);});
    $('shopList')?.addEventListener('click',async e=>{const b=e.target.closest('[data-buy-item]');if(!b)return;try{await apiFeatures('shop_buy',{item_code:b.dataset.buyItem});notify('Mahsulot xarid qilindi!');await loadShop();await loadFeatureDashboard();}catch(err){notify(err.message);}});
    $('inventoryList')?.addEventListener('click',async e=>{const b=e.target.closest('[data-equip-item]');if(!b)return;try{await apiFeatures('shop_equip',{item_code:b.dataset.equipItem});await loadShop();await loadFeatureDashboard();notify('Mahsulot profilingizga jihozlandi.');}catch(err){notify(err.message);}});
}

/* =========================
   TESTLAR SONI — SUPABASE'DAN
========================= */
async function loadQuizCount() {
    if (!db) return;

    const countEl = $('quizBankCount');
    const homeEl = $('homeQuizCount');

    try {
        let data;
        if (featureState.profile) { const response = await apiFeatures('quiz_count'); data = response.data; }
        else { const response = await db.rpc('get_quiz_question_count'); if (response.error) throw response.error; data = response.data; }

        state.quizTotal = Number(data ?? 0);

        const formatted =
            `${state.quizTotal.toLocaleString('uz-UZ')} ta`;

        if (countEl) countEl.textContent = formatted;

        if (homeEl) {
            homeEl.textContent =
                state.quizTotal.toLocaleString('uz-UZ');
        }

        const updated = $('quizBankUpdated');

        if (updated) {
            updated.textContent =
                `Oxirgi tekshiruv: ${new Date().toLocaleTimeString('uz-UZ', {
                    hour: '2-digit',
                    minute: '2-digit'
                })}`;
        }

        document.querySelectorAll('.test-lengths button')
            .forEach(button => {
                const amount = Number(button.dataset.count);
                button.disabled = state.quizTotal < amount;
            });

    } catch (error) {
        console.error('Testlar sonini olish xatosi:', error);

        if (countEl) countEl.textContent = 'Aniqlanmadi';
        if (homeEl) homeEl.textContent = '—';

        const updated = $('quizBankUpdated');

        if (updated) {
            updated.textContent = 'Testlar sonini yuklashda xatolik';
        }
    }
}

/* =========================
   TEST TIZIMI
========================= */
const quizState = {
    participantId: null,
    participantName: '',
    pin: '',
    questions: [],
    answers: {},
    feedback: {},
    checking: {},
    index: 0,
    startedAt: 0,
    timerHandle: null,
    busy: false,
    telegramMode: false,
    attemptId: null
};

function rpcRows(data) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') return [data];
    return [];
}
function rpcField(row, keys) {
    for (const key of keys) if (row?.[key] !== undefined && row[key] !== null) return row[key];
    return null;
}
function setAuthMessage(message, error = false) {
    const el = $('authMessage');
    if (el) { el.textContent = message; el.style.color = error ? 'var(--danger)' : 'var(--gold-light)'; }
}
function setQuizMessage(message, error = false) {
    const el = $('quizMessage');
    if (el) { el.textContent = message; el.style.color = error ? 'var(--danger)' : 'var(--gold-light)'; }
}
function setParticipant(id, name, pin) {
    quizState.participantId = id;
    quizState.participantName = name;
    quizState.pin = pin || '';
    $('quizAuth').hidden = true;
    $('quizProfile').hidden = false;
    $('quizPlay').hidden = true;
    $('quizResult').hidden = true;
    $('quizParticipantName').textContent = name;
    $('profileName').textContent = name;
    $('profileHint').textContent = 'Zakopediya test ishtirokchisi.';
    setQuizMessage('');
    loadParticipantHistory();
}
function clearParticipant() {
    if (featureState.profile) { notify('Telegram profilingiz avtomatik ulangan.'); return; }
    quizState.participantId = null;
    quizState.participantName = '';
    quizState.pin = '';
    $('quizAuth').hidden = false;
    $('quizProfile').hidden = true;
    $('quizPlay').hidden = true;
    $('quizResult').hidden = true;
    $('quizPin').value = '';
    $('quizName').value = '';
    $('profileName').textContent = tg?.initDataUnsafe?.user?.first_name || 'Mehmon';
    $('profileHint').textContent = 'Test topshirish uchun ism va PIN bilan kiring.';
}
async function registerParticipant() {
    const name = $('quizName').value.trim();
    if (name.length < 1 || name.length > 40) return setAuthMessage('Ism 1–40 ta belgidan iborat bo‘lishi kerak.', true);
    $('registerBtn').disabled = $('loginBtn').disabled = true;
    setAuthMessage('Profil yaratilmoqda…');
    try {
        const { data, error } = await db.rpc('register_participant', { p_name: name });
        if (error) throw error;
        const row = rpcRows(data)[0] || {};
        const id = rpcField(row, ['participant_id','id','register_participant']);
        const pin = rpcField(row, ['pin','participant_pin','generated_pin']);
        const savedName = rpcField(row, ['participant_name','name']) || name;
        if (!id || !pin) throw new Error('Server javobida profil ID yoki PIN topilmadi. SQL funksiyasi javobini tekshirish kerak.');
        setParticipant(id, savedName, String(pin));
        notify(`Profil yaratildi!\n\nSizning PIN-kodingiz: ${pin}\n\nUni xavfsiz joyga yozib oling. PIN qayta ko‘rsatilmaydi.`);
    } catch (e) {
        console.error(e); setAuthMessage(e.message || 'Profil yaratishda xatolik.', true);
    } finally { $('registerBtn').disabled = $('loginBtn').disabled = false; }
}
async function loginParticipant() {
    const name = $('quizName').value.trim();
    const pin = $('quizPin').value.trim();
    if (!name || !/^\d{8}$/.test(pin)) return setAuthMessage('Ism va 8 xonali PIN-kodni kiriting.', true);
    $('registerBtn').disabled = $('loginBtn').disabled = true;
    setAuthMessage('Tekshirilmoqda…');
    try {
        const { data, error } = await db.rpc('login_participant', { p_name: name, p_pin: pin });
        if (error) throw error;
        const row = rpcRows(data)[0] || {};
        const id = rpcField(row, ['participant_id','id','login_participant']);
        const savedName = rpcField(row, ['participant_name','name']) || name;
        if (!id) throw new Error('Ism yoki PIN noto‘g‘ri, yoxud server javobi kutilgan formatda emas.');
        setParticipant(id, savedName, pin);
    } catch (e) { console.error(e); setAuthMessage(e.message || 'Kirish amalga oshmadi.', true); }
    finally { $('registerBtn').disabled = $('loginBtn').disabled = false; }
}
async function startQuiz(count) {
    if (!featureState.profile && (!quizState.participantId || !quizState.pin)) return notify('Avval profilga kiring.');
    setQuizMessage('Savollar yuklanmoqda…');
    document.querySelectorAll('.test-lengths button').forEach(b => b.disabled = true);
    try {
        let rows;
        if (featureState.profile) {
            const response = await apiFeatures('quiz_start', { count });
            const payload = response.data || {};
            const resultRow = Array.isArray(payload) ? payload[0] : payload;
            quizState.attemptId = resultRow.attempt_id || resultRow.id || null;
            rows = resultRow.questions || payload.questions || [];
            if (!quizState.attemptId) throw new Error('Test sessiyasi ID qaytmadi.');
            quizState.telegramMode = true;
        } else {
            const { data, error } = await db.rpc('get_random_quiz_questions', { p_count: count });
            if (error) throw error;
            rows = rpcRows(data);
            quizState.telegramMode = false;
        }
        if (rows.length !== count) throw new Error(`Bazadan ${count} ta o‘rniga ${rows.length} ta savol qaytdi. Savollar jadvalini tekshiring.`);
        quizState.questions = rows.map(q => ({
            id: Number(q.id),
            question: q.question,
            options: Array.isArray(q.options) ? q.options : JSON.parse(q.options || '[]')
        }));
        quizState.answers = {};
        quizState.feedback = {};
        quizState.checking = {};
        quizState.index = 0;
        quizState.startedAt = Date.now();
        $('quizProfile').hidden = true;
        $('quizPlay').hidden = false;
        $('quizResult').hidden = true;
        renderQuizQuestion();
        if (quizState.timerHandle) clearInterval(quizState.timerHandle);
        quizState.timerHandle = setInterval(updateQuizTimer, 1000);
    } catch (e) { console.error(e); setQuizMessage(e.message || 'Savollarni yuklashda xatolik.', true); }
    finally { document.querySelectorAll('.test-lengths button').forEach(b => b.disabled = false); }
}
function updateQuizTimer() {
    if (!quizState.startedAt) return;
    const seconds = Math.floor((Date.now() - quizState.startedAt) / 1000);
    $('quizTimer').textContent = `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}
function renderQuizQuestion() {
    const q = quizState.questions[quizState.index];
    if (!q) return;

    const selectedAnswer = quizState.answers[q.id];
    const feedback = quizState.feedback[q.id];
    const isChecking = Boolean(quizState.checking[q.id]);

    $('quizProgressText').textContent = `${quizState.index + 1} / ${quizState.questions.length}`;
    $('quizProgressBar').style.width = `${((quizState.index + 1) / quizState.questions.length) * 100}%`;
    $('questionText').textContent = q.question;

    $('answerOptions').innerHTML = (q.options || []).map((option, i) => {
        let statusClass = '';
        if (feedback) {
            if (option === feedback.correctAnswer) statusClass = ' answer-correct';
            else if (option === selectedAnswer && !feedback.isCorrect) statusClass = ' answer-wrong';
        } else if (option === selectedAnswer) {
            statusClass = ' selected';
        }

        return `
            <button class="answer-option${statusClass}" data-option-index="${i}"
                ${selectedAnswer !== undefined || isChecking ? 'disabled' : ''}>
                <span class="option-letter">${String.fromCharCode(65+i)}.</span>
                <span>${escapeHtml(option)}</span>
            </button>`;
    }).join('');

    const feedbackBox = $('answerFeedback');
    if (feedbackBox) {
        if (isChecking) {
            feedbackBox.textContent = 'Javob tekshirilmoqda…';
            feedbackBox.className = 'answer-feedback checking';
        } else if (feedback) {
            feedbackBox.textContent = feedback.isCorrect
                ? '✓ To‘g‘ri javob!'
                : `✕ Noto‘g‘ri. To‘g‘ri javob: ${feedback.correctAnswer}`;
            feedbackBox.className = `answer-feedback ${feedback.isCorrect ? 'success' : 'error'}`;
        } else {
            feedbackBox.textContent = 'Javob variantini tanlang.';
            feedbackBox.className = 'answer-feedback';
        }
    }

    $('answerOptions').querySelectorAll('.answer-option').forEach(btn => {
        btn.addEventListener('click', () => {
            const option = q.options[Number(btn.dataset.optionIndex)];
            checkQuizAnswer(q, option);
        });
    });

    $('questionPrev').disabled = quizState.index === 0 || isChecking;
    $('questionNext').disabled = isChecking;
    $('questionNext').textContent = quizState.index === quizState.questions.length - 1 ? 'Oxirgi savol' : 'Keyingi →';
    $('answeredCount').textContent = `Javob berilgan: ${Object.keys(quizState.answers).length} / ${quizState.questions.length}`;
}

async function checkQuizAnswer(question, selectedAnswer) {
    const questionId = question.id;
    if (quizState.answers[questionId] !== undefined || quizState.checking[questionId]) return;

    quizState.answers[questionId] = selectedAnswer;
    quizState.checking[questionId] = true;
    renderQuizQuestion();

    try {
        let data;
        if (quizState.telegramMode) {
            const response = await apiFeatures('quiz_answer', { attempt_id: quizState.attemptId, question_id: questionId, answer: selectedAnswer });
            data = response.data;
        } else {
            const response = await db.rpc('check_quiz_answer', { p_question_id: questionId, p_selected_answer: selectedAnswer });
            if (response.error) throw response.error;
            data = response.data;
        }
        const row = (Array.isArray(data) ? data[0] : data) || {};
        if (typeof row.is_correct !== 'boolean' || typeof row.correct_answer !== 'string') {
            throw new Error('Serverdan javob tekshiruvi uchun noto‘g‘ri ma’lumot qaytdi.');
        }

        quizState.feedback[questionId] = {
            isCorrect: row.is_correct,
            correctAnswer: row.correct_answer
        };
    } catch (error) {
        console.error('Javobni tekshirish xatosi:', error);
        delete quizState.answers[questionId];
        notify(`Javobni tekshirib bo‘lmadi: ${error.message}`);
    } finally {
        delete quizState.checking[questionId];
        renderQuizQuestion();
    }
}
async function finishQuiz() {
    if (quizState.busy) return;
    const unanswered = quizState.questions.length - Object.keys(quizState.answers).length;
    const confirmed = unanswered ? confirm(`${unanswered} ta savol javobsiz. Testni yakunlaysizmi?`) : confirm('Testni yakunlashni tasdiqlaysizmi?');
    if (!confirmed) return;
    quizState.busy = true;
    $('submitQuizBtn').disabled = true;
    try {
        if (quizState.timerHandle) clearInterval(quizState.timerHandle);
        const duration = Math.max(0, Math.floor((Date.now() - quizState.startedAt) / 1000));
        const answers = quizState.questions.map(q => ({ id: q.id, answer: quizState.answers[q.id] ?? '' }));
        let data;
        if (quizState.telegramMode) {
            const response = await apiFeatures('quiz_submit', { attempt_id: quizState.attemptId, answers, duration_seconds: duration });
            data = response.data;
        } else {
            const response = await db.rpc('submit_quiz', { p_participant_id: quizState.participantId, p_pin: quizState.pin, p_answers: answers, p_duration_seconds: duration });
            if (response.error) throw response.error;
            data = response.data;
        }
        const row = (Array.isArray(data) ? data[0] : data) || {};
        const correct = Number(rpcField(row, ['correct_count','correct','score']) ?? 0);
        const total = Number(rpcField(row, ['question_count','total']) ?? quizState.questions.length);
        const percent = Number(rpcField(row, ['percent']) ?? Math.round(correct / total * 100));
        $('resultScore').textContent = `${correct} / ${total} (${percent}%)`;
        $('resultDetails').textContent = `Sarflangan vaqt: ${Math.floor(duration/60)} daqiqa ${duration%60} soniya. Natija saqlandi.`;
        $('quizPlay').hidden = true;
        $('quizResult').hidden = false;
        if (quizState.telegramMode) await loadFeatureDashboard(); else await loadParticipantHistory();
        await loadLeaderboard();
    } catch (e) {
        console.error(e);
        notify(`Natijani saqlashda xatolik: ${e.message}`);
        $('submitQuizBtn').disabled = false;
    } finally { quizState.busy = false; }
}
async function loadParticipantHistory() {
    if (featureState.profile) { await loadFeatureDashboard(); return; }
    if (!quizState.participantId || !quizState.pin) return;
    const box = $('historyList');
    if (!box) return;
    box.innerHTML = '<div class="loading">Tarix yuklanmoqda…</div>';
    try {
        const { data, error } = await db.rpc('get_participant_history', {
            p_participant_id: quizState.participantId,
            p_pin: quizState.pin
        });
        if (error) throw error;
        const rows = rpcRows(data);
        const totalTests = rows.length;
        const average = totalTests ? Math.round(rows.reduce((sum, r) => sum + Number(r.percent || 0), 0) / totalTests) : null;
        const best = totalTests ? Math.max(...rows.map(r => Number(r.percent || 0))) : null;
        if ($('profileTestsDone')) $('profileTestsDone').textContent = totalTests.toLocaleString('uz-UZ');
        if ($('profileAverage')) $('profileAverage').textContent = average === null ? '—' : `${average}%`;
        if ($('profileBest')) $('profileBest').textContent = best === null ? '—' : `${best}%`;
        box.innerHTML = rows.length ? rows.map(r => `
            <div class="history-row">
                <div class="history-top"><span>${Number(r.question_count)} ta savol</span><strong>${Number(r.correct_count)}/${Number(r.question_count)} · ${Number(r.percent)}%</strong></div>
                <div class="history-meta">${new Date(r.created_at).toLocaleString('uz-UZ')} · ${Math.floor(Number(r.duration_seconds||0)/60)} daqiqa</div>
            </div>`).join('') : '<p class="muted-text">Hozircha test tarixi mavjud emas.</p>';
    } catch (e) {
        console.error(e); box.innerHTML = `<p class="muted-text">Tarixni yuklab bo‘lmadi: ${escapeHtml(e.message)}</p>`;
    }
}
async function loadLeaderboard() {
    const box = $('leaderboardList');
    if (!box || !db) return;
    box.innerHTML = '<div class="loading">Reyting yuklanmoqda…</div>';
    try {
        let rows;
        if (featureState.profile) { const response = await apiFeatures('quiz_leaderboard'); rows = response.data?.leaders || []; }
        else { const response = await db.rpc('get_leaderboard'); if (response.error) throw response.error; rows = rpcRows(response.data); }
        box.innerHTML = rows.length ? rows.map((r,i) => `
            <div class="leader-row"><div class="leader-left"><span class="leader-rank">${i+1}.</span><div><div class="leader-name">${escapeHtml(r.participant_name)}</div><div class="leader-meta">${Number(r.tests_count)} ta test · ${Number(r.total_correct)}/${Number(r.total_questions)} to‘g‘ri</div></div></div><div class="leader-score">${Number(r.average_percent)}%</div></div>`).join('') : '<p class="muted-text">Hozircha reyting uchun natijalar yo‘q.</p>';
    } catch (e) {
        console.error(e); box.innerHTML = `<p class="muted-text">Reytingni yuklab bo‘lmadi. Qo‘shimcha SQL funksiyalarini ishga tushirish kerak bo‘lishi mumkin. (${escapeHtml(e.message)})</p>`;
    }
}
function bindQuizEvents() {
    $('registerBtn').addEventListener('click', registerParticipant);
    $('loginBtn').addEventListener('click', loginParticipant);
    $('quizPin').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g,'').slice(0,8); });
    document.querySelectorAll('.test-lengths button').forEach(b => b.addEventListener('click', () => startQuiz(Number(b.dataset.count))));
    $('logoutBtn').addEventListener('click', clearParticipant);
    $('profileLogoutBtn').addEventListener('click', clearParticipant);
    $('questionPrev').addEventListener('click', () => { if (quizState.index > 0) { quizState.index--; renderQuizQuestion(); } });
    $('questionNext').addEventListener('click', () => { if (quizState.index < quizState.questions.length - 1) { quizState.index++; renderQuizQuestion(); } });
    $('submitQuizBtn').addEventListener('click', finishQuiz);
    $('newQuizBtn').addEventListener('click', () => {
        $('quizResult').hidden = true; $('quizProfile').hidden = false; setQuizMessage('Yangi testni tanlang.');
    });
}


/* =========================
   TUGMALAR VA HODISALAR
========================= */

function bindEvents() {
    bindQuizEvents();
    bindFeatureEvents();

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

    const telegramUser = tg?.initDataUnsafe?.user;

    if (telegramUser) {
        const name = [
            telegramUser.first_name,
            telegramUser.last_name
        ].filter(Boolean).join(' ');

        $('profileName').textContent =
            name || 'Telegram foydalanuvchisi';

        $('profileHint').textContent =
            'Telegram profilingiz Mini App orqali aniqlandi.';
    }

    if (!db) {
        setStatus(
            'Supabase kutubxonasi yuklanmadi. Internetni tekshiring.',
            'error'
        );
        return;
    }

    try {
        await initializeTelegramProfile();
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
