/* ============================================================================
   emak-api.js — the only place that talks to the Worker. No UI in this file.
   ----------------------------------------------------------------------------
   Reads:  POST /data   {list, includeHidden}
   Writes: POST /api    {list, action, id, fields}
   Auth:   POST /login  {employeeId, password}      POST /logout
   Everything returns data or throws an EmakApiError whose .message is the
   Arabic sentence a screen may show as-is. A screen never invents its own
   message for a server refusal.
   ========================================================================== */
(function (global) {
  'use strict';

  var cfg = {
    base: '',
    build: '',
    token: function () { return ''; },
    onSessionLost: null
  };

  function EmakApiError(code, message, status, detail) {
    var e = new Error(message || code || 'error');
    e.name = 'EmakApiError';
    e.code = code || '';
    e.status = status || 0;
    e.detail = detail || null;
    return e;
  }

  /* One table: server code → the Arabic sentence. Add here, never in a screen. */
  var MESSAGES = {
    bad_json: 'تعذّر إرسال الطلب — حاول مرة أخرى.',
    bad_request: 'الطلب غير مكتمل — راجع الحقول المطلوبة.',
    list_not_found: 'هذه القائمة غير موجودة على السيرفر.',
    graph_401: 'انتهت صلاحية اتصال السيرفر — يُرجى إبلاغ إدارة نظم المعلومات.',
    graph_403: 'السيرفر رفض القراءة من مايكروسوفت — يُرجى إبلاغ إدارة نظم المعلومات.',
    graph_404: 'المصدر غير موجود على مايكروسوفت.',
    graph_429: 'السيرفر مشغول الآن — أعد المحاولة بعد لحظات.',
    graph_503: 'الخدمة غير متاحة الآن — أعد المحاولة بعد لحظات.',
    no_token: 'انتهت الجلسة — سجّل الدخول من جديد.',
    invalid_session: 'انتهت الجلسة — سجّل الدخول من جديد.',
    forbidden: 'ليس لديك صلاحية لهذا الإجراء.',
    not_found: 'العنصر غير موجود — ربما حُذف أو نُقل.',
    bad_credentials: 'بيانات الدخول غير صحيحة.',
    inactive: 'الحساب موقوف — يُرجى مراجعة إدارة نظم المعلومات.',
    account_locked: 'الحساب مقفل مؤقتًا — أعد المحاولة بعد قليل.',
    ip_locked_try_later: 'محاولات كثيرة من هذا الجهاز — أعد المحاولة بعد قليل.',
    session_write_failed: 'تعذّر فتح جلسة — أعد المحاولة.',
    pw_weak: 'كلمة المرور لا تحقق الشرط: ٨ أحرف على الأقل، حرف ورقم ورمز.',
    change_failed: 'تعذّر حفظ كلمة المرور — أعد المحاولة.',
    update_failed: 'تعذّر الحفظ على السيرفر — أعد المحاولة.',
    create_failed: 'تعذّر إنشاء السجل — أعد المحاولة.',
    delete_failed: 'تعذّر الحذف — أعد المحاولة.',
    claim_first: 'استلم التذكرة أولاً ثم غيّر حالتها.',
    out_of_scope: 'هذا العنصر خارج نطاق حسابك.',
    not_your_machine: 'هذه الماكينة ليست مسندة إليك.',
    reading_exists: 'توجد قراءة لهذه الفترة بالفعل.',
    reading_not_required: 'هذه الماكينة لا تحتاج قراءة عدّاد.',
    below_last_reading: 'القراءة أقل من آخر قراءة مسجّلة على هذه الماكينة.',
    unknown_printer: 'الماكينة غير موجودة على السيرفر.',
    incomplete_counters: 'أدخل كل العدّادات المطلوبة لهذه الماكينة.',
    ticket_not_found: 'التذكرة غير موجودة.',
    username_taken: 'رقم الموظف أو اسم المستخدم مستخدم بالفعل.',
    email_domain: 'البريد يجب أن يكون على نطاق الشركة.',
    alt_domain: 'البريد البديل يجب أن يكون على نطاق الشركة.',
    nothing_allowed: 'لا يوجد حقل مسموح لك بتعديله.',
    bad_password: 'كلمة المرور غير صالحة — ٨ أحرف على الأقل.',
    bad_rating: 'التقييم من ١ إلى ٥.',
    offline: 'لا يوجد اتصال بالإنترنت — تحقق من الشبكة.',
    network: 'تعذّر الوصول إلى السيرفر — تحقق من الشبكة.',
    timeout: 'السيرفر لم يستجب — أعد المحاولة.',
    bad_action: 'هذا الإجراء غير معروف للسيرفر.'
  };

  function translate(code, status, detail) {
    if (code && MESSAGES[code]) return MESSAGES[code];
    if (status === 401) return MESSAGES.invalid_session;
    if (status === 403) return MESSAGES.forbidden;
    if (status === 404) return MESSAGES.not_found;
    if (status === 429) return MESSAGES.graph_429;
    if (status >= 500) return 'خطأ في السيرفر — أعد المحاولة، وإن تكرر أبلغ إدارة نظم المعلومات.';
    if (code && /^graph_/.test(code)) return MESSAGES[String(code)] || 'خطأ في الاتصال بمايكروسوفت — أعد المحاولة.';
    return 'تعذّر إتمام العملية — أعد المحاولة.';
  }

  function url(path) {
    var b = String(cfg.base || '').replace(/\/+$/, '');
    return b + path + (cfg.build ? ('?b=' + encodeURIComponent(cfg.build)) : '');
  }

  async function call(path, body, opts) {
    var o = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    var t = String(cfg.token() || '');
    if (t && o.auth !== false) headers.Authorization = 'Bearer ' + t;
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, o.timeoutMs || 25000) : null;
    var res;
    try {
      res = await fetch(url(path), { method: 'POST', cache: 'no-store', headers: headers, body: JSON.stringify(body || {}), signal: ctl ? ctl.signal : undefined });
    } catch (e) {
      throw EmakApiError(e && e.name === 'AbortError' ? 'timeout' : 'network', translate(e && e.name === 'AbortError' ? 'timeout' : 'network'), 0, e);
    } finally {
      if (timer) clearTimeout(timer);
    }
    var j = null;
    try { j = await res.json(); } catch (e2) { j = null; }
    if (!res.ok || (j && j.ok === false)) {
      var code = (j && j.error) || ('http_' + res.status);
      if (res.status === 401 || code === 'invalid_session' || code === 'no_token') {
        if (typeof cfg.onSessionLost === 'function') { try { cfg.onSessionLost(); } catch (e3) {} }
      }
      throw EmakApiError(code, translate(code, res.status, j && j.detail), res.status, j);
    }
    return j || {};
  }

  /* ---- reads ---- */
  async function data(list, opts) {
    var o = opts || {};
    var j = await call('/data', { list: String(list || ''), includeHidden: !!o.includeHidden }, { timeoutMs: o.timeoutMs });
    var rows = Array.isArray(j.rows) ? j.rows : [];
    return rows;
  }

  /* ---- writes ---- */
  async function write(list, action, id, fields) {
    var body = { list: String(list || ''), action: String(action || ''), fields: fields || {} };
    if (id !== undefined && id !== null && id !== '') body.id = String(id);
    return call('/api', body);
  }

  /* ---- auth ---- */
  async function login(employeeId, password, extra) {
    var body = Object.assign({ employeeId: String(employeeId || ''), password: String(password || '') }, extra || {});
    return call('/login', body, { auth: false, timeoutMs: 30000 });
  }
  async function logout() {
    try { return await call('/logout', {}); } catch (e) { return { ok: false }; }
  }

  global.EMAKApi = {
    configure: function (patch) { Object.assign(cfg, patch || {}); return cfg; },
    config: cfg,
    data: data,
    write: write,
    login: login,
    logout: logout,
    translate: translate,
    messages: MESSAGES,
    error: EmakApiError
  };
})(window);
