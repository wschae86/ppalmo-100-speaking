/* 빨모쌤의 영어회화 기초표현 100 · 말하기 연습 */
(function () {
  'use strict';

  var DATA = window.PPALMO_DATA;
  var DAYS = DATA.days;
  var LS_KEY = 'ppalmo100.state.v1';
  var UNDO_MAX = 20;
  var BACKUP_APP = 'ppalmo-100-speaking';
  var BACKUP_VERSION = 1;
  var BACKUP_MAX_BYTES = 5 * 1024 * 1024;

  /* ---------------- state ---------------- */
  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          s.customEn = s.customEn || {};
          s.studyLogs = s.studyLogs || {};
          s.review = s.review || {};
          s.undo = normalizeUndo(s.undo);
          return s;
        }
      }
    } catch (e) {}
    return { customEn: {}, studyLogs: {}, review: {}, undo: [], lastDay: null, schema: 2 };
  }
  function normalizeUndo(a) {
    if (!Array.isArray(a)) return [];
    var out = [];
    a.forEach(function (e) {
      if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id) return;
      out.push({ id: e.id, prev: (e.prev && typeof e.prev === 'object') ? e.prev : null, at: +e.at || 0 });
    });
    return out.slice(-UNDO_MAX);
  }
  var state = loadState();
  var saveStateSoon = (function () {
    var t = null;
    return function () {
      if (t) clearTimeout(t);
      t = setTimeout(function () {
        try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
      }, 60);
    };
  })();
  function saveStateNow() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function speakText(text, btn) {
    text = String(text || '').trim();
    if (!text || !('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') return;
    var synth = window.speechSynthesis;
    try { synth.cancel(); } catch (e) {}
    var utter = new window.SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.95;
    var voices = synth.getVoices ? synth.getVoices() : [];
    var voice = voices.filter(function (v) { return /^en[-_]US/i.test(v.lang || ''); })[0] ||
      voices.filter(function (v) { return /^en/i.test(v.lang || ''); })[0];
    if (voice) utter.voice = voice;
    if (btn) btn.classList.add('speaking');
    utter.onend = utter.onerror = function () { if (btn) btn.classList.remove('speaking'); };
    synth.speak(utter);
  }

  var ITEM_MAP = {};
  DAYS.forEach(function (day) {
    day.sections.forEach(function (sec, si) {
      sec.subs.forEach(function (sub, bi) {
        sub.items.forEach(function (it, ii) {
          var id = day.day + '-' + si + '-' + bi + '-' + ii;
          var badge;
          if (sec.type === '대화문') badge = { kind: 'sp', text: it.sp || '·' };
          else if (sec.type === 'DRILL IT') badge = { kind: 'num', text: String(ii + 1) };
          else badge = { kind: 'dot', text: '•' };
          ITEM_MAP[id] = { id: id, day: day.day, si: si, bi: bi, ii: ii, sec: sec, sub: sub, item: it, badge: badge };
        });
      });
    });
  });

  /* ---------------- 한국 시간(Asia/Seoul) 날짜 · 복습 스케줄 ---------------- */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function seoulParts(ms) {
    // KST(UTC+9)는 서머타임이 없어 UTC+9로 고정해 계산한다.
    var d = new Date((ms == null ? Date.now() : ms) + 9 * 3600 * 1000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }
  function ymdFromMs(ms) {
    var p = seoulParts(ms);
    return p.y + '-' + pad2(p.m) + '-' + pad2(p.d);
  }
  function todayStr() { return ymdFromMs(Date.now()); }
  function parseYmd(s) {
    var p = String(s || '').split('-');
    if (p.length !== 3) return NaN;
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }
  function addDays(ymd, days) {
    var t = parseYmd(ymd);
    if (isNaN(t)) return ymd;
    var d = new Date(t + days * 86400000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function mdLabel(ymd) {
    var p = String(ymd || '').split('-');
    return p.length === 3 ? (parseInt(p[1], 10) + '/' + parseInt(p[2], 10)) : '';
  }
  function gapForStreak(streak) {
    // ⚡ 바로 연속 성공 횟수: 1→+1일, 2→+3일, 3→+7일, 4→+14일, 5 이상→+30일
    if (streak >= 5) return 30;
    if (streak === 4) return 14;
    if (streak === 3) return 7;
    if (streak === 2) return 3;
    return 1;
  }

  /* ---------------- 누적 복습 기록 (state.review) ---------------- */
  // state.review[id] = { totalCount, streak, recalledCount, fuzzyCount, stuckCount,
  //                      status: 'recalled'|'fuzzy'|'stuck'|'', lastReviewed, nextReview }
  function emptyReview() {
    return { totalCount: 0, streak: 0, recalledCount: 0, fuzzyCount: 0, stuckCount: 0, status: '', lastReviewed: '', nextReview: '' };
  }
  function normalizeReview(r) {
    var o = emptyReview();
    if (r && typeof r === 'object') {
      ['totalCount', 'streak', 'recalledCount', 'fuzzyCount', 'stuckCount'].forEach(function (k) {
        o[k] = Math.max(0, parseInt(r[k], 10) || 0);
      });
      o.status = (r.status === 'recalled' || r.status === 'fuzzy' || r.status === 'stuck') ? r.status : '';
      o.lastReviewed = /^\d{4}-\d{2}-\d{2}$/.test(r.lastReviewed || '') ? r.lastReviewed : '';
      o.nextReview = /^\d{4}-\d{2}-\d{2}$/.test(r.nextReview || '') ? r.nextReview : '';
    }
    return o;
  }
  function migrateState(s) {
    var changed = false;
    var review = {};
    if (s.review && typeof s.review === 'object') {
      Object.keys(s.review).forEach(function (id) { review[id] = normalizeReview(s.review[id]); });
    }
    if (s.schema !== 2) {
      // v1 data: state.spoken[id] = {n, last}, state.recall[id] = 'ok' | 'stuck'
      // (and tolerant aliases spokenCount / memoryState if present)
      var today = todayStr();
      function normId(rawId) {
        var info = ITEM_MAP[rawId];
        if (info && info.sec && info.sec.type === '대화문') return info.day + '-talk';
        return rawId;
      }
      function isUnitId(id) {
        if (isTalkUnit(id)) { var n = parseInt(id, 10); return n >= 1 && n <= DAYS.length; }
        return !!ITEM_MAP[id];
      }
      function ensure(id) {
        if (!review[id]) review[id] = emptyReview();
        return review[id];
      }
      function addSpoken(rawId, n, lastYmd) {
        n = parseInt(n, 10) || 0;
        if (n <= 0) return;
        var id = normId(rawId);
        if (!isUnitId(id)) return;
        var r = ensure(id);
        r.totalCount += n;
        r.recalledCount += n;
        if (n > r.streak) r.streak = n;
        if (lastYmd && (!r.lastReviewed || lastYmd > r.lastReviewed)) r.lastReviewed = lastYmd;
        if (!r.status) r.status = 'recalled';
        changed = true;
      }
      function addRecall(rawId, v) {
        var id = normId(rawId);
        if (!isUnitId(id)) return;
        var r = ensure(id);
        if (v === 'stuck') {
          r.stuckCount += 1;
          r.totalCount += 1;
          r.status = 'stuck';
          r.streak = 0;
          if (!r.lastReviewed) r.lastReviewed = today;
          if (!r.nextReview || r.nextReview > today) r.nextReview = today;
        } else if (v === 'ok' || v === 'recalled') {
          r.recalledCount += 1;
          r.totalCount += 1;
          r.streak += 1;
          r.status = 'recalled';
          if (!r.lastReviewed) r.lastReviewed = today;
          r.nextReview = addDays(r.lastReviewed, gapForStreak(r.streak));
        } else if (v === 'fuzzy') {
          r.fuzzyCount += 1;
          r.totalCount += 1;
          r.status = 'fuzzy';
          if (!r.lastReviewed) r.lastReviewed = today;
          r.nextReview = addDays(r.lastReviewed, 1);
        }
        changed = true;
      }
      var oldSpoken = s.spoken && typeof s.spoken === 'object' ? s.spoken : {};
      Object.keys(oldSpoken).forEach(function (rawId) {
        var x = oldSpoken[rawId];
        var n = x && typeof x === 'object' ? (x.n != null ? x.n : x.count) : x;
        var last = x && typeof x === 'object' && x.last ? ymdFromMs(x.last) : '';
        addSpoken(rawId, n, last);
      });
      if (s.spokenCount && typeof s.spokenCount === 'object') {
        Object.keys(s.spokenCount).forEach(function (rawId) { addSpoken(rawId, s.spokenCount[rawId], ''); });
      }
      var oldRecall = s.recall && typeof s.recall === 'object' ? s.recall : {};
      Object.keys(oldRecall).forEach(function (rawId) { addRecall(rawId, oldRecall[rawId]); });
      if (s.memoryState && typeof s.memoryState === 'object') {
        Object.keys(s.memoryState).forEach(function (rawId) {
          var x = s.memoryState[rawId];
          if (typeof x === 'string') { addRecall(rawId, x); return; }
          if (!x || typeof x !== 'object') return;
          var id = normId(rawId);
          if (!isUnitId(id)) return;
          var cur = ensure(id);
          if (cur.totalCount > 0) return;
          var nr = normalizeReview(x);
          if (nr.totalCount > 0) { review[id] = nr; changed = true; }
        });
      }
      // fill missing dates for migrated 'recalled' entries
      Object.keys(review).forEach(function (id) {
        var r = review[id];
        if (r.totalCount > 0 && r.status === 'recalled') {
          if (r.streak < 1) r.streak = 1;
          if (r.recalledCount < 1) r.recalledCount = r.totalCount;
          if (!r.lastReviewed) r.lastReviewed = today;
          if (!r.nextReview) r.nextReview = addDays(r.lastReviewed, gapForStreak(r.streak));
        } else if (r.totalCount > 0 && r.status === 'fuzzy') {
          if (!r.lastReviewed) r.lastReviewed = today;
          if (!r.nextReview) r.nextReview = addDays(r.lastReviewed, 1);
        } else if (r.totalCount > 0 && !r.status) {
          r.status = 'recalled';
          if (r.streak < 1) r.streak = 1;
          if (r.recalledCount < 1) r.recalledCount = r.totalCount;
          if (!r.lastReviewed) r.lastReviewed = today;
          if (!r.nextReview) r.nextReview = addDays(r.lastReviewed, gapForStreak(r.streak));
        }
      });
      delete s.spoken;
      delete s.recall;
      delete s.spokenCount;
      delete s.memoryState;
      s.schema = 2;
      changed = true;
    }
    s.review = review;
    if (changed) { try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch (e) {} }
    return s;
  }
  migrateState(state);

  // A 대화문 section is ONE study unit (id: `${dayNo}-talk`); DRILL IT / GO FURTHER
  // items stay one unit each (id: `${dayNo}-${si}-${bi}-${ii}`).
  function isTalkUnit(id) { return /-talk$/.test(String(id)); }
  function talkLineIds(dayNo, si) {
    var out = [];
    var day = DAYS[dayNo - 1];
    var sec = day && day.sections[si];
    if (!sec) return out;
    sec.subs.forEach(function (sub, bi) {
      sub.items.forEach(function (it, ii) { out.push(dayNo + '-' + si + '-' + bi + '-' + ii); });
    });
    return out;
  }
  function unitDone(id) {
    var r = state.review[id];
    return !!(r && r.totalCount > 0);
  }
  function dayIds(dayNo) {
    var out = [];
    var day = DAYS[dayNo - 1];
    if (!day) return out;
    day.sections.forEach(function (sec, si) {
      if (sec.type === '대화문') { out.push(dayNo + '-talk'); return; }
      sec.subs.forEach(function (sub, bi) {
        sub.items.forEach(function (it, ii) { out.push(dayNo + '-' + si + '-' + bi + '-' + ii); });
      });
    });
    return out;
  }
  function dayCounts(dayNo) {
    var ids = dayIds(dayNo), done = 0;
    ids.forEach(function (id) { if (unitDone(id)) done++; });
    return { done: done, total: ids.length };
  }
  function overallCounts() {
    var done = 0, total = 0;
    DAYS.forEach(function (day) {
      dayIds(day.day).forEach(function (id) { total++; if (unitDone(id)) done++; });
    });
    return { done: done, total: total };
  }

  /* ---------------- study logs (Day-level 공부 기록) ---------------- */
  // state.studyLogs[dayNo] = ['2026-12-19', ...] — one entry per "+1" tap, KST date
  function studyDateLabel(s) {
    var p = String(s || '').split('-');
    return p.length === 3 ? p[1] + '.' + p[2] : String(s || '');
  }
  function studyCount(dayNo) {
    var a = state.studyLogs[dayNo];
    return a ? a.length : 0;
  }
  function studyLast(dayNo) {
    var a = state.studyLogs[dayNo];
    return a && a.length ? a[a.length - 1] : '';
  }
  function studyStats() {
    var days = 0, total = 0;
    Object.keys(state.studyLogs).forEach(function (k) {
      var n = (state.studyLogs[k] || []).length;
      if (n > 0) { days++; total += n; }
    });
    return { days: days, total: total };
  }
  function addStudyToday(dayNo) {
    if (!state.studyLogs[dayNo]) state.studyLogs[dayNo] = [];
    state.studyLogs[dayNo].push(todayStr());
    saveStateNow();
    updateDayStudyUI(dayNo);
    var btn = document.getElementById('dayStudyBtn');
    if (btn) {
      btn.classList.add('just');
      setTimeout(function () { btn.classList.remove('just'); }, 600);
    }
  }
  function removeStudyAt(dayNo, idx) {
    var arr = state.studyLogs[dayNo];
    if (!arr || idx < 0 || idx >= arr.length) return;
    arr.splice(idx, 1);
    if (!arr.length) delete state.studyLogs[dayNo];
    saveStateNow();
    updateDayStudyUI(dayNo);
  }
  function studyChipsHtml(dayNo) {
    var arr = state.studyLogs[dayNo] || [];
    if (!arr.length) return '<span class="study-empty">아직 공부 기록이 없어요. 오늘 공부했다면 위 버튼을 눌러 +1 해 두세요.</span>';
    var h = '';
    for (var i = 0; i < arr.length; i++) {
      h += '<button type="button" class="study-chip" data-idx="' + i + '" title="' + esc(arr[i]) + ' · 누르면 지울 수 있어요" aria-label="' + esc(arr[i]) + ' 공부 기록 지우기">' +
        esc(studyDateLabel(arr[i])) + '<span class="x">×</span></button>';
    }
    return h;
  }
  function bindStudyChips(dayNo, root) {
    $all('.study-chip', root).forEach(function (ch) {
      var idx = +ch.getAttribute('data-idx');
      ch.addEventListener('click', function () {
        var arr = state.studyLogs[dayNo] || [];
        var d = arr[idx] ? studyDateLabel(arr[idx]) : '';
        if (!window.confirm(d + ' 공부 기록을 지울까요?')) return;
        removeStudyAt(dayNo, idx);
      });
    });
  }
  function updateDayStudyUI(dayNo) {
    var box = document.getElementById('dayStudyBox');
    if (!box || +box.getAttribute('data-day') !== dayNo) return;
    var cnt = document.getElementById('dayStudyCount');
    if (cnt) cnt.textContent = studyCount(dayNo) + '회';
    var chips = document.getElementById('dayStudyChips');
    if (chips) {
      chips.innerHTML = studyChipsHtml(dayNo);
      bindStudyChips(dayNo, chips);
    }
  }

  function getLineTarget(lineId) {
    var c = state.customEn[lineId];
    if (c && c.trim()) return { text: c.trim(), custom: true };
    var info = ITEM_MAP[lineId];
    var it = info && info.item;
    if (it && it.en && it.en.trim()) return { text: it.en.trim(), custom: false };
    return null;
  }
  function talkTargets(id) {
    var dayNo = parseInt(id, 10);
    var out = [];
    talkLineIds(dayNo, 0).forEach(function (lid) {
      var t = getLineTarget(lid);
      if (t) out.push(t);
    });
    return out;
  }
  function getTarget(id) {
    if (isTalkUnit(id)) {
      var parts = talkTargets(id);
      if (!parts.length) return null;
      return {
        text: parts.map(function (p) { return p.text; }).join(' '),
        custom: parts.some(function (p) { return p.custom; })
      };
    }
    return getLineTarget(id);
  }

  /* ---------------- cards UI · 3버튼 누적 복습 (⚡ 바로 / 😅 애매 / 🤔 막힘) ---------------- */
  function reviewButtonsHtml(id) {
    var r = state.review[id];
    var st = r && r.totalCount > 0 ? r.status : '';
    function btn(kind, cls, label) {
      var on = st === kind;
      return '<button class="act rv rv-' + cls + (on ? ' on' : '') + '" type="button" data-rv="' + kind + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
    }
    return btn('recalled', 'recalled', '⚡ 바로') + btn('fuzzy', 'fuzzy', '😅 애매') + btn('stuck', 'stuck', '🤔 막힘');
  }
  function reviewSummaryText(r) {
    return '총 ' + r.totalCount + '회 (⚡' + r.recalledCount + ' · 😅' + r.fuzzyCount + ' · 🤔' + r.stuckCount + ') · 최근 ' + mdLabel(r.lastReviewed) + ' · 다음 ' + mdLabel(r.nextReview);
  }
  function reviewInfoInnerHtml(id, r) {
    return '<span class="review-text">' + esc(reviewSummaryText(r)) + '</span>' +
      (hasUndo(id) ? '<button type="button" class="undo-btn" data-undo-id="' + esc(id) + '" aria-label="직전 기록으로 되돌리기">↩️ 되돌리기</button>' : '');
  }
  function bindUndoButtons(root, fallbackId) {
    $all('.undo-btn', root).forEach(function (ub) {
      ub.addEventListener('click', function (ev) {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        var uid = ub.getAttribute('data-undo-id') || fallbackId;
        if (uid && undoReview(uid)) {
          hideToast();
          refreshAfterReviewChange(uid);
          showToast('↩️ 되돌렸어요', null, 1800);
        }
      });
    });
  }

  /* ---------------- 하단 되돌리기 토스트 ---------------- */
  var toastEl = null, toastTimer = null, toastUndoId = null;
  var KIND_DONE_LABEL = { recalled: '⚡ 바로 기록됨', fuzzy: '😅 애매 기록됨', stuck: '🤔 막힘 기록됨' };
  function itemShortLabel(id) {
    var dayNo = idDayNo(id);
    var dd = 'DAY ' + String(dayNo).padStart(3, '0');
    if (isTalkUnit(id)) return dd + ' · 💬 대화문';
    var day = DAYS[dayNo - 1], n = 0, found = 0;
    if (day) {
      day.sections.forEach(function (sec, si) {
        if (sec.type === '대화문') return;
        sec.subs.forEach(function (sub, bi) {
          sub.items.forEach(function (it, ii) {
            n++;
            if (dayNo + '-' + si + '-' + bi + '-' + ii === id) found = n;
          });
        });
      });
    }
    return dd + ' #' + (found || 1);
  }
  function ensureToast() {
    if (toastEl) return toastEl;
    toastEl = document.createElement('div');
    toastEl.id = 'undoToast';
    toastEl.className = 'undo-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.innerHTML = '<span class="toast-msg"></span>' +
      '<button type="button" class="toast-undo" hidden>↩️ 되돌리기</button>';
    document.body.appendChild(toastEl);
    toastEl.querySelector('.toast-undo').addEventListener('click', function () {
      var uid = toastUndoId;
      if (!uid) return;
      hideToast();
      if (undoReview(uid)) {
        refreshAfterReviewChange(uid);
        showToast('↩️ 되돌렸어요', null, 1800);
      }
    });
    return toastEl;
  }
  function showToast(msg, undoId, ms) {
    var el = ensureToast();
    el.querySelector('.toast-msg').textContent = msg;
    var btn = el.querySelector('.toast-undo');
    toastUndoId = undoId || null;
    btn.hidden = !undoId;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { hideToast(); }, ms || 4500);
  }
  function hideToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    toastUndoId = null;
    if (toastEl) toastEl.classList.remove('show');
  }
  function showUndoToast(id, kind) {
    showToast(itemShortLabel(id) + ' · ' + (KIND_DONE_LABEL[kind] || '기록됨'), id, 4500);
  }
  /* ---------------- 실수 클릭 되돌리기 (Undo 스택) ---------------- */
  // state.undo = [{ id, prev: review snapshot | null, at }] — 최근 UNDO_MAX건
  function pushUndo(id) {
    if (!Array.isArray(state.undo)) state.undo = [];
    var prev = state.review[id] ? normalizeReview(state.review[id]) : null;
    state.undo.push({ id: id, prev: prev, at: Date.now() });
    if (state.undo.length > UNDO_MAX) state.undo = state.undo.slice(-UNDO_MAX);
  }
  function hasUndo(id) {
    var a = state.undo || [];
    for (var i = a.length - 1; i >= 0; i--) if (a[i].id === id) return true;
    return false;
  }
  function undoReview(id) {
    var a = state.undo || [];
    for (var i = a.length - 1; i >= 0; i--) {
      if (a[i].id === id) {
        var entry = a.splice(i, 1)[0];
        if (entry.prev) state.review[id] = normalizeReview(entry.prev);
        else delete state.review[id];
        saveStateNow();
        return true;
      }
    }
    return false;
  }

  function applyReview(id, kind, dayOverride) {
    if (kind !== 'recalled' && kind !== 'fuzzy' && kind !== 'stuck') return null;
    var today = dayOverride || todayStr();
    pushUndo(id);
    var r = state.review[id] ? normalizeReview(state.review[id]) : emptyReview();
    r.totalCount += 1;
    r.lastReviewed = today;
    if (kind === 'recalled') {
      r.streak += 1;
      r.recalledCount += 1;
      r.status = 'recalled';
      r.nextReview = addDays(today, gapForStreak(r.streak));
    } else if (kind === 'fuzzy') {
      // 😅 애매: 연속 성공 횟수(streak)는 유지하고 내일 다시 봅니다.
      r.fuzzyCount += 1;
      r.status = 'fuzzy';
      r.nextReview = addDays(today, 1);
    } else if (kind === 'stuck') {
      // 🤔 막힘: 연속 성공 횟수를 0으로 리셋하고 내일 다시 봅니다.
      r.streak = 0;
      r.stuckCount += 1;
      r.status = 'stuck';
      r.nextReview = addDays(today, 1);
    }
    state.review[id] = r;
    saveStateNow();
    return r;
  }
  function updateCardReviewUI(id, card) {
    var r = state.review[id];
    var on = !!(r && r.totalCount > 0);
    var st = on ? r.status : '';
    $all('.rv', card).forEach(function (b) {
      var sel = b.getAttribute('data-rv') === st;
      b.classList.toggle('on', sel);
      b.setAttribute('aria-pressed', sel ? 'true' : 'false');
    });
    card.classList.toggle('spoken', on);
    var info = $('.review-info', card);
    if (on) {
      if (!info) {
        info = document.createElement('div');
        info.className = 'review-info';
        var actions = $('.actions', card);
        if (actions && actions.parentNode) actions.parentNode.insertBefore(info, actions.nextSibling);
      }
      info.innerHTML = reviewInfoInnerHtml(id, r);
      info.setAttribute('data-status', st || '');
      bindUndoButtons(info, id);
    } else if (info) {
      info.remove();
    }
  }
  function refreshAfterReviewChange(id) {
    var card = document.getElementById('card-' + id);
    if (card) updateCardReviewUI(id, card);
    var dayNo = idDayNo(id);
    if (dayNo) updateDayProgressUI(dayNo);
    updateOverallProgressUI();
    updateTodayList();
    updateStuckList();
    updateDayList();
  }
  function revealCardAnswer(id, card) {
    if (!card) return;
    if (card.classList.contains('talk-card')) {
      if (!allTalkRevealed(card)) toggleAllTalkAnswers(card);
      return;
    }
    var rb = $('.reveal-btn', card);
    if (rb && rb.getAttribute('aria-pressed') !== 'true') toggleReveal(id, card);
  }
  function handleReviewAction(id, kind, card) {
    var r = applyReview(id, kind);
    if (!r) return;
    if (card) {
      updateCardReviewUI(id, card);
      if (kind !== 'recalled') revealCardAnswer(id, card);
      var dayNo = idDayNo(id);
      if (dayNo) updateDayProgressUI(dayNo);
    }
    updateOverallProgressUI();
    showUndoToast(id, kind);
  }
  function bindReviewButtons(card, id) {
    $all('.rv', card).forEach(function (b) {
      b.addEventListener('click', function () {
        handleReviewAction(id, b.getAttribute('data-rv'), card);
        b.classList.remove('just');
        void b.offsetWidth;
        b.classList.add('just');
        setTimeout(function () { b.classList.remove('just'); }, 600);
      });
    });
  }

  function updateOverallProgressUI() {
    var el = document.getElementById('overallProgText');
    if (!el) return;
    var o = overallCounts();
    el.textContent = o.done.toLocaleString() + ' / ' + o.total.toLocaleString() + ' 항목';
    var bar = document.getElementById('overallProgBar');
    if (bar) bar.style.width = (o.total ? Math.round(100 * o.done / o.total) : 0) + '%';
  }

  function updateDayProgressUI(dayNo) {
    var el = document.getElementById('dayProgText');
    if (!el || !el.dataset.day || +el.dataset.day !== dayNo) return;
    var c = dayCounts(dayNo);
    el.textContent = c.done + ' / ' + c.total + ' 완료';
    var bar = document.getElementById('dayProgBar');
    if (bar) bar.style.width = (c.total ? Math.round(100 * c.done / c.total) : 0) + '%';
  }

  function renderAnswerText(id, card) {
    var t = getTarget(id);
    var textEl = $('.answer-text', card);
    var tagEl = $('.answer-tag', card);
    var noteEl = $('.answer-note', card);
    var resetBtn = $('.reset-btn', card);
    var speakBtn = $('.speak-answer-btn', card);
    if (t) {
      textEl.textContent = t.text;
      textEl.classList.remove('empty');
      tagEl.textContent = t.custom ? '내 정답 문장' : '책 정답';
      noteEl.textContent = t.custom ? '직접 적은 문장이에요' : '';
      resetBtn.hidden = !t.custom;
      resetBtn.style.display = t.custom ? '' : 'none';
    } else {
      textEl.textContent = '아직 정답 문장이 없어요. ✏️ 버튼을 눌러 직접 적어 보세요.';
      textEl.classList.add('empty');
      tagEl.textContent = '정답 없음';
      noteEl.textContent = '';
      resetBtn.hidden = true;
      resetBtn.style.display = 'none';
    }
    if (speakBtn) {
      speakBtn.hidden = !t;
      speakBtn.style.display = t ? '' : 'none';
    }
  }

  function toggleReveal(id, card) {
    var btn = $('.reveal-btn', card);
    var answer = $('.answer', card);
    var on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? '정답 숨기기' : '정답 보기');
    btn.textContent = '💡';
    answer.hidden = !on;
    if (on) renderAnswerText(id, card);
  }

  function idDayNo(id) {
    if (isTalkUnit(id)) return parseInt(id, 10);
    var inf = ITEM_MAP[id];
    return inf ? inf.day : parseInt(id, 10);
  }
  function idPromptKo(id) {
    if (isTalkUnit(id)) {
      var dayNo = parseInt(id, 10);
      return talkLineIds(dayNo, 0).map(function (lid) {
        var info = ITEM_MAP[lid];
        return info ? info.item.ko : '';
      }).filter(Boolean).join(' / ');
    }
    var inf = ITEM_MAP[id];
    return inf ? inf.item.ko : '';
  }
  function todayReviewIds() {
    var today = todayStr();
    var out = [];
    DAYS.forEach(function (day) {
      dayIds(day.day).forEach(function (id) {
        var r = state.review[id];
        if (r && r.totalCount > 0 && r.nextReview && r.nextReview <= today) out.push(id);
      });
    });
    return out;
  }
  function stuckIds() {
    var out = [];
    DAYS.forEach(function (day) {
      dayIds(day.day).forEach(function (id) {
        var r = state.review[id];
        if (r && r.status === 'stuck') out.push(id);
      });
    });
    return out;
  }
  function reviewItemHtml(id) {
    var dayNo = idDayNo(id);
    var day = DAYS[dayNo - 1];
    var t = getTarget(id);
    var ko = idPromptKo(id);
    var r = state.review[id];
    return '<article class="rv-item" data-id="' + esc(id) + '" data-day="' + dayNo + '" data-status="' + esc(r ? r.status : '') + '">' +
      '<div class="stuck-top">' +
        '<a class="day-badge" href="#/day/' + dayNo + '">DAY ' + String(dayNo).padStart(3, '0') + '</a>' +
        '<span class="stuck-daytitle">' + esc(day ? day.title : '') + (isTalkUnit(id) ? ' · 💬 대화문' : '') + '</span>' +
        '<button class="mini-btn rv-answer-btn" type="button" aria-pressed="false">💡 정답 보기</button>' +
      '</div>' +
      '<p class="ko">' + esc(ko) + '</p>' +
      '<div class="rv-answer" hidden>' +
        (t ? '<div class="answer-text">' + esc(t.text) + '</div><button class="mini-btn rv-speak-btn" type="button">🔊 듣기</button>' : '<div class="answer-text empty">아직 정답 문장이 없어요. Day에서 ✏️로 직접 적어 보세요.</div>') +
      '</div>' +
      '<div class="stuck-actions rv-actions">' +
        '<a class="act day-link" href="#/day/' + dayNo + '" data-focus-id="' + esc(id) + '">👉 해당 Day로</a>' +
        reviewButtonsHtml(id) +
      '</div>' +
      (r && r.totalCount > 0 ? '<div class="review-info" data-status="' + esc(r.status) + '">' + reviewInfoInnerHtml(id, r) + '</div>' : '') +
    '</article>';
  }
  function reviewListHtml(ids, emptyHtml) {
    if (!ids.length) return '<div class="empty-state">' + emptyHtml + '</div>';
    return ids.map(reviewItemHtml).join('');
  }
  function bindReviewList(root) {
    $all('.rv-item', root).forEach(function (item) {
      var id = item.getAttribute('data-id');
      var ab = $('.rv-answer-btn', item);
      var ans = $('.rv-answer', item);
      function setOpen(on) {
        if (!ab || !ans) return;
        ans.hidden = !on;
        ab.setAttribute('aria-pressed', on ? 'true' : 'false');
        ab.textContent = on ? '💡 정답 숨기기' : '💡 정답 보기';
      }
      if (ab) ab.addEventListener('click', function () { setOpen(ans.hidden); });
      var sb = $('.rv-speak-btn', item);
      if (sb) sb.addEventListener('click', function () {
        var t = getTarget(id);
        if (t) speakText(t.text, sb);
      });
      $all('.rv', item).forEach(function (b) {
        b.addEventListener('click', function () {
          var kind = b.getAttribute('data-rv');
          var r = applyReview(id, kind);
          if (!r) return;
          if (kind !== 'recalled') setOpen(true);
          updateOverallProgressUI();
          updateTodayList();
          updateStuckList();
          updateDayList();
          showUndoToast(id, kind);
        });
      });
      bindUndoButtons(item, id);
      var link = $('.day-link', item);
      if (link) link.addEventListener('click', function () { pendingFocusId = id; });
    });
  }
  function updateTodayList() {
    var ids = todayReviewIds();
    var list = document.getElementById('todayList');
    if (list) {
      list.innerHTML = reviewListHtml(ids, '오늘 복습할 문장이 없어요.<br>Day에서 문장을 연습하고 <b>⚡ 바로 · 😅 애매 · 🤔 막힘</b>을 누르면 다음 복습일이 정해져요.');
      bindReviewList(list);
    }
    var c1 = document.getElementById('todayTabCount');
    if (c1) c1.textContent = String(ids.length);
    var c2 = document.getElementById('heroTodayCount');
    if (c2) c2.textContent = String(ids.length);
  }
  function updateStuckList() {
    var ids = stuckIds();
    var list = document.getElementById('stuckList');
    if (list) {
      list.innerHTML = reviewListHtml(ids, '아직 막힌 문장이 없어요.<br>Day에서 문장을 말해 보다가 <b>🤔 막힘</b>을 눌러 두면 여기에 모여요.');
      bindReviewList(list);
    }
    var c1 = document.getElementById('stuckTabCount');
    if (c1) c1.textContent = String(ids.length);
    var c2 = document.getElementById('heroStuckCount');
    if (c2) c2.textContent = String(ids.length);
  }

  /* ---------------- rendering: day view ---------------- */
  function videoHtml(day) {
    if (day.video) {
      var watch = 'https://www.youtube.com/watch?v=' + encodeURIComponent(day.video);
      return '<div class="video-box"><details id="videoDetails" data-video="' + esc(day.video) + '" data-watch="' + esc(watch) + '">' +
        '<summary>🎬 오늘의 강의 영상 보기 <span class="chev">▶</span></summary>' +
        '<div class="ratio" id="videoRatio"></div>' +
        '<div class="video-links"><a href="' + esc(watch) + '" target="_blank" rel="noopener">YouTube에서 열기 ↗</a></div>' +
        '</details></div>';
    }
    var q = '빨모쌤의 영어회화 기초표현 100 Day ' + String(day.day).padStart(3, '0');
    var url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
    return '<div class="video-box"><a class="yt-search-btn" href="' + url + '" target="_blank" rel="noopener">' +
      '<span class="red">▶</span><span>YouTube에서 Day ' + String(day.day).padStart(3, '0') + ' 영상 찾기<small>아직 영상이 등록되지 않았다면 유튜브 검색으로 찾아보세요</small></span></a></div>';
  }

  function loadLectureFrame() {
    var vd = document.getElementById('videoDetails');
    var ratio = document.getElementById('videoRatio');
    if (!vd || !ratio) return;
    var video = vd.getAttribute('data-video');
    if (!video) return;
    var frame = ratio.querySelector('iframe');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.title = '강의 영상';
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      ratio.appendChild(frame);
    }
    var src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(video) + '?rel=0';
    frame.src = src;
    vd.dataset.loaded = '1';
  }

  function cardHtml(info) {
    var id = info.id, it = info.item, b = info.badge;
    var badgeHtml;
    if (b.kind === 'sp') badgeHtml = '<span class="badge sp-' + esc(b.text) + '">' + esc(b.text) + '</span>';
    else if (b.kind === 'num') badgeHtml = '<span class="badge num">' + esc(b.text) + '</span>';
    else badgeHtml = '<span class="badge dot">•</span>';
    var r = state.review[id];
    var practiced = !!(r && r.totalCount > 0);
    return '<article class="card' + (practiced ? ' spoken' : '') + '" id="card-' + id + '" data-id="' + id + '">' +
      '<div class="card-top">' + badgeHtml +
        '<p class="ko">' + esc(it.ko) + '</p>' +
        '<button class="reveal-btn" type="button" aria-label="정답 보기" aria-pressed="false">💡</button>' +
      '</div>' +
      '<div class="answer" hidden>' +
        '<div class="answer-head"><span class="answer-tag">English</span><span class="answer-note"></span></div>' +
        '<div class="answer-text"></div>' +
        '<div class="answer-actions">' +
          '<button class="mini-btn speak-answer-btn" type="button" aria-label="영어 정답 듣기" hidden>🔊 듣기</button>' +
          '<button class="mini-btn edit-btn" type="button" aria-label="정답 문장 적기">✏️ 정답 문장 적기</button>' +
          '<button class="mini-btn reset-btn" type="button" hidden>기본값으로</button>' +
        '</div>' +
        '<div class="edit-area" hidden>' +
          '<textarea rows="2" placeholder="영어 정답 문장을 적어 보세요 (저장하면 이 기기에 남아요)"></textarea>' +
          '<div class="edit-btns"><button class="save-en" type="button">저장</button><button class="cancel-en" type="button">취소</button></div>' +
        '</div>' +
      '</div>' +
      '<div class="actions">' +
        reviewButtonsHtml(id) +
      '</div>' +
      (practiced ? '<div class="review-info" data-status="' + esc(r.status) + '">' + reviewInfoInnerHtml(id, r) + '</div>' : '') +
    '</article>';
  }

  function bindCard(card) {
    var id = card.getAttribute('data-id');
    var answer = $('.answer', card);
    var editArea = $('.edit-area', card);
    var textarea = $('textarea', editArea);

    $('.reveal-btn', card).addEventListener('click', function () { toggleReveal(id, card); });

    $('.edit-btn', card).addEventListener('click', function () {
      var t = getTarget(id);
      textarea.value = t ? t.text : '';
      editArea.hidden = false;
      textarea.focus();
      try { textarea.setSelectionRange(textarea.value.length, textarea.value.length); } catch (e) {}
      answer.hidden = false;
      var rb = $('.reveal-btn', card);
      if (rb.getAttribute('aria-pressed') !== 'true') toggleReveal(id, card);
    });
    $('.cancel-en', card).addEventListener('click', function () { editArea.hidden = true; });
    $('.save-en', card).addEventListener('click', function () {
      var v = textarea.value.replace(/\s+/g, ' ').trim();
      if (v) state.customEn[id] = v; else delete state.customEn[id];
      saveStateNow();
      editArea.hidden = true;
      renderAnswerText(id, card);
    });
    $('.reset-btn', card).addEventListener('click', function () {
      delete state.customEn[id];
      saveStateNow();
      renderAnswerText(id, card);
    });
    var spb = $('.speak-answer-btn', card);
    if (spb) spb.addEventListener('click', function () {
      var t = getTarget(id);
      if (t) speakText(t.text, spb);
    });

    bindReviewButtons(card, id);
    updateCardReviewUI(id, card);
    renderAnswerText(id, card);
  }

  /* ---------------- unified 대화문 card ---------------- */
  function talkCardHtml(day, dayNo, si, sec) {
    var unitId = dayNo + '-talk';
    var r = state.review[unitId];
    var practiced = !!(r && r.totalCount > 0);
    var linesHtml = '';
    sec.subs.forEach(function (sub, bi) {
      if (sub.label) linesHtml += '<div class="sub-label">' + esc(sub.label) + '</div>';
      sub.items.forEach(function (it, ii) {
        var lineId = dayNo + '-' + si + '-' + bi + '-' + ii;
        var spk = it.sp || 'A';
        linesHtml += '<div class="talk-line" data-line-id="' + lineId + '">' +
          '<div class="talk-line-top">' +
            '<span class="badge sp-' + esc(spk) + '">' + esc(spk) + '</span>' +
            '<p class="ko">' + esc(it.ko) + '</p>' +
            '<button class="reveal-btn talk-reveal" type="button" data-line-id="' + lineId + '" aria-label="정답 보기" aria-pressed="false">💡</button>' +
          '</div>' +
          '<div class="answer talk-answer" hidden>' +
            '<div class="answer-head"><span class="answer-tag">English</span><span class="answer-note"></span></div>' +
            '<div class="answer-text"></div>' +
            '<div class="answer-actions">' +
              '<button class="mini-btn speak-answer-btn" type="button" aria-label="영어 정답 듣기" hidden>🔊 듣기</button>' +
              '<button class="mini-btn edit-btn" type="button" aria-label="정답 문장 적기">✏️ 정답 문장 적기</button>' +
              '<button class="mini-btn reset-btn" type="button" hidden>기본값으로</button>' +
            '</div>' +
            '<div class="edit-area" hidden>' +
              '<textarea rows="2" placeholder="영어 정답 문장을 적어 보세요 (저장하면 이 기기에 남아요)"></textarea>' +
              '<div class="edit-btns"><button class="save-en" type="button">저장</button><button class="cancel-en" type="button">취소</button></div>' +
            '</div>' +
          '</div>' +
        '</div>';
      });
    });
    return '<article class="card talk-card' + (practiced ? ' spoken' : '') + '" id="card-' + unitId + '" data-id="' + unitId + '" data-kind="talk" data-day="' + dayNo + '" data-si="' + si + '">' +
      '<div class="talk-head">' +
        '<span class="talk-title">💬 대화문 <small>A/B 전체를 한 번에 연습</small></span>' +
        '<button type="button" class="mini-btn talk-all-btn" aria-pressed="false">전체 정답 보기</button>' +
      '</div>' +
      '<div class="talk-lines">' + linesHtml + '</div>' +
      '<div class="actions">' +
        reviewButtonsHtml(unitId) +
      '</div>' +
      (practiced ? '<div class="review-info" data-status="' + esc(r.status) + '">' + reviewInfoInnerHtml(unitId, r) + '</div>' : '') +
    '</article>';
  }

  function renderTalkLineAnswer(lineId, lineEl) {
    var t = getLineTarget(lineId);
    var textEl = $('.answer-text', lineEl);
    var tagEl = $('.answer-tag', lineEl);
    var noteEl = $('.answer-note', lineEl);
    var resetBtn = $('.reset-btn', lineEl);
    var speakBtn = $('.speak-answer-btn', lineEl);
    if (!textEl) return;
    if (t) {
      textEl.textContent = t.text;
      textEl.classList.remove('empty');
      tagEl.textContent = t.custom ? '내 정답 문장' : '책 정답';
      noteEl.textContent = t.custom ? '직접 적은 문장이에요' : '';
      resetBtn.hidden = !t.custom;
      resetBtn.style.display = t.custom ? '' : 'none';
    } else {
      textEl.textContent = '아직 정답 문장이 없어요. ✏️ 버튼을 눌러 직접 적어 보세요.';
      textEl.classList.add('empty');
      tagEl.textContent = '정답 없음';
      noteEl.textContent = '';
      resetBtn.hidden = true;
      resetBtn.style.display = 'none';
    }
    if (speakBtn) {
      speakBtn.hidden = !t;
      speakBtn.style.display = t ? '' : 'none';
    }
  }

  function allTalkRevealed(card) {
    var rbs = $all('.talk-reveal', card);
    return rbs.length > 0 && rbs.every(function (rb) { return rb.getAttribute('aria-pressed') === 'true'; });
  }
  function syncTalkAllBtn(card) {
    var btn = $('.talk-all-btn', card);
    if (!btn) return;
    var all = allTalkRevealed(card);
    btn.setAttribute('aria-pressed', all ? 'true' : 'false');
    btn.textContent = all ? '전체 정답 숨기기' : '전체 정답 보기';
  }
  function toggleAllTalkAnswers(card) {
    var on = !allTalkRevealed(card);
    $all('.talk-reveal', card).forEach(function (rb) {
      var lineEl = rb.closest('.talk-line');
      var answer = $('.talk-answer', lineEl);
      rb.setAttribute('aria-pressed', on ? 'true' : 'false');
      rb.setAttribute('aria-label', on ? '정답 숨기기' : '정답 보기');
      answer.hidden = !on;
      if (on) renderTalkLineAnswer(rb.getAttribute('data-line-id'), lineEl);
    });
    syncTalkAllBtn(card);
  }

  function bindTalkCard(card) {
    var id = card.getAttribute('data-id');

    $all('.talk-line', card).forEach(function (lineEl) {
      var lineId = lineEl.getAttribute('data-line-id');
      var rb = $('.talk-reveal', lineEl);
      var answer = $('.talk-answer', lineEl);
      var editArea = $('.edit-area', lineEl);
      var textarea = $('textarea', editArea);

      rb.addEventListener('click', function () {
        var on = rb.getAttribute('aria-pressed') !== 'true';
        rb.setAttribute('aria-pressed', on ? 'true' : 'false');
        rb.setAttribute('aria-label', on ? '정답 숨기기' : '정답 보기');
        answer.hidden = !on;
        if (on) renderTalkLineAnswer(lineId, lineEl);
        syncTalkAllBtn(card);
      });
      $('.edit-btn', lineEl).addEventListener('click', function () {
        var t = getLineTarget(lineId);
        textarea.value = t ? t.text : '';
        editArea.hidden = false;
        textarea.focus();
        try { textarea.setSelectionRange(textarea.value.length, textarea.value.length); } catch (e) {}
      });
      $('.cancel-en', lineEl).addEventListener('click', function () { editArea.hidden = true; });
      $('.save-en', lineEl).addEventListener('click', function () {
        var v = textarea.value.replace(/\s+/g, ' ').trim();
        if (v) state.customEn[lineId] = v; else delete state.customEn[lineId];
        saveStateNow();
        editArea.hidden = true;
        renderTalkLineAnswer(lineId, lineEl);
      });
      $('.reset-btn', lineEl).addEventListener('click', function () {
        delete state.customEn[lineId];
        saveStateNow();
        renderTalkLineAnswer(lineId, lineEl);
      });
      var spb = $('.speak-answer-btn', lineEl);
      if (spb) spb.addEventListener('click', function () {
        var t = getLineTarget(lineId);
        if (t) speakText(t.text, spb);
      });
      renderTalkLineAnswer(lineId, lineEl);
    });

    $('.talk-all-btn', card).addEventListener('click', function () { toggleAllTalkAnswers(card); });
    bindReviewButtons(card, id);
    updateCardReviewUI(id, card);
  }

  function renderDay(dayNo) {
    var day = DAYS[dayNo - 1];
    if (!day) { location.hash = '#/'; return; }
    state.lastDay = dayNo; saveStateSoon();

    var c = dayCounts(dayNo);
    var top = document.getElementById('topbar');
    top.innerHTML = '<div class="topbar-inner">' +
      '<a class="back-btn" href="#/" aria-label="Day 목록으로">← 목록</a>' +
      '<div class="dayhead"><div class="dn">DAY ' + String(dayNo).padStart(3, '0') + '</div>' +
      '<div class="dt">' + esc(day.title) + '</div>' +
      '<div class="dp">' + esc(day.pattern) + '</div></div></div>';

    var secHtml = '';
    day.sections.forEach(function (sec, si) {
      var cls = sec.type === '대화문' ? 'talk' : sec.type === 'DRILL IT' ? 'drill' : 'further';
      var icon = sec.type === '대화문' ? '💬' : sec.type === 'DRILL IT' ? '🎯' : '🚀';
      secHtml += '<section class="sec"><h2 class="sec-title ' + cls + '"><span class="pill">' + esc(sec.type) + '</span>' + icon + '</h2>';
      if (sec.type === '대화문') {
        secHtml += talkCardHtml(day, dayNo, si, sec);
      } else {
        sec.subs.forEach(function (sub, bi) {
          if (sub.label) secHtml += '<div class="sub-label">' + esc(sub.label) + '</div>';
          sub.items.forEach(function (it, ii) {
            var id = dayNo + '-' + si + '-' + bi + '-' + ii;
            secHtml += cardHtml(ITEM_MAP[id]);
          });
        });
      }
      secHtml += '</section>';
    });

    var nav = '<nav class="day-nav">' +
      (dayNo > 1 ? '<a href="#/day/' + (dayNo - 1) + '">← Day ' + String(dayNo - 1).padStart(3, '0') + '</a>' : '<span class="dis">← 이전</span>') +
      '<a class="home" href="#/">목록</a>' +
      (dayNo < 100 ? '<a href="#/day/' + (dayNo + 1) + '">Day ' + String(dayNo + 1).padStart(3, '0') + ' →</a>' : '<span class="dis">다음 →</span>') +
      '</nav>';

    var app = document.getElementById('app');
    app.innerHTML =
      '<section class="day-meta">' +
        '<div class="row"><div><div class="title">' + esc(day.title) + '</div><div class="pattern">' + esc(day.pattern) + '</div></div>' +
        '<div class="prog-text" id="dayProgText" data-day="' + dayNo + '">' + c.done + ' / ' + c.total + ' 완료</div></div>' +
        '<div class="bar dark"><i id="dayProgBar" style="width:' + (c.total ? Math.round(100 * c.done / c.total) : 0) + '%"></i></div>' +
        '<div class="study-box" id="dayStudyBox" data-day="' + dayNo + '">' +
          '<div class="study-head"><span class="study-label">📚 공부 기록</span><b class="study-count" id="dayStudyCount">' + studyCount(dayNo) + '회</b>' +
            '<button type="button" class="study-btn" id="dayStudyBtn">✓ 오늘 공부 완료 (+1)</button></div>' +
          '<div class="study-chips" id="dayStudyChips">' + studyChipsHtml(dayNo) + '</div>' +
        '</div>' +
      '</section>' +
      videoHtml(day) +
      secHtml + nav +
      '<p class="footnote">정답 문장은 💡 버튼을 누를 때만 보여요. ⚡ 바로 · 😅 애매 · 🤔 막힘으로 기억 정도를 남기면 다음 복습일이 정해져요.<br>🔊 듣기로 영어 발음을 들을 수 있어요. 🤔 막힘으로 표시한 문장은 첫 페이지 “🤔 막혔던 문장”에서 모아 볼 수 있어요.</p>';

    // lazy-load the youtube iframe when opened manually
    var vd = document.getElementById('videoDetails');
    if (vd) {
      vd.addEventListener('toggle', function () {
        if (vd.open && !vd.dataset.loaded) loadLectureFrame();
      });
    }

    $all('.card', app).forEach(function (card) {
      if (card.classList.contains('talk-card')) bindTalkCard(card); else bindCard(card);
    });
    var sbtn = document.getElementById('dayStudyBtn');
    if (sbtn) sbtn.addEventListener('click', function () { addStudyToday(dayNo); });
    var schips = document.getElementById('dayStudyChips');
    if (schips) bindStudyChips(dayNo, schips);

    if (pendingFocusId) {
      var fid = pendingFocusId;
      pendingFocusId = null;
      var fcard = document.getElementById('card-' + fid);
      if (fcard) {
        setTimeout(function () {
          try { fcard.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { try { fcard.scrollIntoView(); } catch (e2) {} }
          fcard.classList.add('flash');
          setTimeout(function () { fcard.classList.remove('flash'); }, 1800);
        }, 120);
      }
    }
  }

  /* ---------------- rendering: home ---------------- */
  var searchQuery = '';
  var studyFilter = 'all'; // all | studied | unstudied
  var homeTab = 'all';     // all | today | stuck
  var pendingFocusId = null;
  function renderHome() {
    var top = document.getElementById('topbar');
    top.innerHTML = '<div class="topbar-inner"><div class="brand"><b>빨모쌤의 영어회화 기초표현 100</b><small>말하기 연습 · DAY 001–100</small></div></div>';

    var o = overallCounts();
    var pct = o.total ? Math.round(100 * o.done / o.total) : 0;
    var st = studyStats();
    var spct = DAYS.length ? Math.round(100 * st.days / DAYS.length) : 0;
    var todayCount = todayReviewIds().length;
    var stuckCount = stuckIds().length;
    var recentHtml = '';
    if (state.lastDay) {
      var ld = DAYS[state.lastDay - 1];
      if (ld) {
        recentHtml = '<a class="recent" href="#/day/' + ld.day + '"><span><b>이어서 하기 · DAY ' + String(ld.day).padStart(3, '0') + ' ' + esc(ld.title) + '</b>' +
          '<small>이전에 보던 Day로 바로 가기</small></span><span class="go">계속하기 →</span></a>';
      }
    }

    var app = document.getElementById('app');
    app.innerHTML =
      '<section class="hero">' +
        '<div class="kicker">SPEAKING PRACTICE</div>' +
        '<h1>빨모쌤의 영어회화<br>기초표현 100</h1>' +
        '<p class="sub">복습노트의 문장을 소리 내어 말해 보세요 · 하루 한 표현</p>' +
        '<div class="overall"><div class="overall-row"><span>전체 진행률</span><span id="overallProgText">' + o.done.toLocaleString() + ' / ' + o.total.toLocaleString() + ' 항목</span></div>' +
        '<div class="bar"><i id="overallProgBar" style="width:' + pct + '%"></i></div></div>' +
        '<div class="overall study-overview"><div class="overall-row"><span>📚 공부한 Day</span><span>' + st.days + ' / ' + DAYS.length + ' · 총 ' + st.total + '회</span></div>' +
        '<div class="bar study-bar"><i style="width:' + spct + '%"></i></div></div>' +
        '<div class="overall stuck-overview">' +
          '<div class="overall-row"><span>🔥 오늘 복습</span><span><span id="heroTodayCount">' + todayCount + '</span>개</span></div>' +
          '<div class="overall-row stuck-row"><span>🤔 막혔던 문장</span><span><span id="heroStuckCount">' + stuckCount + '</span>개</span></div>' +
        '</div>' +
      '</section>' +
      recentHtml +
      '<section class="backup-box" id="backupBox" aria-label="공부 기록 백업">' +
        '<div class="backup-head"><span class="backup-title">💾 공부 기록 백업</span><span class="backup-note">이 기기에만 있는 기록을 파일로 보관하거나 되살려요</span></div>' +
        '<div class="backup-actions">' +
          '<button type="button" class="backup-btn save" id="backupSaveBtn">💾 백업 저장</button>' +
          '<button type="button" class="backup-btn load" id="backupLoadBtn">📂 백업 불러오기</button>' +
        '</div>' +
        '<input type="file" id="backupFileInput" class="backup-file" accept=".json,application/json" tabindex="-1" aria-hidden="true">' +
        '<div class="backup-status" id="backupStatus" role="status" aria-live="polite"></div>' +
      '</section>' +
      '<div class="home-tabs" role="tablist" aria-label="홈 보기 전환">' +
        '<button type="button" class="htab' + (homeTab === 'all' ? ' on' : '') + '" data-tab="all" role="tab" aria-pressed="' + (homeTab === 'all' ? 'true' : 'false') + '">📚 전체 Day</button>' +
        '<button type="button" class="htab' + (homeTab === 'today' ? ' on' : '') + '" data-tab="today" role="tab" aria-pressed="' + (homeTab === 'today' ? 'true' : 'false') + '">🔥 오늘 복습 (<span class="cnt" id="todayTabCount">' + todayCount + '</span>)</button>' +
        '<button type="button" class="htab' + (homeTab === 'stuck' ? ' on' : '') + '" data-tab="stuck" role="tab" aria-pressed="' + (homeTab === 'stuck' ? 'true' : 'false') + '">🤔 막혔던 문장 (<span class="cnt" id="stuckTabCount">' + stuckCount + '</span>)</button>' +
      '</div>' +
      '<div id="homeAllTab"' + (homeTab === 'all' ? '' : ' hidden') + '>' +
        '<div class="search-wrap"><span class="ic">🔎</span><input id="searchInput" type="search" inputmode="search" enterkeyhint="search" placeholder="Day 번호 · 제목 · 문장 검색 (예: 방금, 12, 추천)" value="' + esc(searchQuery) + '" aria-label="Day 검색"></div>' +
        '<div class="study-filter" role="group" aria-label="공부 여부로 거르기">' +
          '<button type="button" class="fbtn' + (studyFilter === 'all' ? ' on' : '') + '" data-filter="all" aria-pressed="' + (studyFilter === 'all' ? 'true' : 'false') + '">전체</button>' +
          '<button type="button" class="fbtn' + (studyFilter === 'studied' ? ' on' : '') + '" data-filter="studied" aria-pressed="' + (studyFilter === 'studied' ? 'true' : 'false') + '">✓ 공부함</button>' +
          '<button type="button" class="fbtn' + (studyFilter === 'unstudied' ? ' on' : '') + '" data-filter="unstudied" aria-pressed="' + (studyFilter === 'unstudied' ? 'true' : 'false') + '">미학습</button>' +
        '</div>' +
        '<div class="search-info" id="searchInfo"></div>' +
        '<div class="day-grid" id="dayGrid"></div>' +
      '</div>' +
      '<div id="homeTodayTab"' + (homeTab === 'today' ? '' : ' hidden') + '>' +
        '<p class="stuck-intro">오늘 복습할 차례인 문장만 모았어요(다음 복습일이 오늘이거나 지난 문장). <b>⚡ 바로 · 😅 애매 · 🤔 막힘</b> 중 하나를 누르면 다음 복습일이 내일 이후로 잡혀 오늘 목록에서 빠져요.</p>' +
        '<div id="todayList"></div>' +
      '</div>' +
      '<div id="homeStuckTab"' + (homeTab === 'stuck' ? '' : ' hidden') + '>' +
        '<p class="stuck-intro">Day 1~100에서 최근 상태가 <b>🤔 막힘</b>인 문장만 모았어요. 💡로 정답을 확인하고, 외워지면 <b>⚡ 바로</b>를 눌러 목록에서 빼 보세요.</p>' +
        '<div id="stuckList"></div>' +
      '</div>';

    var input = document.getElementById('searchInput');
    input.addEventListener('input', function () {
      searchQuery = input.value;
      updateDayList();
    });
    var bsBtn = document.getElementById('backupSaveBtn');
    if (bsBtn) bsBtn.addEventListener('click', exportBackup);
    var blBtn = document.getElementById('backupLoadBtn');
    var bfInput = document.getElementById('backupFileInput');
    if (blBtn && bfInput) blBtn.addEventListener('click', function () { bfInput.click(); });
    if (bfInput) bfInput.addEventListener('change', function () { handleBackupFile(bfInput); });
    $all('.fbtn', app).forEach(function (b) {
      b.addEventListener('click', function () {
        studyFilter = b.getAttribute('data-filter') || 'all';
        $all('.fbtn', app).forEach(function (x) {
          var on = x === b;
          x.classList.toggle('on', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        updateDayList();
      });
    });
    $all('.htab', app).forEach(function (b) {
      b.addEventListener('click', function () {
        homeTab = b.getAttribute('data-tab') || 'all';
        $all('.htab', app).forEach(function (x) {
          var on = x === b;
          x.classList.toggle('on', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        var allPane = document.getElementById('homeAllTab');
        var todayPane = document.getElementById('homeTodayTab');
        var stuckPane = document.getElementById('homeStuckTab');
        if (allPane) allPane.hidden = homeTab !== 'all';
        if (todayPane) todayPane.hidden = homeTab !== 'today';
        if (stuckPane) stuckPane.hidden = homeTab !== 'stuck';
      });
    });
    updateDayList();
    updateTodayList();
    updateStuckList();
    renderBackupStatus();
  }

  function updateDayList() {
    var q = searchQuery.trim().toLowerCase();
    var grid = document.getElementById('dayGrid');
    var info = document.getElementById('searchInfo');
    if (!grid) return;
    var html = '', shown = 0;
    DAYS.forEach(function (day) {
      var c = dayCounts(day.day);
      var match = false, snip = '';
      if (!q) match = true;
      else {
        var num = String(day.day), pad = String(day.day).padStart(3, '0');
        if (num === q || pad.indexOf(q) === 0 || (q.length >= 2 && pad.indexOf(q) >= 0)) match = true;
        else if (day.title.toLowerCase().indexOf(q) >= 0) match = true;
        else if ((day.pattern || '').toLowerCase().indexOf(q) >= 0) match = true;
        else {
          for (var si = 0; si < day.sections.length && !match; si++) {
            var subs = day.sections[si].subs;
            for (var bi = 0; bi < subs.length && !match; bi++) {
              var items = subs[bi].items;
              for (var ii = 0; ii < items.length; ii++) {
                if ((items[ii].ko || '').toLowerCase().indexOf(q) >= 0) {
                  match = true;
                  snip = (subs[bi].label ? subs[bi].label + ' · ' : '') + items[ii].ko;
                  break;
                }
              }
            }
          }
          if (!match && day.sections.some(function (s) { return s.subs.some(function (sb) { return sb.label && sb.label.toLowerCase().indexOf(q) >= 0; }); })) match = true;
        }
      }
      if (!match) return;
      var scount = studyCount(day.day);
      if (studyFilter === 'studied' && !scount) return;
      if (studyFilter === 'unstudied' && scount) return;
      shown++;
      var done = c.total && c.done >= c.total;
      var slast = studyLast(day.day);
      html += '<a class="day-card' + (done ? ' done' : '') + (scount ? ' studied' : '') + '" href="#/day/' + day.day + '" data-day="' + day.day + '">' +
        '<div class="no"><span>DAY ' + String(day.day).padStart(3, '0') + '</span>' + (day.video ? '<span class="vid" title="강의 영상 있음">🎬</span>' : '') + '</div>' +
        '<div class="tt">' + esc(day.title) + '</div>' +
        (snip ? '<div class="snip">' + esc(snip.length > 42 ? snip.slice(0, 42) + '…' : snip) + '</div>' : '') +
        '<div class="st' + (scount ? '' : ' none') + '">' + (scount ? '✓ ' + scount + '회 · ' + esc(studyDateLabel(slast)) : '미학습') + '</div>' +
        '<div class="pr"><span>' + c.done + ' / ' + c.total + ' 완료</span>' + (done ? '<span>✅</span>' : '') + '</div>' +
        '<div class="bar"><i style="width:' + (c.total ? Math.round(100 * c.done / c.total) : 0) + '%"></i></div>' +
      '</a>';
    });
    grid.innerHTML = html || '<div class="empty-state">' + (studyFilter === 'studied' ? '아직 공부 기록이 있는 Day가 없어요.<br>Day를 열어 “✓ 오늘 공부 완료 (+1)”를 눌러 보세요.' : studyFilter === 'unstudied' ? '모든 Day에 공부 기록이 있어요! 🎉' : '검색과 맞는 Day가 없어요.<br>다른 단어나 Day 번호로 찾아보세요.') + '</div>';
    info.textContent = q ? ('검색 결과 ' + shown + '일') :
      (studyFilter === 'studied' ? '✓ 공부한 Day ' + shown + '일' : studyFilter === 'unstudied' ? '미학습 Day ' + shown + '일' : '전체 ' + shown + '일') +
      ' · 문장을 누르면 정답을 볼 수 있어요';
  }

  /* ---------------- 공부 기록 백업 (파일 저장 · 불러오기) ---------------- */
  // localStorage(ppalmo100.state.v1)의 state 전체를 JSON 파일로 저장·복원한다.
  // 백업 파일 형식: { app, schemaVersion, exportedAt(KST ISO), stateSchema, counts, state }
  var backupStatus = null;
  function kstIsoNow(ms) {
    var d = new Date((ms == null ? Date.now() : ms) + 9 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) +
      'T' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds()) + '+09:00';
  }
  function backupDateLabel(iso) {
    var t = Date.parse(iso);
    if (!isNaN(t)) return ymdFromMs(t);
    return todayStr();
  }
  function renderBackupStatus() {
    var el = document.getElementById('backupStatus');
    if (!el) return;
    if (!backupStatus) { el.textContent = ''; el.className = 'backup-status'; return; }
    el.textContent = backupStatus.msg;
    el.className = 'backup-status ' + (backupStatus.kind || '');
  }
  function setBackupStatus(msg, kind) {
    backupStatus = { msg: msg, kind: kind || '' };
    renderBackupStatus();
  }
  function countBackupRecords(s) {
    var reviewed = 0, studyTotal = 0, custom = 0;
    if (s && s.review && typeof s.review === 'object') {
      Object.keys(s.review).forEach(function (id) {
        if (s.review[id] && (+s.review[id].totalCount || 0) > 0) reviewed++;
      });
    }
    if (s && s.studyLogs && typeof s.studyLogs === 'object') {
      Object.keys(s.studyLogs).forEach(function (k) {
        if (Array.isArray(s.studyLogs[k])) studyTotal += s.studyLogs[k].length;
      });
    }
    if (s && s.customEn && typeof s.customEn === 'object') custom = Object.keys(s.customEn).length;
    return { reviewed: reviewed, studyTotal: studyTotal, custom: custom };
  }
  function buildBackup() {
    var snap = JSON.parse(JSON.stringify({
      customEn: state.customEn || {},
      studyLogs: state.studyLogs || {},
      review: state.review || {},
      undo: normalizeUndo(state.undo),
      lastDay: state.lastDay || null,
      schema: 2
    }));
    var c = countBackupRecords(snap);
    return {
      app: BACKUP_APP,
      schemaVersion: BACKUP_VERSION,
      exportedAt: kstIsoNow(Date.now()),
      stateSchema: 2,
      counts: { reviewUnits: c.reviewed, studyLogs: c.studyTotal, customEn: c.custom },
      state: snap
    };
  }
  function triggerBlobDownload(blob, filename) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.position = 'fixed';
      a.style.left = '-9999px';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a); } catch (e) {}
        try { URL.revokeObjectURL(url); } catch (e) {}
      }, 1500);
      return true;
    } catch (e) { return false; }
  }
  function exportBackup() {
    saveStateNow();
    var data = buildBackup();
    var json = JSON.stringify(data, null, 2);
    var fname = 'ppalmo100-backup-' + todayStr() + '.json';
    var c = countBackupRecords(state);
    var total = c.reviewed + c.studyTotal + c.custom;
    var detail = '기록 ' + total + '건 · 문장 ' + c.reviewed + ' · 공부 기록 ' + c.studyTotal + '회' + (c.custom ? ' · 직접 적은 정답 ' + c.custom : '');
    var blob = new Blob([json], { type: 'application/json' });
    var standalone = !!(window.navigator && window.navigator.standalone === true) ||
      !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var shareFile = null;
    try { if (typeof File !== 'undefined') shareFile = new File([blob], fname, { type: 'application/json' }); } catch (e) {}
    var canShareFile = false;
    if (standalone && shareFile && navigator.share && navigator.canShare) {
      try { canShareFile = !!navigator.canShare({ files: [shareFile] }); } catch (e) { canShareFile = false; }
    }
    if (canShareFile) {
      // 홈 화면 앱(standalone)에서는 공유 시트의 "파일에 저장"으로 확실히 보관할 수 있어요.
      navigator.share({ files: [shareFile], title: fname }).then(function () {
        setBackupStatus('백업 파일(' + fname + ')을 공유 시트로 열었어요. "파일에 저장"을 고르면 보관돼요. (' + detail + ')', 'ok');
      }).catch(function (err) {
        if (err && err.name === 'AbortError') { setBackupStatus('백업 저장을 취소했어요.', 'info'); return; }
        if (triggerBlobDownload(blob, fname)) setBackupStatus('백업 파일을 저장했어요 (' + detail + ' · ' + fname + ')', 'ok');
        else setBackupStatus('백업 파일을 만들지 못했어요. 다시 시도해 주세요.', 'err');
      });
      return;
    }
    if (triggerBlobDownload(blob, fname)) setBackupStatus('백업 파일을 저장했어요 (' + detail + ' · ' + fname + ')', 'ok');
    else setBackupStatus('백업 파일을 만들지 못했어요. 다시 시도해 주세요.', 'err');
  }
  function hasLocalRecords(s) {
    if (!s) return false;
    if (s.customEn && Object.keys(s.customEn).length) return true;
    if (s.studyLogs && Object.keys(s.studyLogs).some(function (k) { return Array.isArray(s.studyLogs[k]) && s.studyLogs[k].length > 0; })) return true;
    if (s.review && Object.keys(s.review).some(function (id) { return s.review[id] && (+s.review[id].totalCount || 0) > 0; })) return true;
    if (s.lastDay) return true;
    return false;
  }
  function normalizeBackupState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var s = { customEn: {}, studyLogs: {}, review: {}, undo: [], lastDay: null, schema: 2 };
    if (raw.customEn && typeof raw.customEn === 'object' && !Array.isArray(raw.customEn)) {
      Object.keys(raw.customEn).forEach(function (k) {
        if (typeof raw.customEn[k] === 'string' && raw.customEn[k].trim()) s.customEn[k] = raw.customEn[k];
      });
    }
    if (raw.studyLogs && typeof raw.studyLogs === 'object' && !Array.isArray(raw.studyLogs)) {
      Object.keys(raw.studyLogs).forEach(function (k) {
        if (!Array.isArray(raw.studyLogs[k])) return;
        var arr = raw.studyLogs[k].filter(function (d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d); });
        if (arr.length) s.studyLogs[k] = arr;
      });
    }
    if (raw.review && typeof raw.review === 'object' && !Array.isArray(raw.review)) {
      Object.keys(raw.review).forEach(function (id) {
        var r = normalizeReview(raw.review[id]);
        if (r.totalCount > 0 || r.status || r.lastReviewed || r.nextReview) s.review[id] = r;
      });
    }
    s.undo = normalizeUndo(raw.undo);
    var ld = parseInt(raw.lastDay, 10);
    if (ld >= 1 && ld <= DAYS.length) s.lastDay = ld;
    return s;
  }
  function validateBackupObject(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, reason: 'not-object' };
    if (obj.app !== BACKUP_APP) return { ok: false, reason: 'wrong-app' };
    var ver = parseInt(obj.schemaVersion, 10);
    if (!ver || ver < 1) return { ok: false, reason: 'bad-version' };
    if (ver > BACKUP_VERSION) return { ok: false, reason: 'newer-version' };
    var st = obj.state;
    if (!st || typeof st !== 'object' || Array.isArray(st)) return { ok: false, reason: 'no-state' };
    if (st.schema != null && +st.schema !== 2) return { ok: false, reason: 'unsupported-state-schema' };
    if (!st.review && !st.customEn && !st.studyLogs) return { ok: false, reason: 'no-state-data' };
    if ((st.review != null && (typeof st.review !== 'object' || Array.isArray(st.review))) ||
        (st.customEn != null && (typeof st.customEn !== 'object' || Array.isArray(st.customEn))) ||
        (st.studyLogs != null && (typeof st.studyLogs !== 'object' || Array.isArray(st.studyLogs)))) return { ok: false, reason: 'bad-state' };
    var normalized = normalizeBackupState(st);
    if (!normalized) return { ok: false, reason: 'bad-state' };
    return { ok: true, state: normalized };
  }
  function importErrorText(reason) {
    if (reason === 'wrong-app') return '빨모쌤기초100 백업 파일이 아니에요. "💾 백업 저장"으로 만든 .json 파일을 골라 주세요.';
    if (reason === 'newer-version') return '이 백업 파일은 더 새로운 버전에서 만든 파일이에요. 앱을 새로고침한 뒤 다시 시도해 주세요.';
    if (reason === 'unsupported-state-schema') return '이 백업 파일은 지금 버전에서 복원할 수 없는 형식이에요.';
    if (reason === 'no-state' || reason === 'no-state-data' || reason === 'bad-state') return '백업 파일 내용이 올바르지 않아요.';
    if (reason === 'bad-version') return '백업 파일의 버전 정보가 올바르지 않아요.';
    return '백업 파일 내용이 올바르지 않아요.';
  }
  function handleBackupFile(input) {
    var file = input && input.files && input.files[0];
    if (input) input.value = '';
    if (!file) return;
    function failImport(why) {
      setBackupStatus('⚠️ ' + why + ' 기존 기록은 그대로 두었어요.', 'err');
      showToast('⚠️ 백업 파일을 불러오지 못했어요', null, 3200);
    }
    if (file.size > BACKUP_MAX_BYTES) { failImport('파일이 너무 커요(5MB 초과). 백업 파일이 맞는지 확인해 주세요.'); return; }
    var reader = new FileReader();
    reader.onerror = function () { failImport('파일을 읽지 못했어요. 다시 시도해 주세요.'); };
    reader.onload = function () {
      var text = String(reader.result || '');
      var obj;
      try { obj = JSON.parse(text); }
      catch (e) { failImport('JSON 파일을 읽을 수 없어요. 손상된 파일인 것 같아요.'); return; }
      var v = validateBackupObject(obj);
      if (!v.ok) { failImport(importErrorText(v.reason)); return; }
      var c = countBackupRecords(v.state);
      var exportYmd = backupDateLabel(obj.exportedAt);
      var bits = c.reviewed + '개 문장' + (c.studyTotal ? ' · 공부 기록 ' + c.studyTotal + '회' : '') + (c.custom ? ' · 직접 적은 정답 ' + c.custom + '개' : '');
      if (hasLocalRecords(state)) {
        var msg = '백업 파일(' + exportYmd + ', 문장 ' + c.reviewed + '개 기록)로 복원할까요?\n현재 기기의 기록이 이 백업으로 바뀝니다.';
        if (!window.confirm(msg)) {
          setBackupStatus('백업 불러오기를 취소했어요. 기존 기록은 그대로예요.', 'info');
          return;
        }
      }
      var prev = state;
      state = v.state;
      if (!saveStateNow()) {
        state = prev;
        failImport('기기에 기록을 저장하지 못했어요(저장 공간 부족).');
        return;
      }
      route();
      setBackupStatus('백업을 불러왔어요 (' + exportYmd + ' 백업 · ' + bits + ')', 'ok');
      showToast('📂 백업을 불러왔어요 (' + c.reviewed + '개 문장 기록)', null, 3200);
    };
    reader.readAsText(file);
  }

  /* ---------------- router ---------------- */
  function route() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/day\/(\d+)/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n >= 1 && n <= 100) { renderDay(n); window.scrollTo(0, 0); return; }
    }
    renderHome();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', function () { saveStateNow(); });
  route();
})();
