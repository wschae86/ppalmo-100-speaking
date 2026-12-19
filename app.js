/* 빨모쌤의 영어회화 기초표현 100 · 말하기 연습 */
(function () {
  'use strict';

  var DATA = window.PPALMO_DATA;
  var DAYS = DATA.days;
  var LS_KEY = 'ppalmo100.state.v1';

  // Day 1 강의(JTjMto4y_9Y) 타임스탬프(초). 유튜브 공식 챕터와 자동 자막의
  // 각 문장 시작 지점을 대조해 카드별로 연결했다.
  var LECTURE_TIMESTAMPS = {
    1: {
      '1-talk': 9,
      '1-1-0-0': 70,
      '1-1-0-1': 96,
      '1-1-0-2': 127,
      '1-1-0-3': 142,
      '1-1-0-4': 152,
      '1-1-0-5': 183,
      '1-2-0-0': 225,
      '1-2-0-1': 262,
      '1-2-0-2': 304,
      '1-2-0-3': 377
    }
  };

  /* ---------------- state ---------------- */
  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          s.spoken = s.spoken || {};
          s.customEn = s.customEn || {};
          s.studyLogs = s.studyLogs || {};
          s.recall = s.recall || {};
          return s;
        }
      }
    } catch (e) {}
    return { spoken: {}, customEn: {}, studyLogs: {}, recall: {}, lastDay: null };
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
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function fmtTime(sec) {
    var s = Math.max(0, parseInt(sec, 10) || 0);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function lectureSec(id) {
    var dayNo = isTalkUnit(id) ? parseInt(id, 10) : (ITEM_MAP[id] ? ITEM_MAP[id].day : parseInt(id, 10));
    var map = LECTURE_TIMESTAMPS[dayNo];
    return map && typeof map[id] === 'number' ? map[id] : null;
  }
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
    if (isTalkUnit(id)) {
      if (state.spoken[id] && state.spoken[id].n > 0) return true;
      // legacy: individual dialogue line ids spoken before the unified card existed
      var dayNo = parseInt(id, 10);
      return talkLineIds(dayNo, 0).some(function (lid) { return state.spoken[lid] && state.spoken[lid].n > 0; });
    }
    return !!(state.spoken[id] && state.spoken[id].n > 0);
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
  // state.studyLogs[dayNo] = ['2026-12-19', ...] — one entry per "+1" tap, local date
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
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

  /* ---------------- cards UI ---------------- */
  function updateSpokenUI(id, card) {
    var sp = state.spoken[id];
    var flag = $('.spoken-flag', card);
    if (sp && sp.n > 0) {
      card.classList.add('spoken');
      if (!flag) {
        flag = document.createElement('span');
        flag.className = 'spoken-flag';
        var actions = $('.actions', card);
        actions.parentNode.insertBefore(flag, actions.nextSibling);
      }
      flag.textContent = '✅ 말해봄' + (sp.n > 1 ? ' ×' + sp.n : '');
    } else if (flag) {
      flag.remove();
    }
  }

  function markSpoken(id) {
    var prev = state.spoken[id] || {};
    state.spoken[id] = {
      n: (prev.n || 0) + 1,
      last: Date.now()
    };
    saveStateNow();
    var card = document.getElementById('card-' + id);
    if (card) updateSpokenUI(id, card);
    var dayNo = isTalkUnit(id) ? parseInt(id, 10) : (ITEM_MAP[id] ? ITEM_MAP[id].day : parseInt(id, 10));
    if (dayNo) updateDayProgressUI(dayNo);
    updateOverallProgressUI();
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

  /* ---------------- recall (⚡ 바로 생각남 / 🤔 막힘) ---------------- */
  function recallButtonsHtml(id) {
    var v = state.recall[id] || '';
    return '<button class="act recall recall-ok' + (v === 'ok' ? ' on' : '') + '" type="button" data-recall="ok" aria-pressed="' + (v === 'ok' ? 'true' : 'false') + '">⚡ 바로 생각남</button>' +
      '<button class="act recall recall-stuck' + (v === 'stuck' ? ' on' : '') + '" type="button" data-recall="stuck" aria-pressed="' + (v === 'stuck' ? 'true' : 'false') + '">🤔 막힘</button>';
  }
  function syncRecallUI(id, card) {
    var v = state.recall[id] || '';
    $all('.recall', card).forEach(function (b) {
      var on = v === b.getAttribute('data-recall');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function toggleRecall(id, val, card) {
    if (state.recall[id] === val) delete state.recall[id];
    else state.recall[id] = val;
    saveStateNow();
    if (card) syncRecallUI(id, card);
  }
  function bindRecallButtons(id, card) {
    $all('.recall', card).forEach(function (b) {
      b.addEventListener('click', function () { toggleRecall(id, b.getAttribute('data-recall'), card); });
    });
  }
  function stuckIds() {
    var out = [];
    DAYS.forEach(function (day) {
      dayIds(day.day).forEach(function (id) { if (state.recall[id] === 'stuck') out.push(id); });
    });
    return out;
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
  function stuckListHtml(ids) {
    if (!ids.length) {
      return '<div class="empty-state">아직 막힌 문장이 없어요.<br>Day에서 문장을 말해 보다가 <b>🤔 막힘</b>을 눌러 두면 여기에 모여요.</div>';
    }
    return ids.map(function (id) {
      var dayNo = idDayNo(id);
      var day = DAYS[dayNo - 1];
      var t = getTarget(id);
      var ko = idPromptKo(id);
      return '<article class="stuck-item" data-id="' + esc(id) + '">' +
        '<div class="stuck-top">' +
          '<a class="day-badge" href="#/day/' + dayNo + '">DAY ' + String(dayNo).padStart(3, '0') + '</a>' +
          '<span class="stuck-daytitle">' + esc(day ? day.title : '') + (isTalkUnit(id) ? ' · 💬 대화문' : '') + '</span>' +
        '</div>' +
        '<p class="ko">' + esc(ko) + '</p>' +
        '<div class="stuck-answer" hidden>' +
          (t ? '<div class="answer-text">' + esc(t.text) + '</div><button class="mini-btn stuck-speak-btn" type="button">🔊 듣기</button>' : '<div class="answer-text empty">아직 정답 문장이 없어요. Day에서 ✏️로 직접 적어 보세요.</div>') +
        '</div>' +
        '<div class="stuck-actions">' +
          '<a class="act day-link" href="#/day/' + dayNo + '" data-focus-id="' + esc(id) + '">👉 해당 Day로</a>' +
          '<button class="act spoken-btn stuck-spoken-btn" type="button">✅ 말함 (+1)</button>' +
          '<button class="act resolved-btn" type="button">⚡ 해결됨</button>' +
          '<button class="act stuck-answer-btn" type="button" aria-pressed="false">💡 정답 보기</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }
  function bindStuckList(root) {
    $all('.stuck-item', root).forEach(function (item) {
      var id = item.getAttribute('data-id');
      var ab = $('.stuck-answer-btn', item);
      var ans = $('.stuck-answer', item);
      ab.addEventListener('click', function () {
        var on = ans.hidden;
        ans.hidden = !on;
        ab.setAttribute('aria-pressed', on ? 'true' : 'false');
        ab.textContent = on ? '💡 정답 숨기기' : '💡 정답 보기';
      });
      var sb = $('.stuck-speak-btn', item);
      if (sb) sb.addEventListener('click', function () {
        var t = getTarget(id);
        if (t) speakText(t.text, sb);
      });
      var spb = $('.stuck-spoken-btn', item);
      spb.addEventListener('click', function () {
        markSpoken(id);
        spb.classList.remove('just');
        void spb.offsetWidth;
        spb.classList.add('just');
        setTimeout(function () { spb.classList.remove('just'); }, 650);
      });
      $('.resolved-btn', item).addEventListener('click', function () {
        delete state.recall[id];
        saveStateNow();
        updateStuckList();
      });
      var link = $('.day-link', item);
      if (link) link.addEventListener('click', function () { pendingFocusId = id; });
    });
  }
  function updateStuckList() {
    var ids = stuckIds();
    var list = document.getElementById('stuckList');
    if (list) { list.innerHTML = stuckListHtml(ids); bindStuckList(list); }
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
        '<div class="video-links"><a href="' + esc(watch) + '" target="_blank" rel="noopener">YouTube에서 열기 ↗</a>' +
        '<a id="videoStartLink" href="#" target="_blank" rel="noopener" hidden></a></div>' +
        '</details></div>';
    }
    var q = '빨모쌤의 영어회화 기초표현 100 Day ' + String(day.day).padStart(3, '0');
    var url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
    return '<div class="video-box"><a class="yt-search-btn" href="' + url + '" target="_blank" rel="noopener">' +
      '<span class="red">▶</span><span>YouTube에서 Day ' + String(day.day).padStart(3, '0') + ' 영상 찾기<small>아직 영상이 등록되지 않았다면 유튜브 검색으로 찾아보세요</small></span></a></div>';
  }

  function loadLectureFrame(sec) {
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
    if (sec !== null && sec !== undefined && sec !== '') src += '&start=' + encodeURIComponent(sec) + '&autoplay=1';
    frame.src = src;
    vd.dataset.loaded = '1';
  }

  function openLecture(sec) {
    var vd = document.getElementById('videoDetails');
    if (!vd) return;
    sec = parseInt(sec, 10) || 0;
    var watch = vd.getAttribute('data-watch');
    var startLink = document.getElementById('videoStartLink');
    if (startLink) {
      startLink.href = watch + '&t=' + sec + 's';
      startLink.textContent = 'YouTube에서 ' + fmtTime(sec) + '부터 열기 ↗';
      startLink.hidden = false;
    }
    vd.open = true;
    loadLectureFrame(sec);
    setTimeout(function () {
      var y = vd.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0) - 76;
      try { window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); }
      catch (e) { window.scrollTo(0, Math.max(0, y)); }
    }, 50);
  }

  function lectureButtonHtml(id) {
    var sec = lectureSec(id);
    if (sec === null) return '';
    return '<button class="act lecture-btn" type="button" data-sec="' + sec + '" aria-label="강의 ' + fmtTime(sec) + '부터 보기">▶ 강의 (' + fmtTime(sec) + ')</button>';
  }

  function bindSpokenAndLecture(card, id) {
    var sb = $('.spoken-btn', card);
    if (sb) sb.addEventListener('click', function () {
      markSpoken(id);
      sb.classList.remove('just');
      void sb.offsetWidth;
      sb.classList.add('just');
      setTimeout(function () { sb.classList.remove('just'); }, 650);
    });
    var lb = $('.lecture-btn', card);
    if (lb) lb.addEventListener('click', function () {
      openLecture(lb.getAttribute('data-sec'));
    });
  }

  function cardHtml(info) {
    var id = info.id, it = info.item, b = info.badge;
    var badgeHtml;
    if (b.kind === 'sp') badgeHtml = '<span class="badge sp-' + esc(b.text) + '">' + esc(b.text) + '</span>';
    else if (b.kind === 'num') badgeHtml = '<span class="badge num">' + esc(b.text) + '</span>';
    else badgeHtml = '<span class="badge dot">•</span>';
    var sp = state.spoken[id];
    return '<article class="card' + (sp && sp.n > 0 ? ' spoken' : '') + '" id="card-' + id + '" data-id="' + id + '">' +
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
        '<button class="act spoken-btn" type="button">✅ 말함 (+1)</button>' +
        recallButtonsHtml(id) +
        lectureButtonHtml(id) +
      '</div>' +
      (sp && sp.n > 0 ? '<span class="spoken-flag">✅ 말해봄' + (sp.n > 1 ? ' ×' + sp.n : '') + '</span>' : '') +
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

    bindRecallButtons(id, card);
    bindSpokenAndLecture(card, id);
    renderAnswerText(id, card);
  }

  /* ---------------- unified 대화문 card ---------------- */
  function talkCardHtml(day, dayNo, si, sec) {
    var unitId = dayNo + '-talk';
    var unitN = (state.spoken[unitId] && state.spoken[unitId].n) || 0;
    var legacyN = talkLineIds(dayNo, si).reduce(function (s, lid) {
      var x = state.spoken[lid];
      return s + (x && x.n ? x.n : 0);
    }, 0);
    var totalN = unitN + legacyN;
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
    return '<article class="card talk-card' + (totalN > 0 ? ' spoken' : '') + '" id="card-' + unitId + '" data-id="' + unitId + '" data-kind="talk" data-day="' + dayNo + '" data-si="' + si + '">' +
      '<div class="talk-head">' +
        '<span class="talk-title">💬 대화문 <small>A/B 전체를 한 번에 연습</small></span>' +
        '<button type="button" class="mini-btn talk-all-btn" aria-pressed="false">전체 정답 보기</button>' +
      '</div>' +
      '<div class="talk-lines">' + linesHtml + '</div>' +
      '<div class="actions">' +
        '<button class="act spoken-btn" type="button">✅ 말함 (+1)</button>' +
        recallButtonsHtml(unitId) +
        lectureButtonHtml(unitId) +
      '</div>' +
      (totalN > 0 ? '<span class="spoken-flag">✅ 말해봄' + (totalN > 1 ? ' ×' + totalN : '') + '</span>' : '') +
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
    bindRecallButtons(id, card);
    bindSpokenAndLecture(card, id);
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
      '<p class="footnote">정답 문장은 💡 버튼을 누를 때만 보여요. ✅ 말함 (+1)을 누르면 말한 횟수와 진행률이 올라가요.<br>🔊 듣기로 영어 발음을 들을 수 있어요. ⚡ 바로 생각남 / 🤔 막힘을 눌러 두면 첫 페이지에서 막힌 문장만 모아 볼 수 있어요.</p>';

    // lazy-load the youtube iframe when opened manually
    var vd = document.getElementById('videoDetails');
    if (vd) {
      vd.addEventListener('toggle', function () {
        if (vd.open && !vd.dataset.loaded) loadLectureFrame(null);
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
  var homeTab = 'all';     // all | stuck
  var pendingFocusId = null;
  function renderHome() {
    var top = document.getElementById('topbar');
    top.innerHTML = '<div class="topbar-inner"><div class="brand"><b>빨모쌤의 영어회화 기초표현 100</b><small>말하기 연습 · DAY 001–100</small></div></div>';

    var o = overallCounts();
    var pct = o.total ? Math.round(100 * o.done / o.total) : 0;
    var st = studyStats();
    var spct = DAYS.length ? Math.round(100 * st.days / DAYS.length) : 0;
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
        '<div class="overall stuck-overview"><div class="overall-row"><span>🤔 막혔던 문장</span><span><span id="heroStuckCount">' + stuckCount + '</span>개</span></div></div>' +
      '</section>' +
      recentHtml +
      '<div class="home-tabs" role="tablist" aria-label="홈 보기 전환">' +
        '<button type="button" class="htab' + (homeTab === 'all' ? ' on' : '') + '" data-tab="all" role="tab" aria-pressed="' + (homeTab === 'all' ? 'true' : 'false') + '">📚 전체 100일</button>' +
        '<button type="button" class="htab' + (homeTab === 'stuck' ? ' on' : '') + '" data-tab="stuck" role="tab" aria-pressed="' + (homeTab === 'stuck' ? 'true' : 'false') + '">🤔 막혔던 문장 <span class="cnt" id="stuckTabCount">' + stuckCount + '</span></button>' +
      '</div>' +
      '<div id="homeAllTab"' + (homeTab === 'stuck' ? ' hidden' : '') + '>' +
        '<div class="search-wrap"><span class="ic">🔎</span><input id="searchInput" type="search" inputmode="search" enterkeyhint="search" placeholder="Day 번호 · 제목 · 문장 검색 (예: 방금, 12, 추천)" value="' + esc(searchQuery) + '" aria-label="Day 검색"></div>' +
        '<div class="study-filter" role="group" aria-label="공부 여부로 거르기">' +
          '<button type="button" class="fbtn' + (studyFilter === 'all' ? ' on' : '') + '" data-filter="all" aria-pressed="' + (studyFilter === 'all' ? 'true' : 'false') + '">전체</button>' +
          '<button type="button" class="fbtn' + (studyFilter === 'studied' ? ' on' : '') + '" data-filter="studied" aria-pressed="' + (studyFilter === 'studied' ? 'true' : 'false') + '">✓ 공부함</button>' +
          '<button type="button" class="fbtn' + (studyFilter === 'unstudied' ? ' on' : '') + '" data-filter="unstudied" aria-pressed="' + (studyFilter === 'unstudied' ? 'true' : 'false') + '">미학습</button>' +
        '</div>' +
        '<div class="search-info" id="searchInfo"></div>' +
        '<div class="day-grid" id="dayGrid"></div>' +
      '</div>' +
      '<div id="homeStuckTab"' + (homeTab === 'stuck' ? '' : ' hidden') + '>' +
        '<p class="stuck-intro">Day 1~100에서 <b>🤔 막힘</b>으로 표시한 문장만 모았어요. 💡로 정답을 확인하고, 외워지면 <b>⚡ 해결됨</b>을 눌러 목록에서 빼 보세요.</p>' +
        '<div id="stuckList"></div>' +
      '</div>';

    var input = document.getElementById('searchInput');
    input.addEventListener('input', function () {
      searchQuery = input.value;
      updateDayList();
    });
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
        var stuckPane = document.getElementById('homeStuckTab');
        if (allPane) allPane.hidden = homeTab !== 'all';
        if (stuckPane) stuckPane.hidden = homeTab !== 'stuck';
      });
    });
    updateDayList();
    updateStuckList();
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
