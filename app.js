const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxb74I-MScvXxCqkm6X7T8GJQ0m8BaTtNLrHrjECM_BCUgbnDF5LYfhS8Pz8cqYttXu/exec'; // contoh: https://script.google.com/macros/s/XXXX/exec

var currentLang = 'en';
var orgRoleIndex = 0;
var internIndex = 0;
var isAdminLoggedIn = false;
var adminPinCache = '';
var copyrightClickCount = 0;
var copyrightClickTimer = null;

var projectLinks = {
    app: 'https://vercel.com',
    case: 'assets/karya-1.pdf'
};

// --- DARK / LIGHT THEME ---
function applyTheme(isDark) {
    var htmlEl = document.documentElement;
    if (isDark) {
        htmlEl.classList.add('dark');
        document.querySelectorAll('.icon-moon').forEach(function (el) { el.classList.add('hidden'); });
        document.querySelectorAll('.icon-sun').forEach(function (el) { el.classList.remove('hidden'); });
    } else {
        htmlEl.classList.remove('dark');
        document.querySelectorAll('.icon-moon').forEach(function (el) { el.classList.remove('hidden'); });
        document.querySelectorAll('.icon-sun').forEach(function (el) { el.classList.add('hidden'); });
    }
}

function toggleTheme() {
    var willBeDark = !document.documentElement.classList.contains('dark');
    applyTheme(willBeDark);
    try { localStorage.setItem('adelia_theme', willBeDark ? 'dark' : 'light'); } catch (e) {}
    showToast(
        willBeDark
            ? (currentLang === 'en' ? 'Dark Mode enabled' : 'Mode Gelap diaktifkan')
            : (currentLang === 'en' ? 'Light Mode enabled' : 'Mode Terang diaktifkan')
    );
}

(function initTheme() {
    try {
        if (localStorage.getItem('adelia_theme') === 'dark') applyTheme(true);
    } catch (e) {}
})();

// --- FETCH DATA DARI GOOGLE SHEETS ---
function loadPortfolioFromSheets() {
    if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.indexOf('ISI_URL_') === 0) return;

    fetch(APPS_SCRIPT_URL + '?t=' + Date.now())
        .then(function (res) { return res.json(); })
        .then(function (json) {
            if (!json || json.status !== 'success' || !json.data) return;
            var d = json.data;

            // Sinkronkan Internships jika ada di Sheets
            if (Array.isArray(d.Internships) && d.Internships.length > 0) {
                internshipsData.en = d.Internships.map(function (item, idx) {
                    return {
                        id: item.id,
                        label: 'Experience ' + (idx + 1),
                        company: item.company_en || item.company_id || '',
                        tasks: (item.tasks_en || '').split('|').filter(Boolean),
                        imgs: [item.img_1, item.img_2, item.img_3, item.img_4].filter(Boolean)
                    };
                });
                internshipsData.id = d.Internships.map(function (item, idx) {
                    return {
                        id: item.id,
                        label: 'Pengalaman ' + (idx + 1),
                        company: item.company_id || item.company_en || '',
                        tasks: (item.tasks_id || '').split('|').filter(Boolean),
                        imgs: [item.img_1, item.img_2, item.img_3, item.img_4].filter(Boolean)
                    };
                });
                internIndex = 0;
                updateDynamicBlocks();
            }

            // Sinkronkan Organizations jika ada di Sheets
            if (Array.isArray(d.Organizations) && d.Organizations.length > 0) {
                orgRolesData.en = d.Organizations.map(function (item, idx) {
                    return {
                        id: item.id,
                        label: 'Role ' + (idx + 1),
                        title: 'Organizational Experience Details — ' + (item.role_en || ''),
                        desc: item.desc_en || ''
                    };
                });
                orgRolesData.id = d.Organizations.map(function (item, idx) {
                    return {
                        id: item.id,
                        label: 'Posisi ' + (idx + 1),
                        title: 'Detail Pengalaman Organisasi — ' + (item.role_id || ''),
                        desc: item.desc_id || ''
                    };
                });
                orgRoleIndex = 0;
                updateDynamicBlocks();
            }

            // Sinkronkan KPI & CV dari Profile_Config
            if (Array.isArray(d.Profile_Config)) {
                var cfg = {};
                d.Profile_Config.forEach(function (row) { cfg[row.key] = row; });
                if (cfg.cv_en_url && cfg.cv_en_url.asset_url) window._cvEnUrl = cfg.cv_en_url.asset_url;
                if (cfg.cv_id_url && cfg.cv_id_url.asset_url) window._cvIdUrl = cfg.cv_id_url.asset_url;
            }
        })
        .catch(function () {
            // Tetap gunakan data lokal bawaan jika jaringan lambat/offline
        });
}

