/* 빨모쌤의 영어회화 기초표현 100 · 말하기 연습 */
(function () {
  'use strict';

  var DATA = window.PPALMO_DATA;
  var DAYS = DATA.days;
  var LS_KEY = 'ppalmo100.state.v1';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  /* ---------------- state ---------------- */
  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          s.spoken = s.spoken || {};
          s.customEn = s.customEn || {};
          s.transcripts = s.transcripts || {};
          s.studyLogs = s.studyLogs || {};
          return s;
        }
      }
    } catch (e) {}
    return { spoken: {}, customEn: {}, transcripts: {}, studyLogs: {}, lastDay: null };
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

  function sayLabel(n) {
    var s = state.transcripts[n];
    return s && s.said ? s.said : '';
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

  /* ---------------- IndexedDB audio ---------------- */
  var DB_NAME = 'ppalmo100-audio', STORE = 'recordings', dbPromise = null;
  var memAudio = {}; // fallback when IndexedDB is unavailable
  function openDB() {
    if (!dbPromise) {
      dbPromise = new Promise(function (res, rej) {
        try {
          var req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = function () {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
          };
          req.onsuccess = function () { res(req.result); };
          req.onerror = function () { rej(req.error); };
        } catch (e) { rej(e); }
      });
    }
    return dbPromise;
  }
  function dbGet(id) {
    if (memAudio[id]) return Promise.resolve(memAudio[id]);
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(STORE, 'readonly');
        var r = tx.objectStore(STORE).get(id);
        r.onsuccess = function () { res(r.result || null); };
        r.onerror = function () { rej(r.error); };
      });
    }).catch(function () { return null; });
  }
  function dbPut(rec) {
    memAudio[rec.id] = rec;
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(rec);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    }).catch(function () { return false; });
  }
  function dbDel(id) {
    delete memAudio[id];
    return openDB().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  /* ---------------- media managers ---------------- */
  var activeRec = null;   // {id, recorder, stream, chunks, startAt, card, timer, discard}
  var activeSR = null;    // {id, rec, finalText, interimText, card, error}
  var player = new Audio();
  var playingId = null;
  var playingUrl = null;
  var recPending = false;     // getUserMedia is in flight — blocks a second start
  var lastMediaStopAt = 0;    // last time tracks / playback / SR were released
  var lastSrEndedAt = 0;      // last time SpeechRecognition ended/aborted (iOS keeps the mic busy)
  var IOS_AUDIO_RESET_MS = 150; // iOS Safari needs a beat to reset its audio session
  var SR_COOLDOWN_MS = 650;     // wait this long after SpeechRecognition before getUserMedia

  function stopPlayer() {
    try { player.onended = null; } catch (e) {}
    try { player.pause(); } catch (e) {}
    // Drop the source and reload so iOS Safari releases the playback audio session
    try { player.removeAttribute('src'); player.load(); } catch (e) {}
    if (playingUrl) { try { URL.revokeObjectURL(playingUrl); } catch (e) {} }
    playingUrl = null; playingId = null;
    lastMediaStopAt = Date.now();
  }
  function stopRecorder(discard) {
    if (!activeRec) return;
    var rec = activeRec;
    // Only a recorder that is still running is cancelled; one that is already
    // stopping keeps its pending save.
    if (discard && rec.recorder.state !== 'inactive') rec.discard = true;
    try { if (rec.recorder.state !== 'inactive') rec.recorder.stop(); } catch (e) {}
    stopPcmRecorder(rec.pcm, rec.discard);
    // Stop the tracks right after recorder.stop() so iOS releases the mic
    // before the next getUserMedia (onstop still fires and finalizes).
    try { rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    lastMediaStopAt = Date.now();
  }
  function stopSR(discard) {
    if (!activeSR) return;
    if (discard) activeSR.discard = true;
    try { if (discard && activeSR.rec.abort) activeSR.rec.abort(); else activeSR.rec.stop(); } catch (e) {}
    lastSrEndedAt = Date.now();
    lastMediaStopAt = Date.now();
  }
  function stopAllMedia(discard) {
    stopPlayer();
    stopRecorder(discard !== false);
    stopSR(discard !== false);
  }

  function pickRecMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    var list = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }

  /* ---------------- WebAudio PCM→WAV fallback recorder ---------------- */
  // On iOS Safari MediaRecorder can emit a 0-byte blob (especially right after
  // SpeechRecognition). Capture the same stream as raw PCM through WebAudio so
  // a mono 16-bit WAV can be saved instead of failing with an empty recording.
  function startPcmRecorder(stream) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    var ctx;
    try { ctx = new AC(); } catch (e) { return null; }
    var pcm = { ctx: ctx, src: null, proc: null, mute: null, buffers: [], length: 0, sampleRate: ctx.sampleRate || 44100, active: true, closed: false };
    try {
      var src = ctx.createMediaStreamSource(stream);
      var proc = ctx.createScriptProcessor(4096, 1, 1);
      var mute = ctx.createGain();
      mute.gain.value = 0;
      proc.onaudioprocess = function (ev) {
        if (!pcm.active) return;
        var ch = ev.inputBuffer.getChannelData(0);
        var copy = new Float32Array(ch.length);
        copy.set(ch);
        pcm.buffers.push(copy);
        pcm.length += copy.length;
      };
      src.connect(proc);
      proc.connect(mute);
      mute.connect(ctx.destination); // needed for onaudioprocess to fire; gain 0 keeps it silent
      pcm.src = src; pcm.proc = proc; pcm.mute = mute;
    } catch (e) {
      try { if (pcm.proc) pcm.proc.disconnect(); } catch (e2) {}
      try { if (pcm.src) pcm.src.disconnect(); } catch (e2) {}
      try { if (pcm.ctx && pcm.ctx.close) { var pr0 = pcm.ctx.close(); if (pr0 && pr0.catch) pr0.catch(function () {}); } } catch (e2) {}
      return null;
    }
    if (ctx.state === 'suspended' && ctx.resume) {
      try { var rp = ctx.resume(); if (rp && rp.catch) rp.catch(function () {}); } catch (e) {}
    }
    return pcm;
  }
  function stopPcmRecorder(pcm, dropBuffers) {
    if (!pcm) return;
    pcm.active = false;
    if (dropBuffers) { pcm.buffers = []; pcm.length = 0; }
    if (pcm.closed) return;
    pcm.closed = true;
    try { if (pcm.proc) { pcm.proc.onaudioprocess = null; pcm.proc.disconnect(); } } catch (e) {}
    try { if (pcm.src) pcm.src.disconnect(); } catch (e) {}
    try { if (pcm.mute) pcm.mute.disconnect(); } catch (e) {}
    try {
      if (pcm.ctx && pcm.ctx.state !== 'closed' && pcm.ctx.close) {
        var pr = pcm.ctx.close();
        if (pr && pr.catch) pr.catch(function () {});
      }
    } catch (e) {}
  }
  function encodeWav(chunks, totalLen, sampleRate) {
    var dataLen = totalLen * 2;
    var buf = new ArrayBuffer(44 + dataLen);
    var view = new DataView(buf);
    function writeStr(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataLen, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);       // fmt chunk size
    view.setUint16(20, 1, true);        // PCM
    view.setUint16(22, 1, true);        // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true);        // block align
    view.setUint16(34, 16, true);       // bits per sample
    writeStr(36, 'data');
    view.setUint32(40, dataLen, true);
    var off = 44;
    for (var c = 0; c < chunks.length; c++) {
      var ch = chunks[c];
      for (var k = 0; k < ch.length; k++) {
        var s = Math.max(-1, Math.min(1, ch[k]));
        view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        off += 2;
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  /* ---------------- cards UI ---------------- */
  function setStatus(card, text, cls) {
    var el = $('.status', card);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'status' + (cls ? ' ' + cls : '');
  }
  function fmtDur(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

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

  function markSpoken(id, opts) {
    opts = opts || {};
    var prev = state.spoken[id] || {};
    state.spoken[id] = {
      n: (prev.n || 0) + 1,
      last: Date.now(),
      transcript: opts.transcript !== undefined ? opts.transcript : prev.transcript
    };
    saveStateSoon();
    var card = document.getElementById('card-' + id);
    if (card) updateSpokenUI(id, card);
    var dayNo = ITEM_MAP[id] ? ITEM_MAP[id].day : parseInt(id, 10);
    if (dayNo) updateDayProgressUI(dayNo);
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
    if (t) {
      textEl.textContent = t.text;
      textEl.classList.remove('empty');
      tagEl.textContent = t.custom ? '내 정답 문장' : '책 정답';
      noteEl.textContent = t.custom ? '직접 적은 문장으로 비교해요' : '';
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
  }

  function toggleReveal(id, card) {
    var btn = $('.reveal-btn', card);
    var answer = $('.answer', card);
    var on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? '정답 숨기기' : '정답 보기');
    btn.textContent = '💡';
    answer.hidden = !on;
    var compare = $('.compare', card);
    if (on) {
      renderCompare(id, card);
    } else if (compare) {
      compare.hidden = true;
      compare.innerHTML = '';
    }
    var result = $('.result', card);
    if (result && !result.hidden) renderResult(id, card);
  }

  /* ---------------- comparison ---------------- */
  var CONTRACT = {
    "i'm": 'i am', "i've": 'i have', "i'll": 'i will', "i'd": 'i would',
    "you're": 'you are', "you've": 'you have', "you'll": 'you will', "you'd": 'you would',
    "we're": 'we are', "we've": 'we have', "we'll": 'we will', "we'd": 'we would',
    "they're": 'they are', "they've": 'they have', "they'll": 'they will', "they'd": 'they would',
    "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is',
    "what's": 'what is', "who's": 'who is', "there's": 'there is', "here's": 'here is',
    "let's": 'let us', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
    "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
    "won't": 'will not', "can't": 'cannot', "couldn't": 'could not', "shouldn't": 'should not',
    "wouldn't": 'would not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
    "mustn't": 'must not', "ain't": 'is not', "gonna": 'going to', "wanna": 'want to',
    "gotta": 'got to', "it'll": 'it will', "that'll": 'that will', "she'll": 'she will',
    "he'll": 'he will', "this'll": 'this will'
  };
  function normalizeWords(text) {
    var t = String(text || '').toLowerCase().replace(/[’`]/g, "'");
    t = t.replace(/[.,!?;:"“”()\[\]\-–—…~]/g, ' ');
    var out = [];
    t.split(/\s+/).forEach(function (w) {
      if (!w) return;
      w = w.replace(/^'+|'+$/g, '');
      if (!w) return;
      if (CONTRACT[w]) out.push.apply(out, CONTRACT[w].split(' '));
      else out.push(w);
    });
    return out;
  }
  function alignWords(target, said) {
    var n = target.length, m = said.length;
    var i, j;
    var dp = [];
    for (i = 0; i <= n; i++) dp.push(new Array(m + 1).fill(0));
    for (i = n - 1; i >= 0; i--) {
      for (j = m - 1; j >= 0; j--) {
        dp[i][j] = target[i] === said[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    i = 0; j = 0;
    var ops = [];
    while (i < n && j < m) {
      if (target[i] === said[j]) { ops.push({ t: 'ok', w: target[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: 'miss', w: target[i] }); i++; }
      else { ops.push({ t: 'extra', w: said[j] }); j++; }
    }
    while (i < n) { ops.push({ t: 'miss', w: target[i] }); i++; }
    while (j < m) { ops.push({ t: 'extra', w: said[j] }); j++; }
    var merged = [];
    for (var k = 0; k < ops.length; k++) {
      var o = ops[k];
      if (o.t === 'miss' && ops[k + 1] && ops[k + 1].t === 'extra') {
        merged.push({ t: 'diff', w: o.w, said: ops[k + 1].w });
        k++;
      } else merged.push(o);
    }
    return merged;
  }
  function computeMatch(targetText, saidText) {
    var tw = normalizeWords(targetText), sw = normalizeWords(saidText);
    if (!tw.length) return null;
    var ops = alignWords(tw, sw);
    var ok = 0;
    ops.forEach(function (o) { if (o.t === 'ok') ok++; });
    return { ops: ops, ok: ok, total: tw.length, score: ok / tw.length };
  }

  function renderCompare(id, card, saidText) {
    var box = $('.compare', card);
    if (!box) return;
    var target = getTarget(id);
    var said = saidText !== undefined ? String(saidText || '').trim() : sayLabel(id);
    if (!target || !said) { box.hidden = true; box.innerHTML = ''; return; }
    var res = computeMatch(target.text, said);
    if (!res) { box.hidden = true; return; }
    var pct = Math.round(res.score * 100);
    var cls = res.score >= 0.9 ? 'hi' : res.score >= 0.6 ? 'mid' : 'lo';
    var msg = res.score >= 0.9 ? '완벽에 가까워요!' : res.score >= 0.7 ? '좋아요!' : res.score >= 0.4 ? '조금만 더 해볼까요?' : '다시 한번 해볼까요?';
    var chips = res.ops.filter(function (o) { return o.t !== 'extra'; }).map(function (o) {
      if (o.t === 'ok') return '<span class="chip ok">' + esc(o.w) + '</span>';
      if (o.t === 'diff') return '<span class="chip diff">' + esc(o.w) + ' <small>→ ' + esc(o.said) + '</small></span>';
      return '<span class="chip miss">' + esc(o.w) + ' <small>(빠짐)</small></span>';
    }).join('');
    box.innerHTML = '<div class="score-line">일치율 <span class="' + cls + '">' + pct + '%</span> · ' + res.ok + '/' + res.total + ' 단어 일치 <span class="' + cls + '">' + msg + '</span></div>' +
      '<div class="chips">' + chips + '</div>';
    box.hidden = false;
  }

  function gradeWord(targetText, saidText) {
    var res = computeMatch(targetText, saidText);
    if (!res) return '';
    var pct = Math.round(res.score * 100);
    var msg = res.score >= 0.9 ? '아주 좋아요!' : res.score >= 0.7 ? '좋아요!' : res.score >= 0.4 ? '조금만 더!' : '다시 한번 해볼까요?';
    return '일치율 ' + pct + '% (' + res.ok + '/' + res.total + ' 단어) · ' + msg;
  }

  /* ---------------- result block ---------------- */
  function isAnswerRevealed(card) {
    if (card.classList.contains('talk-card')) return allTalkRevealed(card);
    var answer = $('.answer', card);
    return !!answer && !answer.hidden;
  }
  function renderResult(id, card, liveText) {
    var box = $('.result', card);
    if (!box) return;
    var said = String((liveText !== undefined ? liveText : sayLabel(id)) || '').trim();
    if (!said) { box.hidden = true; box.innerHTML = ''; return; }
    var target = getTarget(id);
    var revealed = isAnswerRevealed(card);
    var html = '<div class="said-label">내가 말한 것</div><div class="said">' + esc(said) + '</div>';
    if (target) {
      // Always show the numeric score right away (numbers only, no answer words).
      var res = computeMatch(target.text, said);
      if (res) {
        var pct = Math.round(res.score * 100);
        html += '<div class="hint" style="color:#0a5f92;font-weight:700">일치율 ' + pct + '% · ' + res.ok + '/' + res.total + ' 단어 일치</div>';
      }
      if (!revealed) {
        html += '<div class="hint">💡 버튼을 눌러 정답을 열면 단어별 비교가 나와요.</div>';
      }
    } else if (liveText === undefined) {
      html += '<div class="hint">✏️ 정답 문장을 직접 적어 두면 말한 문장과 비교해 줄게요.</div>';
    }
    box.innerHTML = html;
    box.hidden = false;
    var compare = $('.compare', card);
    if (compare) {
      if (revealed && target) renderCompare(id, card, said);
      else { compare.hidden = true; compare.innerHTML = ''; }
    }
  }

  /* ---------------- recording ---------------- */
  function setRecBtn(card, on, text) {
    var btn = $('.rec-btn', card);
    if (!btn) return;
    btn.classList.toggle('on', !!on);
    btn.textContent = text || (on ? '⏹ 녹음 중지' : '🎙 녹음');
  }
  function setSttBtn(card, on) {
    var btn = $('.stt-btn', card);
    if (!btn) return;
    btn.classList.toggle('on', !!on);
    btn.textContent = on ? '⏹ 인식 중지' : '🎤 말해보기';
  }
  function refreshAudioButtons(id, card) {
    var playBtn = $('.play-btn', card);
    var delBtn = $('.del-btn', card);
    dbGet(id).then(function (rec) {
      var has = !!(rec && rec.blob);
      if (has) memAudio[id] = rec;
      if (playBtn) playBtn.disabled = !has;
      if (delBtn) delBtn.hidden = !has;
    });
  }

  function startRecording(id, card) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      setStatus(card, '이 브라우저에서는 녹음을 지원하지 않아요.', 'err');
      return;
    }
    if (recPending) return;
    recPending = true;
    stopAllMedia(true);
    setStatus(card, '마이크를 준비하고 있어요…', 'info');
    // Wait a beat before getUserMedia so the iOS audio session fully resets
    // after any previous recorder / speech recognition / playback.
    // iOS keeps the mic session busy after SpeechRecognition stops, so wait
    // longer (up to 650ms) right after an SR session.
    var sinceSr = lastSrEndedAt ? (Date.now() - lastSrEndedAt) : 999999;
    var waitMs = Math.max(IOS_AUDIO_RESET_MS, sinceSr < SR_COOLDOWN_MS ? (SR_COOLDOWN_MS - sinceSr) : 0);
    setTimeout(function () {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        recPending = false;
        if (card && !document.body.contains(card)) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        var mime = pickRecMime();
        var recorder = null;
        if (mime) {
          try { recorder = new MediaRecorder(stream, { mimeType: mime }); } catch (e) { recorder = null; }
        }
        if (!recorder) {
          try { recorder = new MediaRecorder(stream); } catch (e2) { stream.getTracks().forEach(function (t) { t.stop(); }); setStatus(card, '녹음을 시작할 수 없어요.', 'err'); return; }
        }
        var rec = { id: id, recorder: recorder, stream: stream, chunks: [], startAt: Date.now(), card: card, discard: false, timer: null, pcm: null };
        rec.pcm = startPcmRecorder(stream);
        activeRec = rec;
        recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) rec.chunks.push(ev.data); };
        recorder.onstop = function () { finalizeRecording(rec); };
        recorder.onerror = function () {
          if (activeRec === rec) rec.discard = true;
          setStatus(card, '녹음 중 문제가 생겼어요. 다시 시도해 주세요.', 'err');
        };
        // 250ms timeslice so audio arrives steadily instead of only at stop()
        var started = false;
        try { recorder.start(250); started = true; } catch (e) {}
        if (!started) { try { recorder.start(); started = true; } catch (e2) {} }
        if (!started) { stopPcmRecorder(rec.pcm, true); stream.getTracks().forEach(function (t) { t.stop(); }); activeRec = null; setStatus(card, '녹음을 시작할 수 없어요.', 'err'); return; }
        card.classList.add('recording');
        setRecBtn(card, true);
        rec.timer = setInterval(function () {
          setStatus(card, '● 녹음 중… ' + fmtDur(Date.now() - rec.startAt) + ' · 버튼을 누르면 멈춰요', 'rec');
        }, 250);
        setStatus(card, '● 녹음 중… 0:00 · 버튼을 누르면 멈춰요', 'rec');
      }).catch(function (err) {
        recPending = false;
        var msg = '마이크 권한이 필요해요. 주소창의 설정에서 마이크를 허용해 주세요.';
        if (err && err.name === 'NotFoundError') msg = '마이크를 찾을 수 없어요.';
        setStatus(card, msg, 'err');
      });
    }, waitMs);
  }
  function stopActiveRecording() {
    if (!activeRec) return;
    var rec = activeRec;
    // Flush what is buffered so far — on iOS Safari data can arrive only late
    try { if (rec.recorder.state === 'recording') rec.recorder.requestData(); } catch (e) {}
    try { if (rec.recorder.state !== 'inactive') rec.recorder.stop(); } catch (e) {}
    stopPcmRecorder(rec.pcm, false);
    lastMediaStopAt = Date.now();
  }
  function finalizeRecording(rec) {
    if (rec.timer) clearInterval(rec.timer);
    stopPcmRecorder(rec.pcm, false);
    try { rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    if (activeRec === rec) activeRec = null;
    lastMediaStopAt = Date.now();
    var card = rec.card || document.getElementById('card-' + rec.id);
    if (card) {
      card.classList.remove('recording');
      setRecBtn(card, false);
    }
    if (rec.discard) {
      if (rec.pcm) { rec.pcm.buffers = []; rec.pcm.length = 0; }
      return;
    }
    var dur = Date.now() - rec.startAt;
    var finished = false;
    function save() {
      if (finished) return;
      finished = true;
      var btype = rec.recorder.mimeType || (rec.chunks[0] && rec.chunks[0].type) || 'audio/mp4';
      var blob = new Blob(rec.chunks, { type: btype });
      if (!blob.size) {
        // MediaRecorder produced nothing (seen on iOS Safari right after
        // SpeechRecognition) — fall back to the WebAudio PCM recording as WAV.
        var pcm = rec.pcm;
        if (pcm && pcm.length > 0) {
          try {
            var wav = encodeWav(pcm.buffers, pcm.length, pcm.sampleRate);
            if (wav && wav.size > 44) blob = wav;
          } catch (e) {}
          pcm.buffers = [];
          pcm.length = 0;
        }
      }
      if (!blob.size) {
        if (card) setStatus(card, '녹음이 비어 있어요. 다시 시도해 주세요.', 'err');
        return;
      }
      dbPut({ id: rec.id, blob: blob, mime: blob.type, updatedAt: Date.now(), duration: dur }).then(function () {
        if (card) {
          setStatus(card, '녹음 저장됨 · ' + fmtDur(dur), '');
          refreshAudioButtons(rec.id, card);
        }
        markSpoken(rec.id, { type: 'record' });
      });
    }
    if (rec.chunks.length) {
      save();
    } else {
      // On iOS WebKit the last dataavailable can land just after onstop — give it a moment
      if (card) setStatus(card, '녹음을 마무리하고 있어요…', 'info');
      setTimeout(save, 120);
    }
  }

  /* ---------------- speech recognition ---------------- */
  function startSTT(id, card) {
    if (!SR) {
      setStatus(card, '이 브라우저는 음성 인식을 지원하지 않아요. 🎙 녹음으로 연습해 보세요.', 'err');
      return;
    }
    stopAllMedia(true);
    var st = { id: id, rec: null, finalText: '', interimText: '', lastLive: '', card: card, error: null, ended: false, finished: false };
    var rec;
    try { rec = new SR(); } catch (e) { setStatus(card, '음성 인식을 시작할 수 없어요.', 'err'); return; }
    st.rec = rec;
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    activeSR = st;
    rec.onstart = function () {
      card.classList.add('listening');
      setSttBtn(card, true);
      setStatus(card, '🎧 듣고 있어요… 영어로 말해 보세요.', 'info');
    };
    rec.onresult = function (ev) {
      var fin = '', inter = '';
      // Rebuild from the full result list so repeated / re-sent events never duplicate words.
      for (var i = 0; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) fin += r[0].transcript + ' ';
        else inter += r[0].transcript + ' ';
      }
      st.finalText = fin.trim();
      st.interimText = inter.trim();
      var live = (st.finalText + ' ' + st.interimText).trim();
      if (live) st.lastLive = live;
      if (st.ended) {
        // iOS Safari can deliver the last result after onend (especially when
        // the user taps 인식 중지) — save it and render the score now.
        if (live) finishRecognition(st, live);
        return;
      }
      if (live) renderResult(id, card, live);
    };
    rec.onerror = function (ev) { st.error = ev && ev.error ? ev.error : 'unknown'; lastSrEndedAt = Date.now(); };
    rec.onend = function () {
      st.ended = true;
      lastSrEndedAt = Date.now();
      if (activeSR === st) activeSR = null;
      card.classList.remove('listening');
      setSttBtn(card, false);
      if (st.discard) { setStatus(card, '', ''); return; }
      var said = (st.finalText || st.interimText || st.lastLive || '').trim();
      if (said) {
        finishRecognition(st, said);
      } else {
        var map = {
          'not-allowed': '마이크 권한이 필요해요. 주소창의 설정에서 마이크를 허용해 주세요.',
          'service-not-allowed': '마이크 권한이 필요해요.',
          'no-speech': '잘 안 들렸어요. 다시 말해 볼래요?',
          'audio-capture': '마이크를 찾을 수 없어요.',
          'network': '음성 인식 서버에 연결하지 못했어요. 잠시 후 다시 해 주세요.',
          'aborted': '인식을 멈췄어요.'
        };
        setStatus(card, map[st.error] || '음성 인식에 실패했어요. 다시 시도해 주세요.', st.error === 'aborted' ? 'info' : 'err');
        if (sayLabel(id)) {
          renderResult(id, card);
        } else {
          var box = $('.result', card);
          if (box) { box.hidden = true; box.innerHTML = ''; }
        }
      }
    };
    try { rec.start(); } catch (e) { activeSR = null; setStatus(card, '음성 인식을 시작할 수 없어요. 다시 시도해 주세요.', 'err'); }
  }
  function finishRecognition(st, said) {
    said = String(said || '').replace(/\s+/g, ' ').trim();
    if (!said) return;
    state.transcripts[st.id] = { said: said, at: Date.now() };
    saveStateSoon();
    if (!st.finished) {
      st.finished = true;
      markSpoken(st.id, { type: 'stt', transcript: said });
    }
    var card = st.card || document.getElementById('card-' + st.id);
    if (!card) return;
    setStatus(card, '', '');
    renderResult(st.id, card);
  }

  /* ---------------- playback ---------------- */
  function startPlay(id, rec, card) {
    stopPlayer();
    playingUrl = URL.createObjectURL(rec.blob);
    playingId = id;
    player.src = playingUrl;
    setPlayBtn(card, true);
    player.onended = function () { setPlayBtn(card, false); stopPlayer(); };
    try {
      var pr = player.play();
      if (pr && pr.catch) pr.catch(function () { setPlayBtn(card, false); setStatus(card, '녹음을 재생할 수 없어요.', 'err'); });
    } catch (e) { setPlayBtn(card, false); setStatus(card, '녹음을 재생할 수 없어요.', 'err'); }
  }
  function playRecording(id, card) {
    if (playingId === id) { stopPlayer(); setPlayBtn(card, false); return; }
    stopAllMedia(true);
    var cached = memAudio[id];
    if (cached && cached.blob) { startPlay(id, cached, card); return; }
    dbGet(id).then(function (rec) {
      if (!rec || !rec.blob) { setStatus(card, '저장된 녹음이 없어요.', 'err'); return; }
      memAudio[id] = rec;
      startPlay(id, rec, card);
    });
  }
  function setPlayBtn(card, on) {
    var btn = $('.play-btn', card);
    if (!btn) return;
    btn.textContent = on ? '⏸ 멈춤' : '▶ 재생';
  }

  /* ---------------- rendering: day view ---------------- */
  function videoHtml(day) {
    if (day.video) {
      var embed = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(day.video) + '?rel=0';
      var watch = 'https://www.youtube.com/watch?v=' + encodeURIComponent(day.video);
      return '<div class="video-box"><details id="videoDetails" data-src="' + esc(embed) + '">' +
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
          '<button class="mini-btn edit-btn" type="button" aria-label="정답 문장 적기">✏️ 정답 문장 적기</button>' +
          '<button class="mini-btn reset-btn" type="button" hidden>기본값으로</button>' +
        '</div>' +
        '<div class="edit-area" hidden>' +
          '<textarea rows="2" placeholder="영어 정답 문장을 적어 보세요 (저장하면 이 기기에 남아요)"></textarea>' +
          '<div class="edit-btns"><button class="save-en" type="button">저장</button><button class="cancel-en" type="button">취소</button></div>' +
        '</div>' +
        '<div class="compare" hidden></div>' +
      '</div>' +
      '<div class="actions">' +
        '<button class="act rec rec-btn" type="button">🎙 녹음</button>' +
        '<button class="act play play-btn" type="button" disabled>▶ 재생</button>' +
        '<button class="act stt stt-btn" type="button">🎤 말해보기</button>' +
        '<button class="act del del-btn" type="button" aria-label="녹음 삭제" hidden>🗑</button>' +
      '</div>' +
      '<div class="status"></div>' +
      '<div class="result" hidden></div>' +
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
      saveStateSoon();
      editArea.hidden = true;
      renderAnswerText(id, card);
      renderCompare(id, card);
      renderResult(id, card);
      setStatus(card, v ? '정답 문장을 저장했어요.' : '', v ? 'info' : '');
    });
    $('.reset-btn', card).addEventListener('click', function () {
      delete state.customEn[id];
      saveStateSoon();
      renderAnswerText(id, card);
      renderCompare(id, card);
      renderResult(id, card);
      setStatus(card, '', '');
    });

    $('.rec-btn', card).addEventListener('click', function () {
      if (activeRec && activeRec.id === id && activeRec.recorder.state !== 'inactive') { stopActiveRecording(); return; }
      startRecording(id, card);
    });
    $('.play-btn', card).addEventListener('click', function () { playRecording(id, card); });
    $('.stt-btn', card).addEventListener('click', function () {
      if (activeSR && activeSR.id === id) { stopSR(); return; }
      startSTT(id, card);
    });
    $('.del-btn', card).addEventListener('click', function () {
      if (!window.confirm('이 문장의 녹음을 지울까요?')) return;
      dbDel(id).then(function () {
        if (playingId === id) stopPlayer();
        refreshAudioButtons(id, card);
        setStatus(card, '녹음을 지웠어요.', '');
      });
    });

    renderAnswerText(id, card);
    var said = sayLabel(id);
    if (said) renderResult(id, card);
    refreshAudioButtons(id, card);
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
      '<div class="compare" hidden></div>' +
      '<div class="actions">' +
        '<button class="act rec rec-btn" type="button">🎙 녹음</button>' +
        '<button class="act play play-btn" type="button" disabled>▶ 재생</button>' +
        '<button class="act stt stt-btn" type="button">🎤 말해보기</button>' +
        '<button class="act del del-btn" type="button" aria-label="녹음 삭제" hidden>🗑</button>' +
      '</div>' +
      '<div class="status"></div>' +
      '<div class="result" hidden></div>' +
      (totalN > 0 ? '<span class="spoken-flag">✅ 말해봄' + (totalN > 1 ? ' ×' + totalN : '') + '</span>' : '') +
    '</article>';
  }

  function renderTalkLineAnswer(lineId, lineEl) {
    var t = getLineTarget(lineId);
    var textEl = $('.answer-text', lineEl);
    var tagEl = $('.answer-tag', lineEl);
    var noteEl = $('.answer-note', lineEl);
    var resetBtn = $('.reset-btn', lineEl);
    if (!textEl) return;
    if (t) {
      textEl.textContent = t.text;
      textEl.classList.remove('empty');
      tagEl.textContent = t.custom ? '내 정답 문장' : '책 정답';
      noteEl.textContent = t.custom ? '직접 적은 문장으로 비교해요' : '';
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
  function renderTalkCompareIfVisible(card) {
    var box = $('.compare', card);
    if (!box) return;
    var id = card.getAttribute('data-id');
    if (!allTalkRevealed(card) || !sayLabel(id) || !getTarget(id)) {
      box.hidden = true;
      box.innerHTML = '';
    } else {
      renderCompare(id, card);
    }
    var result = $('.result', card);
    if (result && !result.hidden) renderResult(id, card);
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
    renderTalkCompareIfVisible(card);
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
        renderTalkCompareIfVisible(card);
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
        saveStateSoon();
        editArea.hidden = true;
        renderTalkLineAnswer(lineId, lineEl);
        renderTalkCompareIfVisible(card);
      });
      $('.reset-btn', lineEl).addEventListener('click', function () {
        delete state.customEn[lineId];
        saveStateSoon();
        renderTalkLineAnswer(lineId, lineEl);
        renderTalkCompareIfVisible(card);
      });
      renderTalkLineAnswer(lineId, lineEl);
    });

    $('.talk-all-btn', card).addEventListener('click', function () { toggleAllTalkAnswers(card); });

    $('.rec-btn', card).addEventListener('click', function () {
      if (activeRec && activeRec.id === id && activeRec.recorder.state !== 'inactive') { stopActiveRecording(); return; }
      startRecording(id, card);
    });
    $('.play-btn', card).addEventListener('click', function () { playRecording(id, card); });
    $('.stt-btn', card).addEventListener('click', function () {
      if (activeSR && activeSR.id === id) { stopSR(); return; }
      startSTT(id, card);
    });
    $('.del-btn', card).addEventListener('click', function () {
      if (!window.confirm('이 대화문의 녹음을 지울까요?')) return;
      dbDel(id).then(function () {
        if (playingId === id) stopPlayer();
        refreshAudioButtons(id, card);
        setStatus(card, '녹음을 지웠어요.', '');
      });
    });

    var said = sayLabel(id);
    if (said) renderResult(id, card);
    refreshAudioButtons(id, card);
  }

  function renderDay(dayNo) {
    stopAllMedia(true);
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
      '<p class="footnote">정답 문장은 💡 버튼을 누를 때만 보여요. 🎙 녹음과 🎤 말해보기(음성인식)는 한 번에 하나씩 써 주세요.<br>녹음은 이 기기(브라우저 저장소)에만 저장돼요.</p>';

    // lazy-load the youtube iframe when opened
    var vd = document.getElementById('videoDetails');
    if (vd) {
      vd.addEventListener('toggle', function () {
        if (vd.open && !vd.dataset.loaded) {
          vd.dataset.loaded = '1';
          var frame = document.createElement('iframe');
          frame.src = vd.dataset.src;
          frame.title = 'Day ' + dayNo + ' 강의 영상';
          frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
          frame.allowFullscreen = true;
          frame.referrerPolicy = 'strict-origin-when-cross-origin';
          frame.loading = 'lazy';
          document.getElementById('videoRatio').appendChild(frame);
        }
      });
    }

    $all('.card', app).forEach(function (card) {
      if (card.classList.contains('talk-card')) bindTalkCard(card); else bindCard(card);
    });
    var sbtn = document.getElementById('dayStudyBtn');
    if (sbtn) sbtn.addEventListener('click', function () { addStudyToday(dayNo); });
    var schips = document.getElementById('dayStudyChips');
    if (schips) bindStudyChips(dayNo, schips);
  }

  /* ---------------- rendering: home ---------------- */
  var searchQuery = '';
  var studyFilter = 'all'; // all | studied | unstudied
  function renderHome() {
    stopAllMedia(true);
    var top = document.getElementById('topbar');
    top.innerHTML = '<div class="topbar-inner"><div class="brand"><b>빨모쌤의 영어회화 기초표현 100</b><small>말하기 연습 · DAY 001–100</small></div></div>';

    var o = overallCounts();
    var pct = o.total ? Math.round(100 * o.done / o.total) : 0;
    var st = studyStats();
    var spct = DAYS.length ? Math.round(100 * st.days / DAYS.length) : 0;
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
        '<div class="overall"><div class="overall-row"><span>전체 진행률</span><span>' + o.done.toLocaleString() + ' / ' + o.total.toLocaleString() + ' 항목</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div></div>' +
        '<div class="overall study-overview"><div class="overall-row"><span>📚 공부한 Day</span><span>' + st.days + ' / ' + DAYS.length + ' · 총 ' + st.total + '회</span></div>' +
        '<div class="bar study-bar"><i style="width:' + spct + '%"></i></div></div>' +
      '</section>' +
      recentHtml +
      '<div class="search-wrap"><span class="ic">🔎</span><input id="searchInput" type="search" inputmode="search" enterkeyhint="search" placeholder="Day 번호 · 제목 · 문장 검색 (예: 방금, 12, 추천)" value="' + esc(searchQuery) + '" aria-label="Day 검색"></div>' +
      '<div class="study-filter" role="group" aria-label="공부 여부로 거르기">' +
        '<button type="button" class="fbtn' + (studyFilter === 'all' ? ' on' : '') + '" data-filter="all" aria-pressed="' + (studyFilter === 'all' ? 'true' : 'false') + '">전체</button>' +
        '<button type="button" class="fbtn' + (studyFilter === 'studied' ? ' on' : '') + '" data-filter="studied" aria-pressed="' + (studyFilter === 'studied' ? 'true' : 'false') + '">✓ 공부함</button>' +
        '<button type="button" class="fbtn' + (studyFilter === 'unstudied' ? ' on' : '') + '" data-filter="unstudied" aria-pressed="' + (studyFilter === 'unstudied' ? 'true' : 'false') + '">미학습</button>' +
      '</div>' +
      '<div class="search-info" id="searchInfo"></div>' +
      '<div class="day-grid" id="dayGrid"></div>';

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
    updateDayList();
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
  window.addEventListener('pagehide', function () { stopAllMedia(true); saveStateNow(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { stopRecorder(true); stopSR(true); } });
  route();
})();
