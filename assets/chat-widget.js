    (function () {
      const USER_KEY = 'dideban_chat_user_v1';
      const MSGS_KEY = 'dideban_chat_messages_v1';
      const openBtn = document.getElementById('chat-open-btn');
      const panel = document.getElementById('chat-panel');
      const closeBtn = document.getElementById('chat-close-btn');
      const startView = document.getElementById('chat-start-view');
      const chatView = document.getElementById('chat-view');
      const messagesEl = document.getElementById('chat-messages');
      const chatForm = document.getElementById('chat-form');
      const chatInput = document.getElementById('chat-input');
      const chatError = document.getElementById('chat-error');
      if (!openBtn || !panel) return;

      const normalizeDigits = (s) => String(s || '')
        .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
        .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
      const loadUser = () => {
        try { return JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); }
        catch (err) { return null; }
      };
      const loadMsgs = () => {
        try { const v = JSON.parse(localStorage.getItem(MSGS_KEY) || '[]'); return Array.isArray(v) ? v : []; }
        catch (err) { return []; }
      };
      const saveMsgs = (msgs) => {
        try { localStorage.setItem(MSGS_KEY, JSON.stringify(msgs)); } catch (err) {}
      };
      let currentUser = loadUser();

      const scrollMsgs = () => { messagesEl.scrollTop = messagesEl.scrollHeight; };
      const appendMsg = (role, text, save, fbId) => {
        const bubble = document.createElement('div');
        bubble.className = role === 'user'
          ? 'self-end max-w-[82%] rounded-2xl rounded-bl-sm bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm font-body text-body-md shadow-sm'
          : 'self-start max-w-[82%] rounded-2xl rounded-br-sm bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface px-gutter-md py-gutter-sm font-body text-body-md shadow-sm';
        bubble.textContent = text;
        messagesEl.appendChild(bubble);
        scrollMsgs();
        if (save) {
          const msgs = loadMsgs();
          msgs.push(fbId ? { role, text, fbId } : { role, text });
          saveMsgs(msgs);
          if (!fbId && window.DDB && window.DDB.sendChatMessage) {
            try { window.DDB.sendChatMessage(role, text); } catch (err) {}
          }
        }
        return bubble;
      };

      const supportReply = (text) => {
        const t = String(text || '');
        if (/قیمت|پکیج|هزینه|چند تومان|چقدر/.test(t)) return 'قیمت پکیج‌های آماده از ۷,۴۵۰,۰۰۰ تومان شروع می‌شود و روی هر پکیج در صفحه اصلی نوشته شده است. دو کالا هم تخفیف ۱۰٪ دارند: دوربین بولت ۵ مگاپیکسل و دستگاه NVR هشت کانال 4K. اگر مدل خاصی مدنظرتان است بفرمایید تا دقیق راهنمایی کنم.';
        if (/نصب|راه‌اندازی|راه اندازی/.test(t)) return 'نصب پکیج‌ها ساده طراحی شده؛ سیم‌ها آماده و فیش‌ها مشخص هستند و راهنمای نصب قدم‌به‌قدم داخل سایت هم هست. اگر وسط نصب سوالی پیش آمد همین‌جا بپرسید، یا با شماره ۰۲۱-۹۱۰۰۴۵۸۰ تماس بگیرید.';
        if (/ارسال|گارانتی|ضمانت/.test(t)) return 'ارسال به سراسر ایران رایگان است و همه کالاها ۲۴ ماه گارانتی تعویض دیده‌بان دارند. سفارش شما پس از ثبت در سبد خرید و تأیید پرداخت، آماده ارسال می‌شود.';
        if (/پرداخت|خرید|ثبت سفارش|سبد/.test(t)) return 'کافی است از صفحه اصلی کالا را به سبد خرید اضافه کنید، در صفحه سبد خرید نام، نام خانوادگی و آدرس را وارد کنید و «تأیید و ادامه برای پرداخت» را بزنید. اگر در هر مرحله گیر کردید همین‌جا راهنمایی‌تان می‌کنم.';
        if (/بولت|دام|وای.?فای|چرخشی|nvr|ضبط/i.test(t)) return 'حتماً. دوربین بولت ۵ مگاپیکسل برای فضای باز (IP67 و دید در شب ۳۰ متر) و دوربین دام برای داخل ساختمان مناسب است و NVR هشت کانال 4K قلب پکیج‌های تحت شبکه است. صفحه هر کالا را باز کنید؛ مشخصات، موجودی انبار و نظرات کاربران آنجا هست.';
        if (/تلفن|تماس|شماره/.test(t)) return 'می‌توانید با پشتیبانی فروش با شماره ۰۲۱-۹۱۰۰۴۵۸۰ تماس بگیرید. اینجا در چت هم در خدمتم!';
        return 'ممنون از پیام‌تان. سوالتان را دریافت کردم و کارشناس پشتیبانی به‌زودی پاسخ دقیق می‌دهد. اگر سوال‌تان درباره قیمت، نصب، ارسال یا مدل خاصی از دوربین‌هاست بنویسید تا سریع‌تر راهنمایی کنم.';
      };

      let pendingBot = null;
      const clearPendingBot = () => {
        if (!pendingBot) return;
        clearTimeout(pendingBot.timer);
        if (pendingBot.typingEl) pendingBot.typingEl.remove();
        pendingBot = null;
      };
      const sendUserText = (text) => {
        const clean = String(text || '').trim();
        if (!clean) return;
        appendMsg('user', clean, true);
        /* Delayed auto-reply: the bot waits 60 seconds after the customer's
           message. If a human support agent replies within this window,
           the automatic reply is cancelled and never sent. */
        clearPendingBot();
        const supportBase = countSupportMsgs();
        const typing = appendMsg('support', 'کارشناس پشتیبانی به‌زودی پاسخ می‌دهد…', false);
        typing.classList.add('animate-pulse');
        const timer = setTimeout(() => {
          if (!pendingBot || pendingBot.timer !== timer) return;
          pendingBot = null;
          typing.remove();
          appendMsg('support', supportReply(clean), true);
        }, 60000);
        pendingBot = { timer, typingEl: typing, text: clean, supportBase };
      };

      const showChatView = (withWelcome) => {
        startView.hidden = true;
        chatView.hidden = false;
        chatView.classList.add('flex');
        if (withWelcome && currentUser) {
          appendMsg('support', 'سلام ' + currentUser.name + ' عزیز، به پشتیبانی آنلاین دیده‌بان خوش آمدید. چطور می‌توانم کمکتان کنم؟', true);
        }
        if (chatInput) chatInput.focus();
      };

      /* Restore previous conversation if user already connected this session */
      if (currentUser) {
        const saved = loadMsgs();
        saved.forEach((m) => appendMsg(m.role, m.text, false));
      }

      /* Live sync: admin panel replies appear instantly in this chat (same browser, other tabs) */
      const renderAllStored = () => {
        messagesEl.innerHTML = '';
        loadMsgs().forEach((m) => appendMsg(m.role, m.text, false));
        if (pendingBot && pendingBot.typingEl && !pendingBot.typingEl.isConnected) messagesEl.appendChild(pendingBot.typingEl);
      };
      const countSupportMsgs = () => loadMsgs().filter((m) => m.role !== 'user').length;
      let seenSupportCount = countSupportMsgs();
      const ensureChatBadge = () => {
        let badge = document.getElementById('chat-unread-badge');
        if (!badge && openBtn) {
          badge = document.createElement('span');
          badge.id = 'chat-unread-badge';
          badge.className = 'absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-light-primary text-white text-xs font-bold flex items-center justify-center shadow';
          badge.setAttribute('aria-hidden', 'true');
          badge.style.display = 'none';
          openBtn.appendChild(badge);
        }
        return badge;
      };
      const syncChatBadge = () => {
        const badge = ensureChatBadge();
        if (!badge) return;
        const panelOpen = panel && !panel.hidden;
        if (panelOpen) seenSupportCount = countSupportMsgs();
        const unread = Math.max(0, countSupportMsgs() - seenSupportCount);
        badge.style.display = unread > 0 ? '' : 'none';
        if (unread > 0) badge.textContent = String(unread).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
      };
      window.addEventListener('storage', (ev) => {
        if (ev.key !== MSGS_KEY) return;
        renderAllStored();
        syncChatBadge();
        if (pendingBot && countSupportMsgs() > pendingBot.supportBase) clearPendingBot();
      });
      openBtn.addEventListener('click', () => { setTimeout(syncChatBadge, 0); });
      syncChatBadge();

      /* Cloud chat sync (Firestore): admin replies from any device appear here live */
      const startFbChat = () => {
        if (!window.DDB || !window.DDB.listenChat) return;
        window.DDB.listenChat((docs) => {
          const msgs = loadMsgs();
          const have = new Set(msgs.filter((m) => m.fbId).map((m) => m.fbId));
          let changed = false;
          let humanNew = false;
          (docs || []).forEach((d) => {
            if (!d.id || have.has(d.id)) return;
            const role = d.role || 'support';
            const text = d.text || '';
            const localIdx = msgs.findIndex((m) => !m.fbId && m.role === role && m.text === text);
            if (localIdx >= 0) { msgs[localIdx].fbId = d.id; }
            else { msgs.push({ role: role, text: text, fbId: d.id }); if (role === 'support') humanNew = true; }
            have.add(d.id);
            changed = true;
          });
          if (changed) { saveMsgs(msgs); renderAllStored(); syncChatBadge(); }
          if (humanNew) clearPendingBot();
        });
      };
      if (document.readyState === 'complete') startFbChat();
      else window.addEventListener('load', startFbChat);
      /* Agent presence: online support agents + their photos in the chat header */
      const presenceTextEl = document.getElementById('chat-presence');
      const presenceAvatarsEl = document.getElementById('chat-presence-avatars');
      const PRESENCE_ONLINE_MS = 90000;
      const AGENT_COLORS = ['#1a73e8', '#7b1fa2', '#00897b', '#e65100', '#ad1457', '#2e7d32', '#4527a0', '#00796b'];
      const agentColor = (key) => {
        let h = 0; const s = String(key || '?');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return AGENT_COLORS[h % AGENT_COLORS.length];
      };
      const faNum = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
      const isAgentOnline = (a) => !!(a && a.lastSeen && (Date.now() - Number(a.lastSeen)) < PRESENCE_ONLINE_MS);
      let agentsCache = null;
      const makeAgentAvatar = (a, online) => {
        const wrap = document.createElement('span');
        wrap.className = 'relative inline-flex shrink-0';
        wrap.title = a.name || '';
        const face = document.createElement('span');
        face.className = 'w-8 h-8 rounded-full border-2 border-white shadow-sm flex items-center justify-center overflow-hidden text-white font-bold text-sm';
        face.style.background = agentColor(a.id || a.name);
        const initial = String(a.name || '؟').trim().charAt(0) || '؟';
        const setInitial = () => { face.textContent = initial; };
        if (a.photo) {
          const img = document.createElement('img');
          img.src = a.photo;
          img.alt = a.name || '';
          img.className = 'w-full h-full object-cover';
          img.addEventListener('error', setInitial);
          face.appendChild(img);
        } else setInitial();
        wrap.appendChild(face);
        const dot = document.createElement('span');
        dot.className = 'absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border border-white ' + (online ? 'bg-green-500' : 'bg-gray-400');
        wrap.appendChild(dot);
        return wrap;
      };
      const renderPresence = () => {
        if (!presenceTextEl || !presenceAvatarsEl || !agentsCache) return;
        const list = agentsCache.filter((a) => a && a.name);
        const online = list.filter(isAgentOnline);
        const ordered = online.concat(list.filter((a) => !isAgentOnline(a)));
        presenceAvatarsEl.innerHTML = '';
        ordered.slice(0, 3).forEach((a, i) => {
          const av = makeAgentAvatar(a, isAgentOnline(a));
          if (i > 0) av.style.marginInlineStart = '-8px';
          av.style.zIndex = String(10 - i);
          presenceAvatarsEl.appendChild(av);
        });
        if (ordered.length > 3) {
          const more = document.createElement('span');
          more.className = 'w-8 h-8 rounded-full border-2 border-white shadow-sm bg-light-primary-container text-light-primary flex items-center justify-center text-xs font-bold shrink-0';
          more.style.marginInlineStart = '-8px';
          more.textContent = '+' + faNum(ordered.length - 3);
          presenceAvatarsEl.appendChild(more);
        }
        if (!list.length) presenceTextEl.textContent = 'کارشناسان دیده‌بان آنلاین هستند';
        else if (online.length) presenceTextEl.textContent = faNum(online.length) + ' پشتیبان آنلاین';
        else presenceTextEl.textContent = 'در حال حاضر پشتیبانی آنلاین نیست';
      };
      let presenceStarted = false;
      const startPresence = () => {
        if (presenceStarted || !window.DDB || !window.DDB.listenAgents) return;
        presenceStarted = true;
        try {
          window.DDB.listenAgents((docs) => { agentsCache = Array.isArray(docs) ? docs : []; renderPresence(); });
        } catch (err) {}
        setInterval(renderPresence, 30000);
      };
      if (document.readyState === 'complete') startPresence();
      else window.addEventListener('load', startPresence);
      openBtn.addEventListener('click', startPresence);


      openBtn.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) {
          if (currentUser) {
            const hasMsgs = loadMsgs().length > 0;
            showChatView(false);
            if (!hasMsgs && currentUser) appendMsg('support', 'سلام ' + currentUser.name + ' عزیز، به پشتیبانی آنلاین دیده‌بان خوش آمدید. چطور می‌توانم کمکتان کنم؟', true);
          } else {
            const nameInput = document.getElementById('chat-name');
            if (nameInput) nameInput.focus();
          }
        }
      });
      closeBtn.addEventListener('click', () => { panel.hidden = true; });

      const showChatError = (msg) => {
        chatError.textContent = msg;
        chatError.hidden = !msg;
      };

      document.getElementById('chat-connect-btn').addEventListener('click', () => {
        const name = document.getElementById('chat-name').value.trim();
        let phone = normalizeDigits(document.getElementById('chat-phone').value).replace(/[\s-]/g, '');
        if (phone.indexOf('+98') === 0) phone = '0' + phone.slice(3);
        else if (phone.indexOf('0098') === 0) phone = '0' + phone.slice(4);
        if (name.length < 2) { showChatError('لطفاً اسم خود را وارد کنید.'); return; }
        if (!/^09\d{9}$/.test(phone)) { showChatError('لطفاً یک شماره موبایل معتبر ۱۱ رقمی وارد کنید (مثل ۰۹۱۲۳۴۵۶۷۸۹).'); return; }
        showChatError('');
        currentUser = { name, phone };
        try { sessionStorage.setItem(USER_KEY, JSON.stringify(currentUser)); } catch (err) {}
        const isFirst = loadMsgs().length === 0;
        showChatView(isFirst);
      });

      chatForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const text = chatInput.value;
        chatInput.value = '';
        sendUserText(text);
      });
      document.querySelectorAll('.chat-quick').forEach((chip) => {
        chip.addEventListener('click', () => sendUserText(chip.getAttribute('data-q')));
      });
    })();
  