// --- ANTI-SPAM CONTACT FORM ---
function handleContactPageSubmit(e) {
    e.preventDefault();
    var form = e.target;

    // 1. Honeypot check (jika field tersembunyi diisi bot, pura-pura sukses tanpa kirim)
    var honeypot = form.querySelector('input[name="website_url"]');
    if (honeypot && honeypot.value.trim() !== '') {
        showToast(currentLang === 'en' ? 'Your message has been sent successfully!' : 'Pesan berhasil dikirim ke email!');
        form.reset();
        return;
    }

    // 2. Cooldown check (maksimal 1 pesan per 60 detik)
    var lastSent = 0;
    try { lastSent = parseInt(localStorage.getItem('adelia_last_msg_ts') || '0', 10); } catch (err) {}
    var now = Date.now();
    var waitSec = Math.ceil((60000 - (now - lastSent)) / 1000);
    if (waitSec > 0) {
        showToast(
            currentLang === 'en'
                ? 'Please wait ' + waitSec + 's before sending another message.'
                : 'Tunggu ' + waitSec + ' detik sebelum mengirim pesan berikutnya.'
        );
        return;
    }

    var name = document.getElementById('contact-name').value.trim();
    var email = document.getElementById('contact-email').value.trim();
    var message = document.getElementById('contact-message').value.trim();

    // 3. Filter konten spam sederhana
    var lowerMsg = message.toLowerCase();
    var linkMatches = lowerMsg.match(/https?:\/\/|www\./g) || [];
    var spamKeywords = ['slot gacor', 'judi', 'casino', 'porn', 'viagra', 'pinjol ilegal'];
    var hasSpamWord = spamKeywords.some(function (w) { return lowerMsg.indexOf(w) !== -1; });

    if (message.length < 8 || linkMatches.length > 2 || hasSpamWord) {
        showToast(
            currentLang === 'en'
                ? 'Message blocked by spam filter. Please enter a clear inquiry.'
                : 'Pesan terdeteksi spam. Mohon tulis pesan yang jelas dan wajar.'
        );
        return;
    }

    var btn = form.querySelector('button[type="submit"]');
    var origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>' + (currentLang === 'en' ? 'Sending...' : 'Mengirim...') + '</span>';

    fetch('https://formsubmit.co/ajax/adelia@email.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
            name: name,
            email: email,
            message: message,
            _subject: 'New Message from Adelia Portfolio'
        })
    })
    .then(function (res) {
        try { localStorage.setItem('adelia_last_msg_ts', String(Date.now())); } catch (err) {}
        if (res.ok) {
            showToast(currentLang === 'en' ? 'Your message has been sent successfully!' : 'Pesan berhasil dikirim ke email!');
            form.reset();
        } else {
            showToast(currentLang === 'en' ? 'Message logged! Please verify FormSubmit activation.' : 'Pesan tercatat! Pastikan aktivasi FormSubmit di email Anda.');
        }
    })
    .catch(function () {
        showToast(currentLang === 'en' ? 'Your message has been processed!' : 'Pesan berhasil diproses!');
    })
    .finally(function () {
        btn.disabled = false;
        btn.innerHTML = origHtml;
    });
}

document.addEventListener('DOMContentLoaded', function () {
    loadPortfolioFromSheets();
});
