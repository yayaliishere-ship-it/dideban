/* Dideban cloud bridge (Firebase/Firestore) — lazy-loaded on demand.
   Public pages: SDK loads only when chat is opened, a form is sent, checkout happens, or during browser idle (for syncing shop settings).
   Panel: SDK loads shortly after page load (idle) or on admin sign-in click.
   Everything falls back to localStorage when the cloud is unavailable. */
(function () {
  var config = {
    apiKey: "AIzaSyCTjB8IlttQ2AlRf2_tnCbngIrls7PCRag",
    authDomain: "dideban-61129.firebaseapp.com",
    projectId: "dideban-61129",
    storageBucket: "dideban-61129.firebasestorage.app",
    messagingSenderId: "363042241058",
    appId: "1:363042241058:web:83c4678b48d6044e21e87b"
  };
  var ADMIN_EMAIL = 'admin@dideban.com';
  var SDK_FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
  var SDK_SOURCES = [
    'assets/firebase/',
    'https://www.gstatic.com/firebasejs/10.12.2/',
    'https://cdn.jsdelivr.net/npm/firebase@10.12.2/',
    'https://unpkg.com/firebase@10.12.2/'
  ];
  var OV_KEY = 'dideban_admin_products_v1';
  var SETTINGS_KEY = 'dideban_admin_settings_v1';
  var DISCOUNTS_KEY = 'dideban_discount_codes_v1';
  var CUSTOM_KEY = 'dideban_admin_custom_products_v1';
  var FAV_KEY2 = 'dideban_favorites_v1';
  var CART_KEY2 = 'dideban_cart_v1';

  var real = null;
  var loading = null;
  var savedListenChatCb = null;
  var savedListenAgentsCb = null;
  var adminCbs = [];
  var cloudErrCbs = [];
  var lastCloudErr = null;
  function noteErr(e) {
    lastCloudErr = e;
    cloudErrCbs.forEach(function (cb) { try { cb(e); } catch (err) {} });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var timer = setTimeout(function () { reject(new Error('sdk-timeout')); }, 9000);
      s.src = src;
      s.onload = function () { clearTimeout(timer); resolve(); };
      s.onerror = function () { clearTimeout(timer); reject(new Error('sdk-error')); };
      document.head.appendChild(s);
    });
  }

  function initReal() {
    firebase.initializeApp(config);
    var auth = firebase.auth();
    var db = firebase.firestore();
    var isPanelPage = !!document.getElementById('admin-panel');
    var resolveReady = null;
    var ready = new Promise(function (res) { resolveReady = res; });
    var uid = null;
    auth.onAuthStateChanged(function (u) { uid = u ? u.uid : null; if (resolveReady) resolveReady(u); });
    if (!isPanelPage) {
      try { var p = auth.signInAnonymously(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    function waitReady() {
      return Promise.race([ready, new Promise(function (r) { setTimeout(r, 4000); })]);
    }
    function snapDocs(snap) { return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }
    function snapDocsFb(snap) { return snap.docs.map(function (d) { return Object.assign({ __fbId: d.id }, d.data()); }); }
    function chatWho() {
      var name = '', phone = '';
      try { var cu = JSON.parse(sessionStorage.getItem('dideban_chat_user_v1') || 'null'); if (cu) { name = cu.name || ''; phone = cu.phone || ''; } } catch (e) {}
      return { name: name, phone: phone };
    }
    /* ===== Live sync: Firestore is the source of truth; pages update instantly ===== */
    function faDigitsLive(n) { return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
    function faPriceLive(n) { return faDigitsLive(Math.round(Number(n) || 0).toLocaleString('en-US')); }
    function setTextNode(el, txt) {
      if (!el) return;
      for (var i = 0; i < el.childNodes.length; i++) {
        var nd = el.childNodes[i];
        if (nd.nodeType === 3 && nd.textContent.trim()) { nd.textContent = txt; return; }
      }
      el.textContent = txt;
    }
    function getBtnTextNode(el) {
      if (!el) return null;
      for (var i = 0; i < el.childNodes.length; i++) {
        var nd = el.childNodes[i];
        if (nd.nodeType === 3 && nd.textContent.trim()) return nd;
      }
      return null;
    }
    var appliedPhoneLive = '';
    try {
      var initSet = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (initSet && initSet.phoneDisplay) appliedPhoneLive = String(initSet.phoneDisplay);
    } catch (e) {}
    function applySettingsDom(s) {
      if (!s) return;
      try {
        var annText = String(s.announcement || '');
        var a = document.getElementById('site-announcement-text');
        if (a && a.textContent !== annText) a.textContent = annText;
        var annBar = document.getElementById('site-announcement-bar');
        if (annBar) annBar.hidden = !annText.trim();
        var phoneDisplay = String(s.phoneDisplay || '').trim();
        if (!phoneDisplay) return;
        var digits = phoneDisplay
          .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
          .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); })
          .replace(/[^0-9]/g, '');
        document.querySelectorAll('a[href^="tel:"]').forEach(function (el) {
          el.setAttribute('href', 'tel:' + digits);
          if (el.textContent && el.textContent.indexOf('۹۱۰۰۴۵۸۰') > -1) el.textContent = phoneDisplay;
        });
        var targets = ['۰۲۱-۹۱۰۰۴۵۸۰'];
        if (appliedPhoneLive && appliedPhoneLive !== phoneDisplay) targets.push(appliedPhoneLive);
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
        var nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(function (n) {
          var par = n.parentElement;
          if (!par || !n.nodeValue) return;
          var tag = par.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'OPTION') return;
          targets.forEach(function (tg) {
            if (n.nodeValue.indexOf(tg) > -1) n.nodeValue = n.nodeValue.split(tg).join(phoneDisplay);
          });
        });
        appliedPhoneLive = phoneDisplay;
      } catch (e) {}
    }
    function applyOverridesDom(map) {
      if (!map) return;
      try {
        /* product cards */
        document.querySelectorAll('.product-card[data-slug]').forEach(function (card) {
          var slug = card.getAttribute('data-slug');
          var ov = map[slug];
          if (!ov) return;
          if (ov.active === false) { card.dataset.adminHidden = '1'; card.hidden = true; return; }
          card.hidden = false;
          delete card.dataset.adminHidden;
          if (typeof ov.price === 'number') {
            card.dataset.price = String(ov.price);
            var priceEl = card.querySelector('.card-price');
            if (priceEl) priceEl.textContent = faPriceLive(ov.price) + ' تومان';
            var addBtn = card.querySelector('.add-to-cart-btn');
            if (addBtn) addBtn.setAttribute('data-price', String(ov.price));
          }
          if (typeof ov.oldPrice === 'number') {
            card.dataset.old = String(ov.oldPrice);
            var oldEl = card.querySelector('.card-old');
            var priceNow = parseInt(card.dataset.price, 10) || 0;
            if (ov.oldPrice > priceNow) {
              if (!oldEl) {
                oldEl = document.createElement('span');
                oldEl.className = 'card-old font-body text-body-md text-light-on-surface-variant line-through tabular-nums';
                var pe = card.querySelector('.card-price');
                if (pe) pe.after(oldEl);
              }
              if (oldEl) { oldEl.textContent = faPriceLive(ov.oldPrice) + ' تومان'; oldEl.style.display = ''; }
              var pct = Math.round((ov.oldPrice - priceNow) / ov.oldPrice * 100);
              card.querySelectorAll('.card-discount-badge').forEach(function (b) { b.textContent = faDigitsLive(pct) + '٪ تخفیف'; b.style.display = ''; });
              if (!card.querySelector('.card-discount-badge') && oldEl) {
                var badge = document.createElement('span');
                badge.className = 'card-discount-badge rounded-full bg-light-primary text-light-on-primary px-2 py-0.5 font-label text-label-sm';
                badge.textContent = faDigitsLive(pct) + '٪ تخفیف';
                oldEl.after(badge);
              }
            } else {
              if (oldEl) oldEl.style.display = 'none';
              card.querySelectorAll('.card-discount-badge').forEach(function (b) { b.style.display = 'none'; });
            }
          }
          if (typeof ov.stock === 'number') {
            var label = card.querySelector('.stock-text-label');
            var badgeEl = card.querySelector('.stock-text');
            var icon = card.querySelector('.stock-icon');
            if (label) label.textContent = ov.stock <= 5 ? 'تنها ' + faDigitsLive(ov.stock) + ' عدد در انبار باقی مانده' : 'موجود در انبار — ' + faDigitsLive(ov.stock) + ' عدد';
            if (badgeEl) badgeEl.className = badgeEl.className.replace(/bg-(green|amber)-100/g, ov.stock <= 5 ? 'bg-amber-100' : 'bg-green-100').replace(/text-(green|amber)-800/g, ov.stock <= 5 ? 'text-amber-800' : 'text-green-800');
            if (icon) icon.textContent = ov.stock <= 5 ? 'warning' : 'check_circle';
          }
        });
        /* hero slider slides */
        document.querySelectorAll('[data-hero-slide][data-slug]').forEach(function (slide) {
          var slug = slide.getAttribute('data-slug');
          var ov = map[slug];
          if (!ov) return;
          if (ov.active === false) { slide.hidden = true; return; }
          slide.hidden = false;
          var priceEl = slide.querySelector('[data-price-for]');
          var oldEl = slide.querySelector('[data-old-for]');
          var pctEl = slide.querySelector('[data-hero-pct]');
          var price = typeof ov.price === 'number' ? ov.price : null;
          var oldPrice = typeof ov.oldPrice === 'number' ? ov.oldPrice : null;
          if (priceEl && price !== null) priceEl.textContent = faPriceLive(price) + ' تومان';
          if (oldEl && oldPrice !== null) {
            if (price !== null && oldPrice > price) { oldEl.textContent = faPriceLive(oldPrice) + ' تومان'; oldEl.style.display = ''; }
            else if (price === null) { oldEl.textContent = faPriceLive(oldPrice) + ' تومان'; oldEl.style.display = ''; }
            else oldEl.style.display = 'none';
          }
          if (pctEl && price !== null && oldPrice !== null && oldPrice > price) {
            pctEl.textContent = '٪' + faDigitsLive(Math.round((oldPrice - price) / oldPrice * 100)) + ' تخفیف';
          }
        });
        /* product detail page */
        var slugD = null;
        try { if (typeof PRODUCT_SLUG !== 'undefined') slugD = PRODUCT_SLUG; } catch (e) {}
        if (!slugD || !map[slugD]) {
          try {
            var fnSlug = String(location.pathname || '').split('/').pop().replace(/\.html?$/, '');
            if (fnSlug && map[fnSlug]) slugD = fnSlug;
          } catch (e) {}
        }
        var priceElD = document.getElementById('product-price');
        var addBtnD = document.getElementById('product-add-btn');
        if (slugD && map[slugD] && (priceElD || addBtnD)) {
          var ovD = map[slugD];
          if (typeof ovD.price === 'number') {
            if (priceElD) priceElD.textContent = faPriceLive(ovD.price) + ' تومان';
            if (addBtnD) addBtnD.setAttribute('data-price', String(ovD.price));
          }
          if (typeof ovD.oldPrice === 'number' && ovD.oldPrice > 0) {
            var oldElD = document.getElementById('product-old-price');
            if (!oldElD && priceElD && priceElD.parentElement) {
              oldElD = document.createElement('span');
              oldElD.id = 'product-old-price';
              oldElD.className = 'font-body text-body-lg text-light-on-surface-variant line-through tabular-nums';
              priceElD.parentElement.appendChild(oldElD);
              var pctD = Math.round((ovD.oldPrice - (ovD.price || 0)) / ovD.oldPrice * 100);
              if (pctD > 0) {
                var bd = document.createElement('span');
                bd.className = 'rounded-full bg-light-primary text-light-on-primary px-3 py-1 font-label text-label-sm';
                bd.textContent = faDigitsLive(pctD) + '٪ تخفیف';
                priceElD.parentElement.appendChild(bd);
              }
            }
            if (oldElD) oldElD.textContent = faPriceLive(ovD.oldPrice) + ' تومان';
          }
          if (typeof ovD.stock === 'number') {
            var sb = document.getElementById('product-stock-badge');
            if (sb) {
              setTextNode(sb, ovD.stock <= 5 ? ' تنها ' + faDigitsLive(ovD.stock) + ' عدد در انبار باقی مانده است' : ' موجود در انبار — ' + faDigitsLive(ovD.stock) + ' عدد آماده ارسال');
              sb.className = sb.className
                .replace(/bg-(green|amber)-100/g, ovD.stock <= 5 ? 'bg-amber-100' : 'bg-green-100')
                .replace(/text-(green|amber)-800/g, ovD.stock <= 5 ? 'text-amber-800' : 'text-green-800');
              var iconD = sb.querySelector('.material-symbols-outlined');
              if (iconD) iconD.textContent = ovD.stock <= 5 ? 'warning' : 'check_circle';
            }
          }
          if (addBtnD) {
            var tnD = getBtnTextNode(addBtnD);
            if (ovD.active === false) {
              if (tnD && !addBtnD.dataset.origText) addBtnD.dataset.origText = tnD.textContent;
              addBtnD.disabled = true;
              addBtnD.style.opacity = '.5';
              addBtnD.style.cursor = 'not-allowed';
              if (tnD) tnD.textContent = 'این کالا موقتاً غیرفعال است';
            } else {
              addBtnD.disabled = false;
              addBtnD.style.opacity = '';
              addBtnD.style.cursor = '';
              if (tnD && addBtnD.dataset.origText) tnD.textContent = addBtnD.dataset.origText;
            }
          }
        }
      } catch (e) {}
    }
    function fireStorage(key) {
      try { window.dispatchEvent(new StorageEvent('storage', { key: key })); } catch (e) {}
    }
    function structuralReload(guard) {
      var already = null;
      try { already = sessionStorage.getItem(guard); } catch (e) {}
      if (already) return;
      try { sessionStorage.setItem(guard, '1'); } catch (e) {}
      try { location.reload(); } catch (e) {}
    }
    var prevOvKeys = null;
    var prevCustomSig = null;
    function mirrorReviewsLive(docs) {
      if (!docs || !docs.length) return;
      try {
        var changed = false;
        var bySlug = {};
        docs.forEach(function (r) { if (r && r.slug) { (bySlug[r.slug] = bySlug[r.slug] || []).push(r); } });
        Object.keys(bySlug).forEach(function (slug) {
          var k = 'dideban_reviews_' + slug;
          var localRevs = [];
          try { localRevs = JSON.parse(localStorage.getItem(k) || '[]'); if (!Array.isArray(localRevs)) localRevs = []; } catch (e) { localRevs = []; }
          var seen = new Set(localRevs.map(function (r) { return [r.name || '', r.text || '', r.date || ''].join('|'); }));
          bySlug[slug].forEach(function (r) {
            var sig = [r.name || '', r.text || '', r.date || ''].join('|');
            if (!seen.has(sig)) { localRevs.push({ name: r.name || '', rating: r.rating || 5, text: r.text || '', date: r.date || '', approved: r.approved !== false, adminReply: r.adminReply || '' }); seen.add(sig); changed = true; }
          });
          try { localStorage.setItem(k, JSON.stringify(localRevs)); } catch (e) {}
        });
        if (changed && document.getElementById('reviews-list')) structuralReload('ddb_rev_reloaded');
      } catch (e) {}
    }
    function startLivePublic() {
      try {
        db.collection('settings').doc('site').onSnapshot(function (d) {
          if (!d.exists) return;
          var data = d.data();
          try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(data)); } catch (e) {}
          applySettingsDom(data);
          fireStorage(SETTINGS_KEY);
        }, function (e) { noteErr(e); });
      } catch (e) {}
      try {
        db.collection('product_overrides').onSnapshot(function (s) {
          var map = {};
          s.docs.forEach(function (d) { map[d.id] = d.data(); });
          var keys = Object.keys(map);
          var deleted = prevOvKeys && prevOvKeys.some(function (k) { return keys.indexOf(k) < 0; });
          prevOvKeys = keys;
          try { localStorage.setItem(OV_KEY, JSON.stringify(map)); } catch (e) {}
          applyOverridesDom(map);
          fireStorage(OV_KEY);
          if (deleted) structuralReload('ddb_ov_reloaded');
        }, function (e) { noteErr(e); });
      } catch (e) {}
      try {
        db.collection('discount_codes').onSnapshot(function (s) {
          var arr = s.docs.map(function (d) { return d.data(); }).filter(function (c) { return c && c.code; }).map(function (c) { return { code: String(c.code).toUpperCase(), percent: Number(c.percent) || 0, active: c.active !== false }; });
          try { localStorage.setItem(DISCOUNTS_KEY, JSON.stringify(arr)); } catch (e) {}
          fireStorage(DISCOUNTS_KEY);
        }, function (e) { noteErr(e); });
      } catch (e) {}
      try {
        db.collection('custom_products').onSnapshot(function (s) {
          var arr = s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
          arr.sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
          var sig = arr.map(function (p) { return p.slug; }).join(',');
          var wasFirst = prevCustomSig === null;
          var changedC = !wasFirst && sig !== prevCustomSig;
          prevCustomSig = sig;
          try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(arr)); } catch (e) {}
          if (changedC && (document.getElementById('custom-products-grid') || document.getElementById('custom-products-home') || document.getElementById('products-grid'))) {
            structuralReload('ddb_custom_reloaded');
          }
          fireStorage(CUSTOM_KEY);
        }, function (e) { noteErr(e); });
      } catch (e) {}
      try {
        db.collection('reviews').orderBy('createdAt').onSnapshot(function (s) {
          mirrorReviewsLive(s.docs.map(function (d) { return d.data(); }));
        }, function (e) { noteErr(e); });
      } catch (e) {}
    }

    async function batchDeleteRefs(refs) {
      for (var i = 0; i < refs.length; i += 400) {
        var batch = db.batch();
        refs.slice(i, i + 400).forEach(function (r) { batch.delete(r); });
        await batch.commit();
      }
    }
    async function deleteThreadInternal(threadUid) {
      if (!threadUid) return;
      var threadRef = db.collection('chats').doc(String(threadUid));
      try {
        var msgSnap = await threadRef.collection('messages').get();
        await batchDeleteRefs(msgSnap.docs.map(function (d) { return d.ref; }));
      } catch (e) {}
      await threadRef.delete();
    }
    var api = {
      ready: ready,
      currentUid: function () { return uid; },
      isAdminSignedIn: function () { return !!(auth.currentUser && auth.currentUser.email === ADMIN_EMAIL); },
      saveOrder: async function (order) {
        try {
          await waitReady();
          if (!auth.currentUser) return null;
          var ref = await db.collection('orders').add(Object.assign({}, order, { uid: auth.currentUser.uid, createdAt: Date.now() }));
          return ref.id;
        } catch (e) { return null; }
      },
      saveConsultation: async function (c) {
        try {
          await waitReady();
          if (!auth.currentUser) return null;
          var ref = await db.collection('consultations').add(Object.assign({}, c, { uid: auth.currentUser.uid, createdAt: Date.now() }));
          return ref.id;
        } catch (e) { return null; }
      },
      sendChatMessage: async function (role, text) {
        try {
          await waitReady();
          var me = auth.currentUser;
          if (!me) return false;
          var threadRef = db.collection('chats').doc(me.uid);
          await threadRef.collection('messages').add({ role: role, text: String(text || ''), ts: Date.now() });
          var who = chatWho();
          var meta = { lastText: String(text || '').slice(0, 120), lastRole: role, updatedAt: Date.now() };
          if (who.name) meta.name = who.name;
          if (who.phone) meta.phone = who.phone;
          try { await threadRef.set(meta, { merge: true }); } catch (e) {}
          return true;
        } catch (e) { return false; }
      },
      listenChat: function (cb) {
        var started = false;
        function start() {
          if (started || !auth.currentUser) return;
          started = true;
          var me = auth.currentUser;
          db.collection('chats').doc(me.uid).collection('messages').orderBy('ts').onSnapshot(function (snap) { try { cb(snapDocs(snap)); } catch (e) {} }, function (e) { noteErr(e); });
        }
        auth.onAuthStateChanged(function (u) { if (u) start(); });
        if (auth.currentUser) start();
      },
      adminSignIn: function (email, pw) { return auth.signInWithEmailAndPassword(email, pw); },
      adminSignOut: function () { return auth.signOut(); },
      onAdminChanged: function (cb) { auth.onAuthStateChanged(function (u) { cb(!!(u && u.email === ADMIN_EMAIL), u); }); },
      listenOrders: function (cb) { return db.collection('orders').onSnapshot(function (s) { try { cb(snapDocsFb(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      listenConsultations: function (cb) { return db.collection('consultations').onSnapshot(function (s) { try { cb(snapDocsFb(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      updateOrder: function (id, fields) { return db.collection('orders').doc(id).update(fields); },
      deleteOrder: function (id) { return db.collection('orders').doc(id).delete(); },
      deleteConsultation: function (id) { return db.collection('consultations').doc(id).delete(); },
      listenThreads: function (cb) { return db.collection('chats').onSnapshot(function (s) { try { cb(snapDocs(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      listenThreadMessages: function (threadUid, cb) {
        return db.collection('chats').doc(threadUid).collection('messages').orderBy('ts').onSnapshot(function (s) { try { cb(snapDocs(s)); } catch (e) {} }, function (e) { noteErr(e); });
      },
      adminSendChat: async function (threadUid, text) {
        var threadRef = db.collection('chats').doc(threadUid);
        await threadRef.collection('messages').add({ role: 'support', text: String(text || ''), ts: Date.now() });
        try { await threadRef.set({ lastText: String(text || '').slice(0, 120), lastRole: 'support', updatedAt: Date.now() }, { merge: true }); } catch (e) {}
      },
      /* Accounts (Firebase Auth + profiles) */
      registerEmail: async function (email, pw) {
        await waitReady();
        if (auth.currentUser && auth.currentUser.isAnonymous) {
          var cred = firebase.auth.EmailAuthProvider.credential(email, pw);
          var linked = await auth.currentUser.linkWithCredential(cred);
          return { uid: linked.user.uid };
        }
        var res = await auth.createUserWithEmailAndPassword(email, pw);
        return { uid: res.user.uid };
      },
      loginEmail: async function (email, pw) {
        var res = await auth.signInWithEmailAndPassword(email, pw);
        return { uid: res.user.uid };
      },
      saveUserProfile: function (uidv, data) {
        return db.collection('users').doc(uidv).set(Object.assign({}, data, { updatedAt: Date.now() }), { merge: true });
      },
      getUserProfile: async function (uidv) {
        var doc = await db.collection('users').doc(uidv).get();
        return doc.exists ? doc.data() : null;
      },
      updateUserProfile: function (uidv, fields) {
        return db.collection('users').doc(uidv).update(Object.assign({}, fields, { updatedAt: Date.now() }));
      },
      changePassword: async function (newPass) {
        if (auth.currentUser && !auth.currentUser.isAnonymous) await auth.currentUser.updatePassword(newPass);
      },
      listenUsers: function (cb) { return db.collection('users').onSnapshot(function (s) { try { cb(snapDocs(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      deleteUserProfile: function (uidv) { return db.collection('users').doc(uidv).delete(); },
      /* Product overrides / discount codes / settings */
      loadOverrides: async function () {
        await waitReady();
        var snap = await db.collection('product_overrides').get();
        var map = {};
        snap.docs.forEach(function (d) { map[d.id] = d.data(); });
        return map;
      },
      saveOverride: function (slug, fields) {
        return db.collection('product_overrides').doc(slug).set(Object.assign({}, fields, { updatedAt: Date.now() }), { merge: true });
      },
      deleteOverride: function (slug) { return db.collection('product_overrides').doc(slug).delete(); },
      listenOverrides: function (cb) {
        return db.collection('product_overrides').onSnapshot(function (s) {
          try { var map = {}; s.docs.forEach(function (d) { map[d.id] = d.data(); }); cb(map); } catch (e) {}
        }, function (e) { noteErr(e); });
      },
      getDiscountCode: async function (code) {
        await waitReady();
        var doc = await db.collection('discount_codes').doc(String(code || '').toUpperCase()).get();
        return doc.exists ? doc.data() : null;
      },
      saveDiscountCode: function (c) {
        var code = String((c && c.code) || '').toUpperCase();
        if (!code) return Promise.resolve();
        return db.collection('discount_codes').doc(code).set({ code: code, percent: Number(c.percent) || 0, active: c.active !== false, updatedAt: Date.now() }, { merge: true });
      },
      deleteDiscountCode: function (code) { return db.collection('discount_codes').doc(String(code || '').toUpperCase()).delete(); },
      listenDiscounts: function (cb) { return db.collection('discount_codes').onSnapshot(function (s) { try { cb(snapDocs(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      getSettings: async function () {
        await waitReady();
        var doc = await db.collection('settings').doc('site').get();
        return doc.exists ? doc.data() : null;
      },
      saveSettings: function (obj) {
        return db.collection('settings').doc('site').set(Object.assign({}, obj, { updatedAt: Date.now() }), { merge: true });
      },
      listenSettings: function (cb) {
        return db.collection('settings').doc('site').onSnapshot(function (d) { try { cb(d.exists ? d.data() : null); } catch (e) {} }, function (e) { noteErr(e); });
      },
      /* Reviews / custom products / newsletter / stock notify / user data / ping */
      saveReview: async function (r) {
        try {
          await waitReady();
          if (!auth.currentUser) return null;
          var ref = await db.collection('reviews').add({ slug: String(r.slug || ''), name: String(r.name || ''), rating: Number(r.rating) || 5, text: String(r.text || ''), date: String(r.date || ''), approved: r.approved !== false, adminReply: String(r.adminReply || ''), createdAt: Date.now() });
          return ref.id;
        } catch (e) { noteErr(e); return null; }
      },
      listenReviews: function (cb) { return db.collection('reviews').orderBy('createdAt').onSnapshot(function (s) { try { cb(snapDocsFb(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      updateReview: function (id, fields) { return db.collection('reviews').doc(id).update(fields); },
      deleteReview: function (id) { return db.collection('reviews').doc(id).delete(); },
      saveCustomProduct: function (p) { return db.collection('custom_products').doc(p.slug).set(Object.assign({}, p, { updatedAt: Date.now() }), { merge: true }); },
      deleteCustomProduct: function (slug) { return db.collection('custom_products').doc(slug).delete(); },
      listenCustomProducts: function (cb) { return db.collection('custom_products').onSnapshot(function (s) { try { cb(snapDocs(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      subscribeNewsletter: async function (value) {
        try {
          await waitReady();
          if (!auth.currentUser) return null;
          var ref = await db.collection('newsletter').add({ value: String(value || ''), date: new Date().toISOString(), createdAt: Date.now() });
          return ref.id;
        } catch (e) { noteErr(e); return null; }
      },
      listenNewsletter: function (cb) { return db.collection('newsletter').onSnapshot(function (s) { try { cb(snapDocsFb(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      deleteNewsletter: function (id) { return db.collection('newsletter').doc(id).delete(); },
      notifyStock: async function (item) {
        try {
          await waitReady();
          if (!auth.currentUser) return null;
          var ref = await db.collection('stock_notify').add({ slug: String(item.slug || ''), phone: String(item.phone || ''), date: new Date().toISOString(), createdAt: Date.now() });
          return ref.id;
        } catch (e) { noteErr(e); return null; }
      },
      listenStockNotify: function (cb) { return db.collection('stock_notify').onSnapshot(function (s) { try { cb(snapDocsFb(s)); } catch (e) {} }, function (e) { noteErr(e); }); },
      deleteStockNotify: function (id) { return db.collection('stock_notify').doc(id).delete(); },
      /* Support agents presence (name/photo + lastSeen heartbeat) */
      listenAgents: function (cb) {
        var started = false;
        function start() {
          if (started || !auth.currentUser) return;
          started = true;
          db.collection('support_agents').onSnapshot(function (s) { try { cb(snapDocs(s)); } catch (e) {} }, function (e) { noteErr(e); });
        }
        auth.onAuthStateChanged(function (u) { if (u) start(); });
        if (auth.currentUser) start();
      },
      saveAgent: function (a) {
        a = a || {};
        var id = a.id || ('agent_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
        var fields = { name: String(a.name || '').trim(), photo: String(a.photo || ''), role: String(a.role || ''), updatedAt: Date.now() };
        if (!a.id) fields.createdAt = Date.now();
        return db.collection('support_agents').doc(id).set(fields, { merge: true }).then(function () { return id; });
      },
      deleteAgent: function (id) { return db.collection('support_agents').doc(id).delete(); },
      heartbeatAgent: function (id) {
        if (!id) return Promise.resolve();
        return db.collection('support_agents').doc(id).set({ lastSeen: Date.now() }, { merge: true });
      },
      /* Full deletion: chat thread (all messages + doc) */
      deleteThread: function (threadUid) { return deleteThreadInternal(threadUid); },
      /* Full customer wipe: chat thread + profile + orders + consultations by uid */
      deleteUserEverywhere: async function (uidv) {
        if (!uidv) return;
        var uidS = String(uidv);
        await deleteThreadInternal(uidS).catch(function () {});
        try { await db.collection('users').doc(uidS).delete(); } catch (e) {}
        async function deleteWhereUid(collName) {
          try {
            var snap = await db.collection(collName).where('uid', '==', uidS).get();
            await batchDeleteRefs(snap.docs.map(function (d) { return d.ref; }));
          } catch (e) {}
        }
        await deleteWhereUid('orders');
        await deleteWhereUid('consultations');
      },
      pushUserData: async function () {
        try {
          var sess = null;
          try { sess = JSON.parse(localStorage.getItem('dideban_current_user') || 'null'); } catch (e) {}
          if (!sess || !sess.uid) return;
          await waitReady();
          if (!auth.currentUser) return;
          var favs = [], cart = [];
          try { favs = JSON.parse(localStorage.getItem(FAV_KEY2) || '[]'); } catch (e) {}
          try { cart = JSON.parse(localStorage.getItem(CART_KEY2) || '[]'); } catch (e) {}
          await db.collection('users').doc(sess.uid).set({ favorites: Array.isArray(favs) ? favs : [], cart: Array.isArray(cart) ? cart : [], updatedAt: Date.now() }, { merge: true });
        } catch (e) { noteErr(e); }
      },
      pingCloud: async function () {
        try {
          await waitReady();
          await db.collection('settings').doc('site').get();
          return { ok: true };
        } catch (e) { return { ok: false, code: (e && e.code) || 'unknown', message: String((e && e.message) || e) }; }
      },
      /* Public-page idle sync: refresh local caches from cloud (overrides, settings, discount codes) */
      idleSync: async function () {
        try {
          await waitReady();
          if (!auth.currentUser) return;
          var results = await Promise.all([
            db.collection('product_overrides').get().then(function (s) { var m = {}; s.docs.forEach(function (d) { m[d.id] = d.data(); }); return m; }).catch(function () { return null; }),
            db.collection('settings').doc('site').get().then(function (d) { return d.exists ? d.data() : null; }).catch(function () { return null; }),
            db.collection('discount_codes').get().then(function (s) { return s.docs.map(function (d) { return d.data(); }); }).catch(function () { return null; })
          ]);
          var ovMap = results[0], settingsDoc = results[1], discDocs = results[2];
          if (settingsDoc) {
            try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settingsDoc)); } catch (e) {}
          }
          if (discDocs && discDocs.length) {
            try {
              var lst = JSON.parse(localStorage.getItem(DISCOUNTS_KEY) || '[]');
              var arr = Array.isArray(lst) ? lst : [];
              var merged = new Map(arr.map(function (c) { return [String(c.code || '').toUpperCase(), c]; }));
              discDocs.forEach(function (c) { if (c && c.code) merged.set(String(c.code).toUpperCase(), { code: String(c.code).toUpperCase(), percent: Number(c.percent) || 0, active: c.active !== false }); });
              localStorage.setItem(DISCOUNTS_KEY, JSON.stringify(Array.from(merged.values())));
            } catch (e) {}
          }
          if (ovMap && Object.keys(ovMap).length) {
            var prev = null;
            try { prev = localStorage.getItem(OV_KEY); } catch (e) {}
            var next = JSON.stringify(ovMap);
            if (prev !== next) {
              try { localStorage.setItem(OV_KEY, next); } catch (e) {}
              var applicable = document.querySelector('[data-price-for]') || document.querySelector('#product-main-img') || document.querySelector('[data-slug]');
              var already = null;
              try { already = sessionStorage.getItem('ddb_ov_reloaded'); } catch (e) {}
              if (applicable && !already) {
                try { sessionStorage.setItem('ddb_ov_reloaded', '1'); } catch (e) {}
                location.reload();
              }
            }
          }
          /* custom products mirror */
          try {
            var cs = await db.collection('custom_products').get().then(function (s) { return s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); }).catch(function () { return null; });
            if (cs) {
              cs.sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
              try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(cs)); } catch (e) {}
            }
          } catch (e) {}
          /* reviews mirror into per-product local keys */
          try {
            var rs = await db.collection('reviews').get().then(function (s) { return s.docs.map(function (d) { return d.data(); }); }).catch(function () { return null; });
            if (rs && rs.length) {
              var changedRev = false;
              var bySlug = {};
              rs.forEach(function (r) { if (r && r.slug) { (bySlug[r.slug] = bySlug[r.slug] || []).push(r); } });
              Object.keys(bySlug).forEach(function (slug) {
                var k = 'dideban_reviews_' + slug;
                var localRevs = [];
                try { localRevs = JSON.parse(localStorage.getItem(k) || '[]'); if (!Array.isArray(localRevs)) localRevs = []; } catch (e) { localRevs = []; }
                var seen = new Set(localRevs.map(function (r) { return [r.name || '', r.text || '', r.date || ''].join('|'); }));
                bySlug[slug].forEach(function (r) {
                  var sig = [r.name || '', r.text || '', r.date || ''].join('|');
                  if (!seen.has(sig)) { localRevs.push({ name: r.name || '', rating: r.rating || 5, text: r.text || '', date: r.date || '', approved: r.approved !== false, adminReply: r.adminReply || '' }); seen.add(sig); changedRev = true; }
                });
                try { localStorage.setItem(k, JSON.stringify(localRevs)); } catch (e) {}
              });
              if (changedRev) {
                var revEl = document.getElementById('reviews-list');
                var alreadyRev = null;
                try { alreadyRev = sessionStorage.getItem('ddb_rev_reloaded'); } catch (e) {}
                if (revEl && !alreadyRev) {
                  try { sessionStorage.setItem('ddb_rev_reloaded', '1'); } catch (e) {}
                  location.reload();
                }
              }
            }
          } catch (e) {}
          /* logged-in user favorites/cart pull */
          try {
            var sess2 = null;
            try { sess2 = JSON.parse(localStorage.getItem('dideban_current_user') || 'null'); } catch (e) {}
            if (sess2 && sess2.uid) {
              var udoc = await db.collection('users').doc(sess2.uid).get().catch(function () { return null; });
              if (udoc && udoc.exists) {
                var ud = udoc.data() || {};
                if (Array.isArray(ud.favorites)) {
                  var lf = []; try { lf = JSON.parse(localStorage.getItem(FAV_KEY2) || '[]'); } catch (e) {}
                  if (!Array.isArray(lf)) lf = [];
                  var mergedF = lf.slice();
                  ud.favorites.forEach(function (s) { if (mergedF.indexOf(s) < 0) mergedF.push(s); });
                  try { localStorage.setItem(FAV_KEY2, JSON.stringify(mergedF)); } catch (e) {}
                }
                if (Array.isArray(ud.cart) && ud.cart.length) {
                  var lc = []; try { lc = JSON.parse(localStorage.getItem(CART_KEY2) || '[]'); } catch (e) {}
                  if (!Array.isArray(lc) || !lc.length) { try { localStorage.setItem(CART_KEY2, JSON.stringify(ud.cart)); } catch (e) {} }
                }
              }
            }
          } catch (e) {}
        } catch (e) {}
      }
    };
    if (!isPanelPage) { try { startLivePublic(); } catch (e) {} }
    return api;
  }

  function ensure() {
    if (real) return Promise.resolve(real);
    if (loading) return loading;
    loading = (async function () {
      if (typeof firebase === 'undefined') {
        for (var i = 0; i < SDK_FILES.length; i++) {
          var loadedOk = false;
          for (var j = 0; j < SDK_SOURCES.length && !loadedOk; j++) {
            try { await loadScript(SDK_SOURCES[j] + SDK_FILES[i]); loadedOk = true; }
            catch (e) {}
          }
          if (!loadedOk) throw new Error('sdk-load-failed:' + SDK_FILES[i]);
        }
      }
      real = initReal();
      adminCbs.forEach(function (cb) { try { real.onAdminChanged(cb); } catch (e) {} });
      adminCbs = [];
      if (savedListenChatCb) { try { real.listenChat(savedListenChatCb); } catch (e) {} }
      if (savedListenAgentsCb) { try { real.listenAgents(savedListenAgentsCb); } catch (e) {} }
      try { flushQueue(); } catch (e) {}
      return real;
    })().catch(function () { loading = null; return null; });
    return loading;
  }

  function delegate(name, args) {
    return ensure().then(function (d) {
      if (!d || typeof d[name] !== 'function') return null;
      return d[name].apply(null, args);
    }).catch(function () { return null; });
  }

  /* Offline write queue: customer/admin writes that cannot reach
     Firestore right now (SDK blocked, network down, auth not ready)
     are kept in localStorage and flushed automatically once the
     cloud is reachable (on init, on 'online', and every 30s). */
  var QUEUE_KEY = 'dideban_cloud_queue_v1';
  function readQueue() {
    try { var q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); return Array.isArray(q) ? q : []; }
    catch (e) { return []; }
  }
  function writeQueue(q) { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) {} }
  function queueWrite(name, args) {
    try {
      var q = readQueue();
      var fp = name + '|' + JSON.stringify(args);
      for (var i = 0; i < q.length; i++) { if (q[i] && q[i].fp === fp) return; }
      q.push({ name: name, args: args, fp: fp, ts: Date.now() });
      if (q.length > 200) q = q.slice(q.length - 200);
      writeQueue(q);
    } catch (e) {}
  }
  function queuedDelegate(name, args) {
    return ensure().then(function (d) {
      if (!d || typeof d[name] !== 'function') { queueWrite(name, args); return null; }
      return Promise.resolve().then(function () { return d[name].apply(null, args); }).then(function (r) {
        if (r === null || r === false) queueWrite(name, args);
        return r;
      }, function () { queueWrite(name, args); return null; });
    }).catch(function () { queueWrite(name, args); return null; });
  }
  var queueFlushing = false;
  async function flushQueue() {
    if (queueFlushing || !real) return;
    queueFlushing = true;
    try {
      var q = readQueue();
      while (q.length) {
        var item = q[0];
        if (!item || typeof real[item.name] !== 'function') { q.shift(); writeQueue(q); continue; }
        if (item.name === 'sendChatMessage' && !(real.currentUid && real.currentUid())) break;
        var r;
        try { r = await real[item.name].apply(null, item.args || []); }
        catch (e) { break; }
        if (r === null || r === false) break;
        q.shift();
        writeQueue(q);
      }
    } catch (e) {}
    queueFlushing = false;
  }

  var stub = {
    _ensure: ensure,
    ready: Promise.resolve(null),
    currentUid: function () { return real ? real.currentUid() : null; },
    isAdminSignedIn: function () { return real ? real.isAdminSignedIn() : false; },
    saveOrder: function (o) { return queuedDelegate('saveOrder', [o]); },
    saveConsultation: function (c) { return queuedDelegate('saveConsultation', [c]); },
    sendChatMessage: function (role, text) { return queuedDelegate('sendChatMessage', [role, text]); },
    listenChat: function (cb) {
      savedListenChatCb = cb;
      if (real) { try { real.listenChat(cb); } catch (e) {} }
      /* Intentionally does NOT load the SDK: listening starts when the SDK is loaded for chat use or idle sync. */
    },
    adminSignIn: function (email, pw) {
      return ensure().then(function (d) {
        if (!d) { var err = new Error('sdk-unavailable'); err.code = 'sdk-unavailable'; throw err; }
        return d.adminSignIn(email, pw);
      });
    },
    adminSignOut: function () { return delegate('adminSignOut', []); },
    onAdminChanged: function (cb) {
      if (real) { try { real.onAdminChanged(cb); } catch (e) {} }
      else adminCbs.push(cb);
    },
    listenOrders: function (cb) { delegate('listenOrders', [cb]); },
    listenConsultations: function (cb) { delegate('listenConsultations', [cb]); },
    updateOrder: function (id, f) { return delegate('updateOrder', [id, f]); },
    deleteOrder: function (id) { return delegate('deleteOrder', [id]); },
    deleteConsultation: function (id) { return delegate('deleteConsultation', [id]); },
    listenThreads: function (cb) { delegate('listenThreads', [cb]); },
    listenThreadMessages: function (threadUid, cb) {
      var unsub = null;
      ensure().then(function (d) { if (d) { try { unsub = d.listenThreadMessages(threadUid, cb); } catch (e) {} } }).catch(function () {});
      return function () { if (unsub) { try { unsub(); } catch (e) {} } };
    },
    adminSendChat: function (uidv, text) { return queuedDelegate('adminSendChat', [uidv, text]); },
    registerEmail: function (email, pw) {
      return ensure().then(function (d) {
        if (!d) { var err = new Error('sdk-unavailable'); err.code = 'sdk-unavailable'; throw err; }
        return d.registerEmail(email, pw);
      });
    },
    loginEmail: function (email, pw) {
      return ensure().then(function (d) {
        if (!d) { var err = new Error('sdk-unavailable'); err.code = 'sdk-unavailable'; throw err; }
        return d.loginEmail(email, pw);
      });
    },
    saveUserProfile: function (uidv, data) { return delegate('saveUserProfile', [uidv, data]); },
    getUserProfile: function (uidv) { return delegate('getUserProfile', [uidv]); },
    updateUserProfile: function (uidv, f) { return delegate('updateUserProfile', [uidv, f]); },
    changePassword: function (np) { return delegate('changePassword', [np]); },
    listenUsers: function (cb) { delegate('listenUsers', [cb]); },
    deleteUserProfile: function (uidv) { return delegate('deleteUserProfile', [uidv]); },
    loadOverrides: function () { return delegate('loadOverrides', []); },
    saveOverride: function (slug, fields) { return delegate('saveOverride', [slug, fields]); },
    deleteOverride: function (slug) { return delegate('deleteOverride', [slug]); },
    listenOverrides: function (cb) { delegate('listenOverrides', [cb]); },
    getDiscountCode: function (code) { return delegate('getDiscountCode', [code]); },
    saveDiscountCode: function (c) { return delegate('saveDiscountCode', [c]); },
    deleteDiscountCode: function (code) { return delegate('deleteDiscountCode', [code]); },
    listenDiscounts: function (cb) { delegate('listenDiscounts', [cb]); },
    getSettings: function () { return delegate('getSettings', []); },
    saveSettings: function (obj) { return delegate('saveSettings', [obj]); },
    listenSettings: function (cb) { delegate('listenSettings', [cb]); },
    saveReview: function (r) { return queuedDelegate('saveReview', [r]); },
    listenReviews: function (cb) { delegate('listenReviews', [cb]); },
    updateReview: function (id, f) { return delegate('updateReview', [id, f]); },
    deleteReview: function (id) { return delegate('deleteReview', [id]); },
    saveCustomProduct: function (p) { return delegate('saveCustomProduct', [p]); },
    deleteCustomProduct: function (slug) { return delegate('deleteCustomProduct', [slug]); },
    listenCustomProducts: function (cb) { delegate('listenCustomProducts', [cb]); },
    subscribeNewsletter: function (v) { return queuedDelegate('subscribeNewsletter', [v]); },
    listenNewsletter: function (cb) { delegate('listenNewsletter', [cb]); },
    deleteNewsletter: function (id) { return delegate('deleteNewsletter', [id]); },
    notifyStock: function (item) { return queuedDelegate('notifyStock', [item]); },
    listenStockNotify: function (cb) { delegate('listenStockNotify', [cb]); },
    deleteStockNotify: function (id) { return delegate('deleteStockNotify', [id]); },
    listenAgents: function (cb) {
      savedListenAgentsCb = cb;
      if (real) { try { real.listenAgents(cb); } catch (e) {} }
      /* Intentionally does NOT load the SDK (same pattern as listenChat). */
    },
    saveAgent: function (a) { return delegate('saveAgent', [a]); },
    deleteAgent: function (id) { return delegate('deleteAgent', [id]); },
    heartbeatAgent: function (id) { return delegate('heartbeatAgent', [id]); },
    deleteThread: function (threadUid) { return delegate('deleteThread', [threadUid]); },
    deleteUserEverywhere: function (uidv) { return delegate('deleteUserEverywhere', [uidv]); },
    pendingQueue: function () { return readQueue().length; },
    pushUserData: function () { return delegate('pushUserData', []); },
    pingCloud: function () { return delegate('pingCloud', []); },
    onCloudError: function (cb) {
      cloudErrCbs.push(cb);
      if (lastCloudErr) { try { cb(lastCloudErr); } catch (e) {} }
    },
    lastError: function () { return lastCloudErr; }
  };

  window.DDB = stub;

  var isPanelPage = !!document.getElementById('admin-panel');
  window.addEventListener('online', function () { ensure().then(function () { flushQueue(); }).catch(function () {}); });
  setInterval(function () { if (real) flushQueue(); }, 30000);
  function scheduleIdle(cb, timeoutMs) {
    if (window.requestIdleCallback) window.requestIdleCallback(cb, { timeout: timeoutMs });
    else setTimeout(cb, Math.min(timeoutMs, 3500));
  }
  if (!isPanelPage) {
    document.addEventListener('click', function (ev) {
      try { if (ev.target.closest && ev.target.closest('#chat-open-btn')) ensure(); } catch (e) {}
    }, true);
    var interacted = false;
    function startOnInteract() { if (!interacted) { interacted = true; ensure().catch(function () {}); } }
    document.addEventListener('pointerdown', startOnInteract, { once: true, passive: true });
    document.addEventListener('touchstart', startOnInteract, { once: true, passive: true });
    window.addEventListener('scroll', startOnInteract, { once: true, passive: true });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && real && interacted) { try { real.pushUserData().catch(function () {}); } catch (e) {} } });
    window.addEventListener('beforeunload', function () { if (real) { try { real.pushUserData().catch(function () {}); } catch (e) {} } });
    ensure().then(function (d) { if (d && d.idleSync) return d.idleSync(); }).catch(function () {});
  } else {
    scheduleIdle(function () { ensure().then(function (d) { if (d && d.idleSync) return d.idleSync(); }).catch(function () {}); }, 2500);
  }
})();
