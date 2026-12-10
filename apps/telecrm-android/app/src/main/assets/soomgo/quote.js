/* 자동 생성 — tools/soomgo-extension/scripts/build_app_quote.py. 직접 고치지 말 것 */
(function(){
if (window.__cbSgQuoteReady) return;
window.__cbSgQuoteReady = true;
/* 숨고 고객 요청 읽은 것 다듬기 — 숨고 연동 프로그램(tools/soomgo-bridge/automation)과 같은 규칙을 그대로 옮김.
   soomgo_text_filters.py · customer_request.py · chat_room.py · chat_name_match.py · chat_address_match.py · call_modal.py */
var SGP = (function () {
  var BOILERPLATE = ['브레이브모바일', '통신판매중개자', '거래당사자', '공공기관 사칭', '100% 사기', '전자세금계산서', '공식 번호로 직접 확인'];
  var UI_CHROME = new Set([
    '고객 요청', '고객 요청 보기', '요청 상세', '알림 끄기', '신고하기', '채팅방 나가기', '인터넷', '프로필 관리', '받은 견적',
    '마이페이지', '고용 요청', '숨고페이 요청', '일정 등록', '전체보기', '고수 프로필 보기', '프로필', '채팅 메시지 검색하기',
    '보낸견적 확인하러 가기',
  ]);
  var SIDEBAR = ['프로필 관리', '받은 견적', '마이페이지', '채팅방 나가기', '고객님이 견적을 읽었습니다', '고객님이 견적을 확인',
    '견적을 읽었습니다', '채팅 메시지 검색하기', '숨고 알리미', '직접 거래는 사기', '피싱 위험'];
  var CHAT_LINE = /^\d{1,2}:\d{2}$|^\d{1,2}:\d{2}\s*$|채팅\d+\+|^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}/;
  var REQUEST_SIGNAL = /평|방\s*개수|화장실|베란다|입주|이사|아파트|빌라|원룸|오피스|지역|주소|희망일|원하는\s*날짜|\?/;
  var REGION_BAD = /브레이브|통신판매|사기|기관|주식|거래당|세금계산서|확인하세요|개별 판매/;
  var REGION_HINT = /^[가-힣0-9\s·\-]+(?:시|군|구)(?:\s+[가-힣0-9\s·\-]+(?:구|동|읍|면|리|로|길))?/;

  var DATE_RE = /(\d{4}-\d{2}-\d{2})/;
  var DATE_Q = /희망일|원하는\s*날짜|청소\s*날짜|이사\s*날짜|입주\s*날짜|날짜|언제|일정|희망\s*하|원하시는\s*날|원하는\s*날/;
  // 소수점 평수(24.5평)를 「5」로 자르지 않게 숫자 전체를 잡는다
  var PYEONG_ANSWER = /(\d{1,4}(?:\.\d+)?)\s*평/;
  var PYEONG_BARE = /^(\d{1,4}(?:\.\d+)?)$/;
  var AREA_IN_TEXT = /\d\s*(?:평|㎡|m²|m2|제곱|평방|헤베)/i;

  /** 면적을 묻는 질문인가 — 「평일」 질문은 아니다. CRM(crmSoomgoImport.ts soomgoAreaQuestionScore)과 같은 말을 본다. */
  function isAreaQuestion(q) {
    var t = s(q).replace(/평일/g, '');
    if (!t || /^\d/.test(t)) return false; // 「27평」 같은 답은 질문이 아니다
    if (/희망/.test(t) && !/평수|평형|면적/.test(t)) return false;
    return /평수|평형|면적|실평|몇\s*평|평\s*\(|크기|넓이|평을|평인|평이/.test(t) || /평$/.test(t);
  }

  /** 면적 답 — 고객이 적은 글 그대로 둔다(공급·전용·㎡·평대는 CRM 이 판단). 숫자가 없으면 버린다. */
  function areaAnswer(a) {
    var t = s(a).replace(/\s+/g, ' ');
    if (!t || !/\d/.test(t)) return null;
    return t.slice(0, 60);
  }
  var COUNT_ANSWER = /(\d{1,2})/;

  function s(v) { return v == null ? '' : String(v).trim(); }

  function isBoilerplate(text) {
    var t = s(text);
    if (!t) return true;
    if (UI_CHROME.has(t)) return true;
    for (var i = 0; i < BOILERPLATE.length; i++) if (t.indexOf(BOILERPLATE[i]) >= 0) return true;
    for (var j = 0; j < SIDEBAR.length; j++) if (t.indexOf(SIDEBAR[j]) >= 0) return true;
    if (/^\d{4}년\s*\d{1,2}월\s*\d{1,2}일\s*(?:월|화|수|목|금|토|일)?요일?$/.test(t)) return true;
    if (CHAT_LINE.test(t)) return true;
    if (/\d{1,2}:\d{2}\s*$/.test(t) && t.length < 48) return true;
    if (t.length > 100 && (t.indexOf('통신판매') >= 0 || t.indexOf('사기입니다') >= 0)) return true;
    return false;
  }

  function isChatScrapeMemo(text) {
    var t = s(text);
    if (!t) return false;
    var lines = t.split('\n').map(s).filter(Boolean);
    if (lines.length < 2) return false;
    var hits = 0;
    lines.forEach(function (line) {
      if (isBoilerplate(line)) hits++;
      else if (CHAT_LINE.test(line)) hits++;
      else if (/\d{1,2}:\d{2}/.test(line) && line.length < 64) hits++;
      else if (/010[-\s]?\d{4}/.test(line)) hits++;
      else if (['백만원', '현금가', '전화한번', '숨고 알리미', '피싱'].some(function (m) { return line.indexOf(m) >= 0; })) hits++;
    });
    return hits >= 2;
  }

  function isSidebarNavMemo(text) {
    var t = s(text);
    if (!t) return false;
    var hits = SIDEBAR.filter(function (m) { return t.indexOf(m) >= 0; }).length;
    if (hits >= 2) return true;
    var lines = t.split('\n').map(s).filter(Boolean);
    if (!lines.length) return false;
    var nav = lines.filter(isBoilerplate).length;
    return nav >= 2 && nav >= Math.max(2, Math.floor(lines.length / 2));
  }

  function isPlausibleRegion(text) {
    var t = s(text);
    if (!t || isBoilerplate(t)) return false;
    if (t.length < 4 || t.length > 40) return false;
    if (REGION_BAD.test(t)) return false;
    return REGION_HINT.test(t);
  }

  function filterMemoLines(lines) {
    return (lines || []).map(s).filter(function (l) { return l && !isBoilerplate(l); });
  }

  function cleanPairCount(data) {
    var pairs = data && Array.isArray(data.requestPairs) ? data.requestPairs : [];
    var n = 0;
    pairs.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var q = s(it.question), a = s(it.answer);
      if (isBoilerplate(a) && isBoilerplate(q)) return;
      if (!a) return;
      n++;
    });
    return n;
  }

  function hasMeaningful(data) {
    if (!data) return false;
    var clean = cleanPairCount(data);
    if (clean >= 2) return true;
    if (data.roomCount && data.pyeong) return true;
    if (data.region && data.customerName && clean >= 1) return true;
    if (data.serviceType && data.buildingType && clean >= 1) return true;
    var memo = s(data.requestMemo);
    if (memo && !isSidebarNavMemo(memo) && !isChatScrapeMemo(memo) && REQUEST_SIGNAL.test(memo)) return true;
    return false;
  }

  function isGarbage(data) {
    if (!data) return true;
    var region = s(data.region), memo = s(data.requestMemo), raw = s(data.requestRawText);
    if (region && !isPlausibleRegion(region)) return true;
    if (memo && isBoilerplate(memo.split('\n')[0])) return true;
    if (memo && isSidebarNavMemo(memo)) return true;
    if (memo.indexOf('브레이브모바일') >= 0 && raw.indexOf('요청 상세') < 0) return true;
    if (raw.indexOf('프로필 관리') >= 0 && raw.indexOf('마이페이지') >= 0 && !hasMeaningful(data)) return true;
    var clean = cleanPairCount(data);
    if (clean === 0 && memo && isSidebarNavMemo(memo)) return true;
    if (clean === 0 && !['pyeong', 'region', 'customerName', 'serviceType', 'roomCount', 'preferredDate', 'buildingType', 'bathroomCount', 'verandaCount']
      .some(function (k) { return data[k]; })) return true;
    return false;
  }

  function isComplete(data) {
    if (!data) return false;
    var pairs = cleanPairCount(data);
    if (pairs >= 2) return true;
    if (pairs >= 1 && ['pyeong', 'roomCount', 'serviceType', 'preferredDate', 'region', 'buildingType'].some(function (k) { return data[k]; })) return true;
    if (data.customerName && data.region && data.pyeong) return true;
    if (pairs >= 1 && data.customerName) return true;
    return false;
  }

  function mergePayload(base, newer) {
    var out = Object.assign({}, base);
    Object.keys(newer || {}).forEach(function (k) {
      var v = newer[k];
      if (v == null) return;
      if (typeof v === 'string' && !v.trim()) return;
      if (k === 'requestPairs' && Array.isArray(v)) {
        if (cleanPairCount({ requestPairs: v }) >= cleanPairCount(out)) out[k] = v;
        return;
      }
      out[k] = v;
    });
    return out;
  }

  function buildMemo(data) {
    if (!data) return null;
    var memo = s(data.requestMemo);
    if (memo && !isSidebarNavMemo(memo) && !isChatScrapeMemo(memo)) return memo;
    var pairs = Array.isArray(data.requestPairs) ? data.requestPairs : null;
    if (!pairs) return null;
    var lines = [];
    pairs.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var q = s(it.question), a = s(it.answer);
      if (!a || isBoilerplate(a)) return;
      if (q && isBoilerplate(q)) return;
      lines.push(q ? q + '\n' + a : a);
    });
    var f = filterMemoLines(lines);
    return f.length ? f.join('\n\n').slice(0, 3000) : null;
  }

  function dateFromPairs(pairs) {
    for (var i = 0; i < (pairs || []).length; i++) {
      var q = s(pairs[i].question), a = s(pairs[i].answer);
      if (!q && !a) continue;
      if (!DATE_Q.test(q) && !DATE_Q.test(a) && q.indexOf('날짜') < 0 && q.indexOf('희망') < 0) continue;
      var m = (q + ' ' + a).trim().match(DATE_RE);
      if (m) return m[1];
    }
    return null;
  }

  function dateFromTexts(texts) {
    for (var i = 0; i < (texts || []).length; i++) {
      var raw = texts[i];
      if (!raw) continue;
      var lines = String(raw).split('\n');
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j].trim();
        if (!line || isBoilerplate(line)) continue;
        if (/^\d{1,2}:\d{2}/.test(line)) continue;
        if (!DATE_Q.test(line) && line.indexOf('날짜') < 0 && line.indexOf('희망') < 0) continue;
        var m = line.match(/[:：]\s*(\d{4}-\d{2}-\d{2})/) || line.match(DATE_RE);
        if (m) return m[1];
      }
    }
    return null;
  }

  function parseCount(raw) {
    if (raw == null) return null;
    if (typeof raw === 'number') return raw >= 0 && raw <= 99 ? raw : null;
    var t = s(raw);
    if (!t || /없|무|해당\s*없|0개/.test(t)) return null;
    var m = t.match(COUNT_ANSWER);
    if (!m) return null;
    var n = parseInt(m[1], 10);
    return n >= 0 && n <= 99 ? n : null;
  }

  function parsePairs(pairs) {
    var r = {
      serviceType: null, buildingType: null, roomCount: null, bathroomCount: null, verandaCount: null, spaceItems: null,
      extraServices: null, pyeong: null, preferredDate: null, region: null, inquiryNote: null, requestMemo: null,
    };
    var memoLines = [];
    (pairs || []).forEach(function (it) {
      var q = s(it.question), a = s(it.answer);
      if (!a || isBoilerplate(a)) return;
      if (q && isBoilerplate(q)) return;
      memoLines.push(q ? q + '\n' + a : a);
      var pm;
      if (q.indexOf('서비스') >= 0 && q.indexOf('추가') < 0 && (q.indexOf('원하') >= 0 || q.indexOf('종류') >= 0)) r.serviceType = a;
      else if (q.indexOf('건물') >= 0 || q.indexOf('주거') >= 0) r.buildingType = a;
      // 「방 개수를 선택해주세요」·새 양식 「방은 몇 개인가요?」 (화장실·베란다 질문은 아님)
      else if ((q.indexOf('방 개수') >= 0 || /방은|방이\s*몇|방\s*수/.test(q) || (/방$/.test(q) && q.indexOf('화') < 0)) && !/화장실|베란다/.test(q)) r.roomCount = a;
      else if (q.indexOf('화장실') >= 0) r.bathroomCount = a;
      else if (q.indexOf('베란다') >= 0) r.verandaCount = a;
      else if (q.indexOf('공간') >= 0 && (q.indexOf('항목') >= 0 || q.indexOf('카테고리') >= 0)) r.spaceItems = a;
      else if (q.indexOf('추가') >= 0 && q.indexOf('서비스') >= 0) r.extraServices = a;
      else if (isAreaQuestion(q)) {
        // 면적 질문은 처음 것만 — 뒤의 다른 질문이 덮지 않게
        if (!r.pyeong) r.pyeong = areaAnswer(a);
      } else if (q.indexOf('희망일') >= 0 || q.indexOf('날짜') >= 0 || q.indexOf('원하는 날짜') >= 0) {
        var dm = (q + ' ' + a).trim().match(DATE_RE);
        r.preferredDate = dm ? dm[1] : a || null;
      } else if ((q.indexOf('날짜') >= 0 || q.indexOf('희망') >= 0) && !r.preferredDate) {
        var dq = q.match(DATE_RE);
        if (dq) r.preferredDate = dq[1];
      } else if (/지역|주소|위치|어디|거주/.test(q)) {
        if (isPlausibleRegion(a)) r.region = a;
      } else if (q.indexOf('문의') >= 0) r.inquiryNote = a;
      else if (!q) {
        if (/입주|이사/.test(a) && !r.serviceType) r.serviceType = a;
        else if (/아파트|빌라|주택|오피스/.test(a) && !r.buildingType) r.buildingType = a;
        else if (PYEONG_ANSWER.test(a) && !r.pyeong) r.pyeong = areaAnswer(a);
      }
    });
    var pd = dateFromPairs(pairs);
    if (pd && !r.preferredDate) r.preferredDate = pd;
    if (memoLines.length) r.requestMemo = filterMemoLines(memoLines).join('\n\n').slice(0, 3000);
    else if ((pairs || []).length) {
      var built = buildMemo({ requestPairs: pairs });
      if (built) r.requestMemo = built;
    }
    if (!r.region) {
      for (var i = 0; i < (pairs || []).length; i++) {
        var a2 = s(pairs[i].answer);
        if (!a2 || isBoilerplate(a2)) continue;
        if (isPlausibleRegion(a2)) { r.region = a2; break; }
        if (!r.serviceType && /입주|이사|청소/.test(a2)) r.serviceType = a2;
        if (!r.preferredDate) {
          var q2 = s(pairs[i].question);
          if (DATE_Q.test(q2) || q2.indexOf('날짜') >= 0 || q2.indexOf('희망') >= 0) {
            var dm2 = a2.match(DATE_RE) || q2.match(DATE_RE);
            if (dm2) r.preferredDate = dm2[1];
          }
        }
        // 면적 질문이 없으면, 질문 없이 「24평」처럼 적힌 답만 본다 (다른 질문 답의 숫자는 쓰지 않는다)
        if (!r.pyeong && !s(pairs[i].question) && PYEONG_ANSWER.test(a2)) r.pyeong = areaAnswer(a2);
      }
    }
    return r;
  }

  /** extract_request_modal 의 다듬기 부분 (화면에서 읽은 raw → 정리) */
  function shapeRequestRaw(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var pairs = Array.isArray(raw.pairs) ? raw.pairs : [];
    var p = parsePairs(pairs);
    if (s(raw.customerName)) p.customerName = s(raw.customerName);
    if (s(raw.region) && !p.region && isPlausibleRegion(s(raw.region))) p.region = s(raw.region);
    if (s(raw.preferredDate) && !p.preferredDate) p.preferredDate = s(raw.preferredDate);
    // 화면 글 전체에서 처음 나온 「N평」(raw.pyeong)은 다른 질문·안내 문구 숫자일 수 있어 쓰지 않는다.
    // 질문·답을 못 읽었을 때만 화면 글에서 면적 질문 바로 다음 줄을 본다.
    if (!p.pyeong && !pairs.length) p.pyeong = areaFromRawText(raw.rawText);
    p.requestPairs = pairs;
    p.requestRawText = String(raw.rawText || '').slice(0, 4000);
    if (!p.preferredDate) {
      var pd = dateFromPairs(pairs);
      if (pd) p.preferredDate = pd;
    }
    if (isGarbage(p) && !(hasMeaningful(p) || p.customerName || p.pyeong)) return null;
    return p;
  }

  function areaFromRawText(text) {
    var lines = String(text || '').split('\n').map(s).filter(Boolean);
    for (var i = 0; i < lines.length - 1; i++) {
      if (!isAreaQuestion(lines[i])) continue;
      var next = lines[i + 1];
      if (isBoilerplate(next) || isAreaQuestion(next)) continue;
      if (AREA_IN_TEXT.test(next) || PYEONG_BARE.test(next)) return areaAnswer(next);
    }
    return null;
  }

  // ── 채팅방 글에서 전화·평수·주소 ──
  function digitsPhone(raw) {
    var d = String(raw).replace(/\D/g, '');
    if (d.length >= 10 && d.indexOf('01') === 0) {
      if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
      if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    }
    return d;
  }
  function fieldsFromTexts(texts) {
    var joined = (texts || []).filter(Boolean).join('\n');
    var phone = null;
    var re = /01[016789][-\s]?\d{3,4}[-\s]?\d{4}/g, m;
    while ((m = re.exec(joined))) {
      phone = digitsPhone(m[0]);
      if (phone.replace(/\D/g, '').length >= 10) break;
    }
    // 채팅 글의 「N평」은 우리 견적 안내·다른 방 미리보기 숫자가 섞여 평수로 쓰지 않는다 (요청서 면적 답만 쓴다)
    var address = null;
    var ADDR = /[가-힣]{2,}(?:시|군|구|동|로|길|아파트|APT|apt|빌라|타운)/;
    for (var i = 0; i < (texts || []).length; i++) {
      var line = texts[i];
      if (isBoilerplate(line)) continue;
      if (ADDR.test(line) && line.length >= 6 && (isPlausibleRegion(line) || line.length <= 40)) {
        address = line.trim().slice(0, 200);
        break;
      }
    }
    return { phone: phone, pyeong: null, address: address, memo: null };
  }
  function needsPhoneConsult(texts) {
    var j = (texts || []).filter(Boolean).join('\n');
    if (/전화상담을\s*요청했습니다|전화상담\s*요청\s*완료/i.test(j)) return false;
    return /승인\s*시\s*전화\s*상담|전화상담이\s*가능/i.test(j);
  }

  // ── 안심번호 ──
  function formatSafePhone(raw) {
    var d = String(raw).replace(/\D/g, '');
    if (d.length === 11 && d.indexOf('050') === 0) return d.slice(0, 4) + '-' + d.slice(4, 8) + '-' + d.slice(8);
    if (d.length === 12 && d.indexOf('050') === 0) return d.slice(0, 4) + '-' + d.slice(4, 8) + '-' + d.slice(8);
    return String(raw).trim();
  }
  function safePhoneFromText(text) {
    var re = /050\d[-\s]?\d{3,4}[-\s]?\d{4}/g, m;
    while ((m = re.exec(String(text || '')))) {
      var f = formatSafePhone(m[0]);
      if (f.replace(/\D/g, '').length >= 10) return f;
    }
    return null;
  }

  // ── 채팅 목록 이름·주소 맞추기 ──
  function normQuery(v) {
    return String(v || '').trim().replace(/\s+/g, ' ').replace(/^내\s*고용\s*/i, '').toLowerCase();
  }
  function queryAliases(nickname, customerName) {
    var out = [];
    [nickname, customerName].forEach(function (raw) {
      var n = normQuery(raw);
      if (n.length >= 2 && out.indexOf(n) < 0) out.push(n);
    });
    return out;
  }
  var SIDO = [['경기', '경기도'], ['충북', '충청북도'], ['충남', '충청남도'], ['전북', '전북특별자치도'], ['전남', '전라남도'],
    ['경북', '경상북도'], ['경남', '경상남도'], ['강원', '강원특별자치도'], ['제주', '제주특별자치도']];
  function regionText(sr) {
    var raw = s(sr);
    if (!raw) return '';
    if (raw.indexOf('•') >= 0 || raw.indexOf('·') >= 0) raw = raw.split(/[•·]/).slice(1).join('·').trim() || raw;
    return raw.replace(/^(?:이사\/입주\s*청소업체|입주\/이사\s*청소업체|이사\/입주|입주\/이사)\s*/, '').trim();
  }
  function normAddr(v) {
    var t = String(v || '').replace(/\s+/g, '');
    for (var i = 0; i < SIDO.length; i++) {
      var c = SIDO[i][0], f = SIDO[i][1];
      if (t.indexOf(c) !== 0) continue;
      if (t.indexOf(f) === 0) break;
      if (c === '제주' && t.indexOf('제주시') === 0) break;
      t = f + t.slice(c.length);
      break;
    }
    return t.toLowerCase();
  }
  function scoreAddr(crm, region) {
    var a = normAddr(crm), r = normAddr(regionText(region));
    if (!a || !r) return 0;
    if (r.indexOf(a) >= 0 || a.indexOf(r) >= 0) return 6;
    var sc = 0;
    (r.match(/[가-힣\d]+(?:동|읍|면|리|가)/g) || []).forEach(function (u) { if (a.indexOf(u) >= 0) sc += 2; });
    (r.match(/[가-힣\d]+(?:시|군|구)/g) || []).forEach(function (u) { if (a.indexOf(u) >= 0) sc += 1; });
    return sc;
  }
  function pickByAddress(cands, address) {
    if (!cands.length) return null;
    if (cands.length === 1) return cands[0].match === 'exact' ? cands[0] : null;
    var addr = s(address);
    if (!addr) return null;
    var scored = cands.map(function (c) { return [scoreAddr(addr, c.serviceRegion || c.regionText), c]; })
      .sort(function (x, y) { return y[0] - x[0]; });
    if (scored[0][0] < 2) return null;
    if (scored.length > 1 && scored[1][0] === scored[0][0]) return null;
    return scored[0][1];
  }

  return {
    isBoilerplate: isBoilerplate, isChatScrapeMemo: isChatScrapeMemo, isSidebarNavMemo: isSidebarNavMemo,
    isPlausibleRegion: isPlausibleRegion, cleanPairCount: cleanPairCount, isComplete: isComplete,
    mergePayload: mergePayload, buildMemo: buildMemo, dateFromTexts: dateFromTexts, dateFromPairs: dateFromPairs,
    parseCount: parseCount, shapeRequestRaw: shapeRequestRaw, fieldsFromTexts: fieldsFromTexts,
    needsPhoneConsult: needsPhoneConsult, safePhoneFromText: safePhoneFromText, formatSafePhone: formatSafePhone,
    queryAliases: queryAliases, pickByAddress: pickByAddress, isAreaQuestion: isAreaQuestion,
  };
})();
if (typeof module !== 'undefined') module.exports = SGP;

/* 자동 생성 — 손으로 고치지 말 것. tools/soomgo-extension/scripts/gen_scripts.py 를 다시 돌린다. */
/* 원본: tools/soomgo-bridge/automation (숨고 연동 프로그램과 같은 화면 읽기) */
var SG = {};
SG["getHeaderName"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}
var profileButtons = document.querySelectorAll('button[aria-label*="프로필 보기"], button[aria-label*="프로필"]');
for (var pb = 0; pb < profileButtons.length; pb++) {
  var pbtn = profileButtons[pb];
  if (!visible(pbtn)) continue;
  var aria = (pbtn.getAttribute('aria-label') || '').trim();
  var ariaName = aria.replace(/\s*프로필.*$/, '').trim();
  var trustedAria = trustSoomgoNameSlot(ariaName);
  if (trustedAria) return trustedAria;
  var trustedBtn = trustSoomgoNameSlot(pbtn.textContent || '');
  if (trustedBtn) return trustedBtn;
}
var header = document.querySelector('header, [class*="chat-header"], [class*="ChatHeader"], [class*="room-header"]');
if (!header) {
  var leftPane = document.querySelector('[class*="chat-room"], main');
  header = leftPane || document.body;
}
var headings = header.querySelectorAll('h1, h2, h3, h4');
for (var hi = 0; hi < headings.length; hi++) {
  var heading = headings[hi];
  if (!visible(heading)) continue;
  var trustedHeading = trustSoomgoNameSlot(heading.textContent || '');
  if (trustedHeading) return trustedHeading;
}
var nodes = header.querySelectorAll('button, a, [role="button"], span, div, p');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var t = (el.textContent || '').trim();
  if (!isSoomgoNameFallbackLine(t)) continue;
  var r = el.getBoundingClientRect();
  if (r.top > 220) continue;
  return normalizeSoomgoDisplayNameLine(t);
}
return null;

};
SG["openProfileRequest"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var best = null;
var bestScore = -1;
var buttons = document.querySelectorAll('button[aria-label*="프로필 보기"], button[aria-label*="프로필"]');
for (var i = 0; i < buttons.length; i++) {
  var btn = buttons[i];
  if (!visible(btn)) continue;
  var aria = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '')).replace(/\s+/g, ' ').trim();
  if (aria.indexOf('프로필') < 0) continue;
  var r = btn.getBoundingClientRect();
  var score = 100;
  if (r.top < 180) score += 40;
  if (r.left < 420) score += 30;
  if (score > bestScore) { bestScore = score; best = btn; }
}
if (best && bestScore >= 100) {
  best.click();
  return true;
}
return false;

};
SG["openCustomerRequestView"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var nodes = document.querySelectorAll('button, a, [role="button"], span, div');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim();
  if (label === '고객 요청 보기') {
    (el.closest('button, a, [role="button"]') || el).click();
    return true;
  }
  if (label.indexOf('고객 요청') >= 0 && label.indexOf('보기') >= 0 && label.length < 24) {
    (el.closest('button, a, [role="button"]') || el).click();
    return true;
  }
}
return false;

};
SG["openInlineRequestView"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var best = null;
var bestScore = -1;
var nodes = document.querySelectorAll('button, a, [role="button"], span, div');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
  if (label.indexOf('전체보기') < 0) continue;
  var host = el.closest('div, section, article, li, main') || el;
  var hostText = (host.innerText || host.textContent || '').replace(/\s+/g, ' ').trim();
  var score = 0;
  if (/요청서|고객\s*요청|요청\s*상세/.test(hostText)) score += 90;
  if (hostText.indexOf('평') >= 0 || hostText.indexOf('방') >= 0) score += 40;
  var r = el.getBoundingClientRect();
  if (r.top > 120 && r.top < 720) score += 25;
  if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') score += 20;
  if (score > bestScore) { bestScore = score; best = el; }
}
if (best && bestScore >= 70) {
  var target = best.closest('button, a, [role="button"]') || best;
  target.click();
  return true;
}
return false;

};
SG["clickRequestDetailTab"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}
var tabs = document.querySelectorAll('button, a, [role="tab"], [role="button"], span, div');
for (var i = 0; i < tabs.length; i++) {
  var el = tabs[i];
  if (!visible(el)) continue;
  var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (t !== '요청 상세' && t !== '고객 요청') continue;
  var r = el.getBoundingClientRect();
  if (r.top > 260) continue;
  var target = el.closest('button, a, [role="tab"], [role="button"]') || el;
  target.click();
  return true;
}
return false;

};
SG["openRequestByHeader"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function scoreNameClick(el) {
  if (!visible(el) || isFavoriteButton(el)) return -1;
  var t = (el.textContent || '').trim();
  var first = t.split('\n')[0].trim();
  if (!isSoomgoDisplayName(first)) return -1;
  var r = el.getBoundingClientRect();
  var score = 0;
  if (r.top < 130) score += 60;
  if (r.left < 420) score += 50;
  if (r.width < 280 && r.height < 80) score += 20;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button') score += 35;
  if (t.indexOf('접속') >= 0 || t.indexOf('전') >= 0) score += 15;
  if (el.closest('header, [class*="header"], [class*="Header"], [class*="chat-header"], [class*="ChatHeader"]')) score += 25;
  return score;
}
var scopes = document.querySelectorAll('header, [class*="chat-header"], [class*="ChatHeader"], [class*="room-header"], main');
var best = null;
var bestScore = -1;
for (var s = 0; s < scopes.length; s++) {
  var scope = scopes[s];
  var nodes = scope.querySelectorAll('button, a, [role="button"], h1, h2, h3, h4, span, div, p');
  for (var i = 0; i < nodes.length; i++) {
    var sc = scoreNameClick(nodes[i]);
    if (sc > bestScore) { bestScore = sc; best = nodes[i]; }
  }
}
if (best && bestScore >= 50) {
  var target = best.closest('button, a, [role="button"]') || best;
  target.click();
  return true;
}
var viewNodes = document.querySelectorAll('button, a, [role="button"]');
for (var v = 0; v < viewNodes.length; v++) {
  var btn = viewNodes[v];
  if (!visible(btn)) continue;
  var label = (btn.textContent || '').trim();
  if (label.indexOf('고객 요청') >= 0 && (label.indexOf('보기') >= 0 || label === '고객 요청')) {
    btn.click();
    return true;
  }
}
return false;

};
SG["extractBvRequest"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.01;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function findRequestItems() {
  var selectors = [
    '.modal.show li[data-name="request-item"]',
    '[id*="BV_modal_body"] li[data-name="request-item"]',
    '[id*="BV_modal_outer"] li[data-name="request-item"]',
    '.mobile-full-modal li[data-name="request-item"]',
    '.request-view li[data-name="request-item"]'
  ];
  for (var si = 0; si < selectors.length; si++) {
    var nodes = document.querySelectorAll(selectors[si]);
    if (nodes.length > 0) return nodes;
  }
  return document.querySelectorAll('li[data-name="request-item"]');
}
function findModalBody() {
  var items = findRequestItems();
  if (items.length > 0) {
    var host = items[0].closest('.modal-body, [id*="BV_modal_body"], .modal-content, .request-view, .content-modal-body');
    if (host) return host;
  }
  var candidates = document.querySelectorAll(
    '.modal.show .modal-body, [id*="BV_modal_body"], .modal-body'
  );
  for (var i = 0; i < candidates.length; i++) {
    var body = candidates[i];
    if (!visible(body)) continue;
    if (body.querySelector('li[data-name="request-item"], [data-type="request"]')) return body;
  }
  return null;
}
var requestItems = findRequestItems();
var body = findModalBody();
if (!body && requestItems.length > 0) {
  body = requestItems[0].closest('.modal-body, [id*="BV_modal_body"], .modal-content, .request-view, .content-modal-body')
    || requestItems[0].parentElement;
}
if (!body && requestItems.length === 0) return null;
var requestRoot = body ? body.querySelector('[data-type="request"]') : null;
if (!requestRoot && requestItems.length > 0) {
  requestRoot = requestItems[0].closest('[data-type="request"]') || requestItems[0].parentElement;
}
var requestSection = requestRoot || body;
function isDateQuestion(text) {
  if (!text) return false;
  return /날짜|희망|원하는|언제|일정|청소.*날|입주.*날|이사.*날/.test(text);
}
function pickIsoFromDateContext(text) {
  if (!text || !isDateQuestion(text)) return null;
  var iso = text.match(/(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}
function pushPair(q, a) {
  q = (q || '').replace(/\s+/g, ' ').trim();
  a = (a || '').replace(/\s+/g, ' ').trim();
  if (!a || (q && q === a)) return;
  pairs.push({ question: q, answer: a });
}
function readRowPair(row) {
  if (!row || !visible(row)) return null;
  var labelEl = row.querySelector('dt, th, [class*="label"], [class*="question"], .col:first-child, :scope > div:first-child');
  var valueEl = row.querySelector('dd, td, [class*="value"], [class*="answer"], .col:last-child, :scope > div:last-child');
  if (labelEl && valueEl && labelEl !== valueEl) {
    return { q: (labelEl.textContent || '').replace(/\s+/g, ' ').trim(), a: (valueEl.textContent || '').replace(/\s+/g, ' ').trim() };
  }
  var kids = [];
  for (var c = 0; c < row.children.length; c++) {
    if (visible(row.children[c])) kids.push(row.children[c]);
  }
  if (kids.length >= 2) {
    return {
      q: (kids[0].textContent || '').replace(/\s+/g, ' ').trim(),
      a: (kids[kids.length - 1].textContent || '').replace(/\s+/g, ' ').trim()
    };
  }
  return null;
}

var userBlock = body.querySelector('[data-type="user"]');
var customerName = null;
var region = null;
if (userBlock) {
  var nameEl = userBlock.querySelector('[data-type="user-info"] h4, h4.headline2, h4');
  var nameSlotFound = false;
  if (nameEl) {
    nameSlotFound = true;
    var trustedNm = trustSoomgoNameSlot(nameEl.textContent || '');
    if (trustedNm) customerName = trustedNm;
  }
  var regionEls = userBlock.querySelectorAll('h6, [data-type="user-info"] h6');
  for (var re = 0; re < regionEls.length; re++) {
    var rl = (regionEls[re].textContent || '').replace(/\s+/g, ' ').trim();
    if (!rl || rl.indexOf('청소업체') >= 0 || rl.indexOf('이사') >= 0 && rl.indexOf('입주') >= 0) continue;
    if (!region && isPlausibleRegion(rl)) region = rl;
  }
  if (!nameSlotFound || !region) {
    var userLines = (userBlock.innerText || '').split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l.length > 0; });
    for (var u = 0; u < userLines.length; u++) {
      var ul = userLines[u];
      if (!nameSlotFound && !customerName && isSoomgoNameFallbackLine(ul)) customerName = normalizeSoomgoDisplayNameLine(ul);
      if (!region && isPlausibleRegion(ul) && !isServiceOrMoveLine(ul)) region = ul;
    }
  }
}

var pairs = [];
for (var ri = 0; ri < requestItems.length; ri++) {
  var item = requestItems[ri];
  var qEl = item.querySelector('[data-name="question"], p[data-name="question"]');
  var aEl = item.querySelector('[data-name="answer"], p[data-name="answer"]');
  if (qEl && aEl) {
    pushPair(qEl.textContent, aEl.textContent);
  }
}
if (pairs.length === 0) {
  var lines = (requestSection.innerText || '').split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l.length > 0; });
  var pendingQ = null;
  for (var j = 0; j < lines.length; j++) {
    var line = lines[j];
    if (line === '요청 상세' || line === '고객 요청') continue;
    if (/[?？]$/.test(line) || line.indexOf('몇') >= 0 || line.indexOf('원하') >= 0 || line.indexOf('어떤') >= 0) {
      pendingQ = line;
    } else if (pendingQ) {
      pairs.push({ question: pendingQ, answer: line });
      pendingQ = null;
    } else if (/입주|이사|아파트|빌라|\d+\s*평|\d+개/.test(line)) {
      pairs.push({ question: '', answer: line });
    }
  }
}

var requestText = requestRoot
  ? (requestRoot.innerText || requestRoot.textContent || '').trim()
  : '';
if (!requestText && requestItems.length > 0) {
  var chunks = [];
  for (var rt = 0; rt < requestItems.length; rt++) {
    chunks.push((requestItems[rt].innerText || requestItems[rt].textContent || '').trim());
  }
  requestText = chunks.join('\n').trim();
}
var text = body ? (body.innerText || body.textContent || '').trim() : requestText;
var preferredDate = null;
for (var pi = 0; pi < pairs.length; pi++) {
  var pd = pickIsoFromDateContext((pairs[pi].question || '') + ' ' + (pairs[pi].answer || ''));
  if (pd) { preferredDate = pd; break; }
}
if (!preferredDate) {
  var reqLines = requestText.split('\n');
  for (var rl = 0; rl < reqLines.length; rl++) {
    var pd2 = pickIsoFromDateContext(reqLines[rl]);
    if (pd2) { preferredDate = pd2; break; }
  }
}
var pyeong = null;
var pyeongM = requestText.match(/(\d{1,4})\s*평(?:형|수)?/);
if (pyeongM) pyeong = pyeongM[1];

if (pairs.length === 0 && !pyeong && !region && !customerName && !preferredDate) return null;
return {
  customerName: customerName,
  region: region,
  preferredDate: preferredDate,
  pyeong: pyeong,
  pairs: pairs,
  rawText: text,
  source: 'bv-modal'
};

};
SG["extractRequest"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 40 || r.height < 40) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function isBoilerplateLine(line) {
  if (!line) return true;
  if (line === '고객 요청' || line === '고객 요청 보기' || line === '요청 상세') return true;
  if (line === '알림 끄기' || line === '신고하기' || line.indexOf('채팅방 나가기') >= 0) return true;
  if (line === '프로필 관리' || line === '받은 견적' || line === '마이페이지') return true;
  if (line === '전체보기' || line === '고용 요청' || line === '숨고페이 요청' || line === '일정 등록') return true;
  if (line.indexOf('고객님이 견적') >= 0) return true;
  if (/^\d{4}년\s*\d{1,2}월\s*\d{1,2}일/.test(line)) return true;
  if (line.indexOf('브레이브모바일') >= 0 || line.indexOf('통신판매중개자') >= 0) return true;
  if (line.indexOf('100% 사기') >= 0 || line.indexOf('전자세금계산서') >= 0) return true;
  if (line.indexOf('거래당사자') >= 0 && line.length > 40) return true;
  return false;
}
function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  if (isBoilerplateLine(line)) return false;
  if (/브레이브|통신판매|사기|기관|주식|거래당|세금계산서/.test(line)) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isQuestion(line) {
  if (!line || isBoilerplateLine(line)) return false;
  return /[?？]$/.test(line)
    || line.indexOf('선택해') >= 0
    || line.indexOf('입력해') >= 0
    || line.indexOf('알려주세요') >= 0
    || line.indexOf('원하시나요') >= 0
    || line.indexOf('원하세요') >= 0
    || line.indexOf('어떤') >= 0
    || line.indexOf('몇') >= 0
    || line.indexOf('있나요') >= 0
    || line.indexOf('있어요') >= 0 && line.indexOf('날짜') >= 0;
}
function findRequestModal() {
  var bvBody = document.querySelector('.modal.show .modal-body [data-type="request"], .modal-body.content-modal-body [data-type="request"]');
  if (bvBody && visible(bvBody.closest('.modal-body') || bvBody)) {
    return bvBody.closest('.modal-body, .content-modal-body, .request-view, [role="dialog"]') || bvBody;
  }
  var best = null;
  var bestScore = -1;
  var selectors = '[role="dialog"], .modal.show, [class*="modal"], [class*="Modal"], [class*="drawer"], [class*="Drawer"], [class*="sheet"], [class*="Sheet"], [class*="panel"], [class*="Panel"], aside, section';
  var roots = document.querySelectorAll(selectors);
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || el.textContent || '');
    if (el.querySelector('[data-type="request"]') && visible(el.querySelector('[data-type="request"]'))) {
      return el.querySelector('.modal-body, .content-modal-body, .request-view, [role="dialog"]') || el;
    }
    if (t.indexOf('고객 요청') < 0 || t.indexOf('요청 상세') < 0) continue;
    if (isSidebarDrawer(t)) continue;
    if (!hasRequestContentSignals(t)) continue;
    if (t.indexOf('숨고전화') >= 0 || t.indexOf('안심번호로 통화') >= 0) continue;
    if (t.indexOf('브레이브모바일') >= 0 && t.indexOf('?') < 0 && t.indexOf('평') < 0) continue;
    var score = 0;
    if (el.getAttribute('role') === 'dialog') score += 80;
    var cls = (el.className || '').toString();
    if (/modal|drawer|sheet|panel/i.test(cls)) score += 40;
    var r = el.getBoundingClientRect();
    var area = r.width * r.height;
    if (area > 80000) score -= 30;
    if (area < 120000) score += 20;
    if (t.indexOf('?') >= 0 || t.indexOf('평') >= 0 || /\d{4}-\d{2}-\d{2}/.test(t)) score += 35;
    if (score > bestScore) { bestScore = score; best = el; }
  }
  return bestScore >= 20 ? best : null;
}
var modal = findRequestModal();
if (!modal) return null;
var text = (modal.innerText || modal.textContent || '').trim();
var lines = text.split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l.length > 0; });
var pairs = [];
var pendingQ = null;
var inDetail = false;
for (var j = 0; j < lines.length; j++) {
  var line = lines[j];
  if (isBoilerplateLine(line)) continue;
  if (line === '요청 상세') { inDetail = true; continue; }
  if (line === '고객 요청' || line.indexOf('인터넷') >= 0) continue;
  if (isQuestion(line)) {
    pendingQ = line;
  } else if (pendingQ) {
    if (!isBoilerplateLine(line)) pairs.push({ question: pendingQ, answer: line });
    pendingQ = null;
  } else if (inDetail && line.length > 0 && line.length < 80 && !isBoilerplateLine(line)) {
    pairs.push({ question: '', answer: line });
  }
}
var slotEl = modal.querySelector('[data-type="user"] h4, h4.headline2, header h4, h4');
var customerName = null;
var nameSlotFound = false;
if (slotEl) {
  nameSlotFound = true;
  var trustedSlot = trustSoomgoNameSlot(slotEl.textContent || '');
  customerName = trustedSlot || null;
}
var region = null;
var skipWords = ['고객 요청', '요청 상세', '인터넷', '선택', '입력', '알려', '이사/입주', '청소업체'];
for (var k = 0; k < Math.min(lines.length, 24); k++) {
  var cand = lines[k];
  if (isBoilerplateLine(cand)) continue;
  if (skipWords.some(function(w){ return cand.indexOf(w) >= 0; })) continue;
  if (!nameSlotFound && !customerName && isSoomgoNameFallbackLine(cand)) customerName = normalizeSoomgoDisplayNameLine(cand);
  if (!region && isPlausibleRegion(cand) && !isServiceOrMoveLine(cand)) region = cand;
}
var preferredDate = null;
for (var pi = 0; pi < pairs.length; pi++) {
  var pq = pairs[pi].question || '';
  var pa = pairs[pi].answer || '';
  if (!/날짜|희망|원하는|언제|일정/.test(pq) && !/날짜|희망|원하는|언제|일정/.test(pa)) continue;
  var dm = (pq + ' ' + pa).match(/(\d{4}-\d{2}-\d{2})/);
  if (dm) { preferredDate = dm[1]; break; }
}
var pyeong = null;
var pyeongM = text.match(/(\d{1,4})\s*평/);
if (pyeongM) pyeong = pyeongM[1];
return { customerName: customerName, region: region, preferredDate: preferredDate, pyeong: pyeong, pairs: pairs, rawText: text };

};
SG["isRequestOpen"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
function findCustomerRequestModalRoot() {
  var bvReq = document.querySelector(
    '.modal.show li[data-name="request-item"], ' +
    '[id*="BV_modal_body"] li[data-name="request-item"], ' +
    '.content-modal-body [data-type="request"] li[data-name="request-item"]'
  );
  if (bvReq && visible(bvReq)) {
    var host = bvReq.closest('[role="dialog"], .modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [class*="modal"]');
    if (host && visible(host)) return host;
  }
  var preferred = document.querySelector('.modal.show, [id*="BV_modal_outer"].show, .mobile-full-modal.show, [class*="content-modal"].show');
  if (preferred && visible(preferred)) {
    var pt = (preferred.innerText || '');
    if ((pt.indexOf('고객 요청') >= 0 || pt.indexOf('요청 상세') >= 0) && !isSidebarDrawer(pt)) return preferred;
  }
  var best = null;
  var bestArea = Infinity;
  var roots = document.querySelectorAll('[role="dialog"], .modal.show, [class*="modal"], [class*="Modal"], [class*="mobile-full-modal"], [class*="content-modal"]');
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || '');
    if (t.indexOf('고객 요청') < 0 && t.indexOf('요청 상세') < 0) continue;
    if (isSidebarDrawer(t)) continue;
    var r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 120) continue;
    var area = r.width * r.height;
    if (area < bestArea) { bestArea = area; best = el; }
  }
  return best;
}
function findRequestModalCloseButton(modal) {
  if (!modal) return null;
  var modalRect = modal.getBoundingClientRect();
  var explicit = modal.querySelector('[aria-label*="닫기"], [aria-label*="Close"], .btn-close, [class*="CloseButton"], [class*="close-button"], [data-dismiss="modal"]');
  if (explicit && visible(explicit) && !isFavoriteButton(explicit)) {
    return explicit.closest('button, [role="button"]') || explicit;
  }
  var best = null;
  var bestScore = -1;
  var buttons = modal.querySelectorAll('button, [role="button"]');
  for (var i = 0; i < buttons.length; i++) {
    var btn = buttons[i];
    if (!visible(btn) || isFavoriteButton(btn)) continue;
    var r = btn.getBoundingClientRect();
    if (r.top > modalRect.top + 96) continue;
    if (r.right > modalRect.right + 8) continue;
    if (r.left < modalRect.left - 8) continue;
    var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('title') || '')).trim();
    if (/보낸견적|확인하러|견적|고용|숨고페이|일정/.test(label)) continue;
    var score = 0;
    if (/닫기|close/i.test(label)) score += 120;
    if (label === '' || label === '×' || label === '✕' || label === 'X') score += 90;
    if (btn.querySelector('svg, img')) score += 25;
    score += Math.max(0, 120 - (r.right - modalRect.left));
    if (score > bestScore) { bestScore = score; best = btn; }
  }
  return bestScore >= 40 ? best : null;
}

var modal = findCustomerRequestModalRoot();
if (!modal) return false;
var t = (modal.innerText || '');
return hasRequestContentSignals(t) || modal.querySelector('li[data-name="request-item"], [data-type="request"]');

};
SG["closeRequest"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
function findCustomerRequestModalRoot() {
  var bvReq = document.querySelector(
    '.modal.show li[data-name="request-item"], ' +
    '[id*="BV_modal_body"] li[data-name="request-item"], ' +
    '.content-modal-body [data-type="request"] li[data-name="request-item"]'
  );
  if (bvReq && visible(bvReq)) {
    var host = bvReq.closest('[role="dialog"], .modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [class*="modal"]');
    if (host && visible(host)) return host;
  }
  var preferred = document.querySelector('.modal.show, [id*="BV_modal_outer"].show, .mobile-full-modal.show, [class*="content-modal"].show');
  if (preferred && visible(preferred)) {
    var pt = (preferred.innerText || '');
    if ((pt.indexOf('고객 요청') >= 0 || pt.indexOf('요청 상세') >= 0) && !isSidebarDrawer(pt)) return preferred;
  }
  var best = null;
  var bestArea = Infinity;
  var roots = document.querySelectorAll('[role="dialog"], .modal.show, [class*="modal"], [class*="Modal"], [class*="mobile-full-modal"], [class*="content-modal"]');
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || '');
    if (t.indexOf('고객 요청') < 0 && t.indexOf('요청 상세') < 0) continue;
    if (isSidebarDrawer(t)) continue;
    var r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 120) continue;
    var area = r.width * r.height;
    if (area < bestArea) { bestArea = area; best = el; }
  }
  return best;
}
function findRequestModalCloseButton(modal) {
  if (!modal) return null;
  var modalRect = modal.getBoundingClientRect();
  var explicit = modal.querySelector('[aria-label*="닫기"], [aria-label*="Close"], .btn-close, [class*="CloseButton"], [class*="close-button"], [data-dismiss="modal"]');
  if (explicit && visible(explicit) && !isFavoriteButton(explicit)) {
    return explicit.closest('button, [role="button"]') || explicit;
  }
  var best = null;
  var bestScore = -1;
  var buttons = modal.querySelectorAll('button, [role="button"]');
  for (var i = 0; i < buttons.length; i++) {
    var btn = buttons[i];
    if (!visible(btn) || isFavoriteButton(btn)) continue;
    var r = btn.getBoundingClientRect();
    if (r.top > modalRect.top + 96) continue;
    if (r.right > modalRect.right + 8) continue;
    if (r.left < modalRect.left - 8) continue;
    var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('title') || '')).trim();
    if (/보낸견적|확인하러|견적|고용|숨고페이|일정/.test(label)) continue;
    var score = 0;
    if (/닫기|close/i.test(label)) score += 120;
    if (label === '' || label === '×' || label === '✕' || label === 'X') score += 90;
    if (btn.querySelector('svg, img')) score += 25;
    score += Math.max(0, 120 - (r.right - modalRect.left));
    if (score > bestScore) { bestScore = score; best = btn; }
  }
  return bestScore >= 40 ? best : null;
}

var modal = findCustomerRequestModalRoot();
if (!modal) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return 'escape_no_modal';
}
var closeBtn = findRequestModalCloseButton(modal);
if (closeBtn) {
  closeBtn.click();
  return 'close_button';
}
var backdrop = document.querySelector('.modal-backdrop.show, .modal-backdrop, [class*="Backdrop"].show, [class*="backdrop"].show');
if (backdrop && visible(backdrop)) {
  backdrop.click();
  return 'backdrop';
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return 'escape';

};
SG["requestReadyLight"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}
var bvReq = document.querySelector(
  '.modal.show li[data-name="request-item"], ' +
  '[id*="BV_modal_body"] li[data-name="request-item"], ' +
  '.content-modal-body [data-type="request"] li[data-name="request-item"]'
);
if (bvReq && visible(bvReq)) return true;
function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="drawer"], [class*="Drawer"], [class*="sheet"], [class*="Sheet"], aside, section, div');
for (var i = 0; i < roots.length; i++) {
  if (!visible(roots[i])) continue;
  var t = (roots[i].innerText || '');
  if (t.indexOf('고객 요청') >= 0 && t.indexOf('요청 상세') >= 0 && t.length > 72 && !isSidebarDrawer(t) && hasRequestContentSignals(t)) return true;
}
return false;

};
SG["openCallModal"] = function () {

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 16 || r.height < 16) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
}
function hasPhoneIcon(el) {
  if (!el) return false;
  if (isFavoriteButton(el)) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/전화|통화|call/i.test(label)) return true;
  if (el.querySelector('[class*="phone"], [class*="Phone"], [class*="call"], [class*="Call"], [data-testid*="phone"], [data-testid*="call"]')) return true;
  /* 하트(찜)도 prisma-icon svg — svg만으로는 전화로 보지 않음 */
  return false;
}
function scorePhoneButton(el) {
  if (!visible(el) || isFavoriteButton(el)) return -1;
  var r = el.getBoundingClientRect();
  if (r.top > 140) return -1;
  var vw = window.innerWidth || 1200;
  var score = 0;
  if (r.right > vw * 0.72) score += 40;
  if (r.top < 90) score += 20;
  if (hasPhoneIcon(el)) score += 50;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).trim();
  if (/전화|통화/i.test(label)) score += 30;
  if (/안심번호|채팅|메시지|더보기|설정/i.test(label)) score -= 80;
  if (el.closest('footer, [class*="composer"], [class*="input"]')) score -= 100;
  return score;
}
var quickContainers = document.querySelectorAll('.quick-btn-container, [class*="quick-btn"]');
for (var qc = 0; qc < quickContainers.length; qc++) {
  var qbtns = quickContainers[qc].querySelectorAll('button, a[role="button"], [role="button"]');
  var phoneBtn = null;
  var phoneScore = -1;
  for (var qb = 0; qb < qbtns.length; qb++) {
    var qbtn = qbtns[qb];
    if (isFavoriteButton(qbtn) || !visible(qbtn)) continue;
    if (!hasPhoneIcon(qbtn)) continue;
    var sc = scorePhoneButton(qbtn);
    if (sc > phoneScore) { phoneScore = sc; phoneBtn = qbtn; }
  }
  if (phoneBtn && phoneScore >= 0) {
    phoneBtn.click();
    return true;
  }
  if (qbtns.length >= 1) {
    for (var qb2 = 0; qb2 < qbtns.length; qb2++) {
      var fallbackBtn = qbtns[qb2];
      if (isFavoriteButton(fallbackBtn) || !visible(fallbackBtn)) continue;
      fallbackBtn.click();
      return true;
    }
  }
}
var best = null;
var bestScore = -1;
var nodes = document.querySelectorAll('header button, header a, [class*="header"] button, [class*="Header"] button, [class*="toolbar"] button, button, a[role="button"], [role="button"]');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  var sc = scorePhoneButton(el);
  if (sc > bestScore) { bestScore = sc; best = el; }
}
if (best && bestScore >= 30) {
  best.click();
  return true;
}
return false;

};
SG["callModalText"] = function () {

function visibleText(el) {
  if (!el) return '';
  var style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return '';
  return (el.innerText || el.textContent || '').trim();
}
var chunks = [];
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="overlay"], [class*="Overlay"]');
for (var i = 0; i < roots.length; i++) {
  var t = visibleText(roots[i]);
  if (t && (t.indexOf('숨고전화') >= 0 || t.indexOf('안심번호') >= 0 || /050\d/.test(t))) chunks.push(t);
}
var all = document.querySelectorAll('button, p, span, div, h1, h2, h3, strong');
for (var j = 0; j < all.length; j++) {
  var el = all[j];
  var t2 = visibleText(el);
  if (!t2 || t2.length > 120) continue;
  if (/050\d[-\s]?\d{3,4}[-\s]?\d{4}/.test(t2)) chunks.push(t2);
}
if (!chunks.length) {
  var body = (document.body.innerText || '');
  if (body.indexOf('숨고전화') >= 0 || body.indexOf('안심번호로 통화하기') >= 0) chunks.push(body);
}
return chunks.join('\n');

};
SG["closeCallModal"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function findCallModal() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="overlay"], [class*="Overlay"], [class*="sheet"], [class*="Sheet"]');
  for (var i = 0; i < roots.length; i++) {
    var t = (roots[i].innerText || '');
    if (t.indexOf('숨고전화') >= 0 || t.indexOf('안심번호로 통화') >= 0 || /050\d/.test(t)) return roots[i];
  }
  var body = (document.body.innerText || '');
  if (body.indexOf('숨고전화로 통화') >= 0 || body.indexOf('안심번호로 통화하기') >= 0) return document.body;
  return null;
}
function normLabel(el) {
  return ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
}
var modal = findCallModal();
if (!modal) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return 'escape';
}
var modalRect = modal.getBoundingClientRect();
var nodes = modal.querySelectorAll('button, [role="button"], a, span, p, div');
var cancelBest = null;
var cancelScore = -1;
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = normLabel(el);
  if (!label || label.length > 24) continue;
  if (label !== '취소' && !/^취소$/i.test(label)) continue;
  var r = el.getBoundingClientRect();
  var score = 100;
  if (r.bottom >= modalRect.bottom - 140) score += 60;
  if (r.top >= modalRect.top + 80) score += 20;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button') score += 25;
  if (score > cancelScore) { cancelScore = score; cancelBest = el; }
}
if (cancelBest && cancelScore >= 100) {
  cancelBest.click();
  return 'cancel';
}
var best = null;
var bestScore = -1;
var buttons = modal.querySelectorAll('button, [role="button"], a, span, p');
for (var j = 0; j < buttons.length; j++) {
  var btn = buttons[j];
  if (!visible(btn)) continue;
  var lbl = normLabel(btn);
  var br = btn.getBoundingClientRect();
  var sc = 0;
  if (/^취소$/i.test(lbl)) sc += 90;
  if (/닫기|close/i.test(lbl)) sc += 40;
  if (/안심번호|통화하기/i.test(lbl)) sc -= 200;
  if (br.bottom >= modalRect.bottom - 120) sc += 30;
  if (br.top <= modalRect.top + 80 && br.right >= modalRect.right - 80) sc += 15;
  if (sc > bestScore) { bestScore = sc; best = btn; }
}
if (best && bestScore >= 40) {
  best.click();
  return 'fallback';
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return 'escape';

};
SG["isPhoneConsultOpen"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 40 || r.height < 40) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="sheet"], [class*="Sheet"], [class*="overlay"], [class*="Overlay"]');
for (var i = 0; i < roots.length; i++) {
  if (!visible(roots[i])) continue;
  var t = (roots[i].innerText || roots[i].textContent || '');
  if (t.indexOf('전화상담') >= 0 && (t.indexOf('요청') >= 0 || t.indexOf('승인') >= 0)) return true;
}
return false;

};
SG["clickPhoneConsult"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 16 || r.height < 16) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function findConsultModal() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="sheet"], [class*="Sheet"], [class*="overlay"], [class*="Overlay"]');
  for (var i = 0; i < roots.length; i++) {
    if (!visible(roots[i])) continue;
    var t = (roots[i].innerText || roots[i].textContent || '');
    if (t.indexOf('전화상담') >= 0 && (t.indexOf('요청') >= 0 || t.indexOf('승인') >= 0)) return roots[i];
  }
  return null;
}
var modal = findConsultModal();
if (!modal) return false;
var nodes = modal.querySelectorAll('button, a, [role="button"]');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (label.indexOf('전화상담 요청하기') >= 0) {
    el.click();
    return true;
  }
}
return false;

};
SG["closePhoneConsult"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function findConsultModal() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="sheet"], [class*="Sheet"], [class*="overlay"], [class*="Overlay"]');
  for (var i = 0; i < roots.length; i++) {
    var t = (roots[i].innerText || roots[i].textContent || '');
    if (t.indexOf('전화상담') >= 0 && (t.indexOf('요청') >= 0 || t.indexOf('승인') >= 0)) return roots[i];
  }
  return null;
}
function normLabel(el) {
  return ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
}
var modal = findConsultModal();
if (!modal) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return 'escape';
}
var nodes = modal.querySelectorAll('button, a, [role="button"], span, p');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = normLabel(el);
  if (/^취소$/i.test(label) || label.indexOf('닫기') >= 0) {
    el.click();
    return 'cancel';
  }
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return 'escape';

};
SG["fillSearch"] = function () {

function setNativeInputValue(el, value) {
  var proto = window.HTMLInputElement.prototype;
  var desc = Object.getOwnPropertyDescriptor(proto, 'value');
  var setter = desc && desc.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function fillChatListSearch(query) {
  var q = (query || '').trim();
  if (!q) return { ok: false, reason: 'empty' };
  var selectors = [
    'input[type="search"]',
    'input[placeholder*="채팅"]',
    'input[placeholder*="검색"]',
    'input[aria-label*="채팅"]',
    'input[aria-label*="검색"]',
    'input[name*="search" i]'
  ];
  var seen = {};
  var inputs = [];
  for (var si = 0; si < selectors.length; si++) {
    var nodes = document.querySelectorAll(selectors[si]);
    for (var ni = 0; ni < nodes.length; ni++) {
      var node = nodes[ni];
      if (!node || seen[node]) continue;
      seen[node] = true;
      inputs.push(node);
    }
  }
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    if (!el.offsetParent && el.getAttribute('type') !== 'search') continue;
    var ph = (el.getAttribute('placeholder') || '') + (el.getAttribute('aria-label') || '');
    if (/메시지/.test(ph) && !/채팅|고객|닉|이름|목록/.test(ph)) continue;
    try { el.focus(); } catch (e) {}
    setNativeInputValue(el, q);
    try {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
    } catch (e2) {}
    return { ok: true, method: 'input', placeholder: ph.slice(0, 80) };
  }
  return { ok: false, reason: 'no_input' };
}
return fillChatListSearch(arguments[0]);

};
SG["findInRows"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function normNick(s) {
  if (!s) return '';
  s = normalizeSoomgoDisplayNameLine(String(s)).replace(/^내\s*고용\s*/i, '').trim().toLowerCase();
  return s;
}
function rowNameFromAnchor(a) {
  var row = a;
  for (var up = 0; up < 12 && row; up++) {
    var tag = (row.tagName || '').toLowerCase();
    if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') break;
    row = row.parentElement;
  }
  if (!row) row = a;
  var nameEl = row.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
  if (nameEl) return trustSoomgoNameSlot(nameEl.textContent || '');
  var lines = (row.innerText || row.textContent || '').split(/\n+/).map(function(x) {
    return normalizeSoomgoDisplayNameLine(x);
  }).filter(Boolean);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/^내\s*고용\s*/i, '').trim();
    if (isSoomgoNameFallbackLine(line)) return line;
  }
  return '';
}
function findNickInDom(target) {
  var want = normNick(target);
  if (!want) return { ok: false, reason: 'empty_target' };
  var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
  var exact = null, partial = null;
  for (var i = 0; i < anchors.length; i++) {
    var href = (anchors[i].getAttribute('href') || '').toLowerCase();
    var m = href.match(/\/pro\/chats\/(\d+)/);
    if (!m) continue;
    var chatId = m[1];
    var name = rowNameFromAnchor(anchors[i]);
    var nn = normNick(name);
    if (!nn) continue;
    if (nn === want) {
      exact = { chatId: chatId, nickname: name, match: 'exact' };
      break;
    }
    if (!partial && (nn.indexOf(want) >= 0 || want.indexOf(nn) >= 0)) {
      partial = { chatId: chatId, nickname: name, match: 'partial' };
    }
  }
  var hit = exact || partial;
  if (!hit) return { ok: false, reason: 'not_found' };
  return { ok: true, chatId: hit.chatId, nickname: hit.nickname, match: hit.match };
}
return findNickInDom(arguments[0]);

};
SG["findAllInRows"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function normNick(s) {
  if (!s) return '';
  s = normalizeSoomgoDisplayNameLine(String(s)).replace(/^내\s*고용\s*/i, '').trim().toLowerCase();
  return s;
}
function rowNameFromAnchor(a) {
  var row = a;
  for (var up = 0; up < 12 && row; up++) {
    var tag = (row.tagName || '').toLowerCase();
    if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') break;
    row = row.parentElement;
  }
  if (!row) row = a;
  var nameEl = row.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
  if (nameEl) return trustSoomgoNameSlot(nameEl.textContent || '');
  var lines = (row.innerText || row.textContent || '').split(/\n+/).map(function(x) {
    return normalizeSoomgoDisplayNameLine(x.replace(/\s+/g, ' ').trim());
  }).filter(Boolean);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/^내\s*고용\s*/i, '').trim();
    if (isSoomgoNameFallbackLine(line)) return line;
  }
  return '';
}
function rowRegionFromAnchor(a) {
  var row = a;
  for (var up = 0; up < 12 && row; up++) {
    var tag = (row.tagName || '').toLowerCase();
    if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') break;
    row = row.parentElement;
  }
  if (!row) row = a;
  var lines = (row.innerText || row.textContent || '').split(/\n+/).map(function(x) {
    return normalizeSoomgoDisplayNameLine(x.replace(/\s+/g, ' ').trim());
  }).filter(Boolean);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (/청소업체/.test(line) && (/[•·]/.test(line) || /[시군구읍면]/.test(line))) {
      var parts = line.split(/[•·]/);
      if (parts.length > 1) return parts[parts.length - 1].trim();
      return line;
    }
    if (/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/.test(line) && /[시군구읍면]/.test(line)) {
      return line;
    }
  }
  return '';
}
function findAllNickInDom(targets) {
  var wants = [];
  if (Array.isArray(targets)) {
    for (var ti = 0; ti < targets.length; ti++) {
      var w = normNick(targets[ti]);
      if (w && wants.indexOf(w) < 0) wants.push(w);
    }
  } else {
    var single = normNick(targets);
    if (single) wants.push(single);
  }
  if (!wants.length) return { ok: false, reason: 'empty_target', items: [] };
  var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
  var items = [];
  var seen = {};
  for (var i = 0; i < anchors.length; i++) {
    var href = (anchors[i].getAttribute('href') || '').toLowerCase();
    var m = href.match(/\/pro\/chats\/(\d+)/);
    if (!m) continue;
    var chatId = m[1];
    if (seen[chatId]) continue;
    var name = rowNameFromAnchor(anchors[i]);
    var nn = normNick(name);
    if (!nn) continue;
    var matchType = null;
    for (var wi = 0; wi < wants.length; wi++) {
      if (nn === wants[wi]) {
        matchType = 'exact';
        break;
      }
    }
    if (!matchType) continue;
    seen[chatId] = true;
    items.push({
      chatId: chatId,
      nickname: name,
      match: matchType,
      serviceRegion: rowRegionFromAnchor(anchors[i]) || null
    });
  }
  return { ok: true, items: items };
}
return findAllNickInDom(arguments[0]);

};
SG["scrollList"] = function () {

(function() {
  var amount = arguments[0] || 480;
  var candidates = [
    document.querySelector('main'),
    document.querySelector('ul[class*="css-"]'),
    document.scrollingElement,
    document.documentElement
  ];
  for (var i = 0; i < candidates.length; i++) {
    var el = candidates[i];
    if (!el) continue;
    var before = el.scrollTop;
    el.scrollTop = before + amount;
    if (el.scrollTop > before) return { moved: true, top: el.scrollTop };
  }
  try {
    window.scrollBy(0, amount);
    return { moved: true, via: 'window' };
  } catch (e) {}
  return { moved: false };
})()

};
SG["isBlockingOverlay"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 100 || r.height < 60) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return false;
  return true;
}
function isProtectedModal(text) {
  if (!text) return true;
  if (text.indexOf('고객 요청') >= 0 || text.indexOf('요청 상세') >= 0) return true;
  if (text.indexOf('안심번호') >= 0 || text.indexOf('숨고전화') >= 0) return true;
  return false;
}
function isBlocking(text) {
  if (!text || text.length < 6) return false;
  if (isProtectedModal(text)) return false;
  var keys = ['시스템 점검', '서비스 점검', '점검 안내', '점검 중', '일시 중단', '점검으로',
    '공지사항', '업데이트 안내', '새로운 기능', '이벤트 안내', '긴급 공지'];
  for (var i = 0; i < keys.length; i++) {
    if (text.indexOf(keys[i]) >= 0) return true;
  }
  if (text.indexOf('점검') >= 0 && (text.indexOf('안내') >= 0 || text.indexOf('진행') >= 0)) return true;
  if (text.indexOf('점검 사전') >= 0) return true;
  return false;
}
var bodyAll = (document.body.innerText || '');
if (bodyAll.indexOf('시스템 점검 사전 안내') >= 0) return true;
if (bodyAll.indexOf('시스템 점검') >= 0 && bodyAll.indexOf('점검 종료') >= 0) return true;
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="popup"], [class*="Popup"], [class*="overlay"], [class*="Overlay"], [class*="drawer"], [class*="Drawer"]');
for (var i = 0; i < roots.length; i++) {
  var el = roots[i];
  if (!visible(el)) continue;
  var t = (el.innerText || el.textContent || '').trim();
  if (isBlocking(t)) return true;
}
return false;

};
SG["dismissBlocking"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return false;
  return true;
}
function isProtectedModal(text) {
  if (!text) return true;
  if (text.indexOf('고객 요청') >= 0 || text.indexOf('요청 상세') >= 0) return true;
  if (text.indexOf('안심번호') >= 0 || text.indexOf('숨고전화') >= 0) return true;
  return false;
}
function isBlocking(text) {
  if (!text || text.length < 6) return false;
  if (isProtectedModal(text)) return false;
  var keys = ['시스템 점검', '서비스 점검', '점검 안내', '점검 중', '일시 중단', '점검으로',
    '공지사항', '업데이트 안내', '새로운 기능', '이벤트 안내', '긴급 공지'];
  for (var i = 0; i < keys.length; i++) {
    if (text.indexOf(keys[i]) >= 0) return true;
  }
  if (text.indexOf('점검') >= 0 && (text.indexOf('안내') >= 0 || text.indexOf('진행') >= 0)) return true;
  return false;
}
function findBlockingRoot() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="popup"], [class*="Popup"], [class*="overlay"], [class*="Overlay"], [class*="drawer"], [class*="Drawer"]');
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || el.textContent || '').trim();
    if (isBlocking(t)) return el;
  }
  return null;
}
function scoreDismiss(btn, rootRect) {
  if (!visible(btn)) return -1;
  var r = btn.getBoundingClientRect();
  var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('title') || '')).trim();
  var score = 0;
  if (/^확인$|^닫기$|^OK$|^Close$/i.test(label)) score += 60;
  if (/나중에|다음에|건너|skip|later/i.test(label)) score += 45;
  if (/닫기|close|취소|확인/i.test(label)) score += 35;
  if (/자세히|more|detail/i.test(label)) score -= 80;
  if (label === '' || label === '×' || label === '✕' || label === 'X') score += 40;
  if (r.top <= rootRect.top + 80) score += 20;
  if (r.right >= rootRect.right - 80) score += 30;
  if (btn.querySelector('svg, img')) score += 10;
  if (label.length > 24) score -= 20;
  return score;
}
var root = findBlockingRoot();
if (!root) return false;
var rootRect = root.getBoundingClientRect();
var best = null;
var bestScore = -1;
var buttons = root.querySelectorAll('button, [role="button"], a');
for (var i = 0; i < buttons.length; i++) {
  var sc = scoreDismiss(buttons[i], rootRect);
  if (sc > bestScore) { bestScore = sc; best = buttons[i]; }
}
if (best && bestScore >= 30) {
  best.click();
  return true;
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return true;

};
SG["dismissMaintenance"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return false;
  return true;
}
var body = (document.body.innerText || '');
if (body.indexOf('시스템 점검') < 0 && body.indexOf('점검 사전') < 0) return false;
var nodes = document.querySelectorAll('button, a, [role="button"], span, p, div');
var best = null;
var bestScore = -1;
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var t = (el.textContent || '').trim();
  if (t !== '닫기') continue;
  var r = el.getBoundingClientRect();
  var score = 0;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button') score += 30;
  if (r.width < 180 && r.height < 56) score += 20;
  score += Math.min(r.top, 400) * 0.05;
  if (score > bestScore) { bestScore = score; best = el; }
}
if (best && bestScore >= 20) {
  best.click();
  return true;
}
return false;

};
SG["sendMessage"] = function () {

var message = arguments[0];
function isVisible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 20 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
}
function setNativeValue(el, text) {
  var proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  var desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) desc.set.call(el, text);
  else el.value = text;
  el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
document.querySelectorAll('.quick-message-tooltip, [class*="tooltip"]').forEach(function(t) {
  try { t.style.display = 'none'; } catch (e) {}
});
function setContentEditableMultiline(el, text) {
  el.focus();
  el.innerHTML = '';
  var lines = String(text).split('\n');
  for (var li = 0; li < lines.length; li++) {
    if (li > 0) el.appendChild(document.createElement('br'));
    if (lines[li].length) el.appendChild(document.createTextNode(lines[li]));
  }
  el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText' }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function setInputValue(el, text) {
  el.focus();
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    setNativeValue(el, text);
  } else {
    setContentEditableMultiline(el, text);
  }
}
var input = document.querySelector('textarea[name="message-input"], textarea.message-input');
if (!input || !isVisible(input)) {
  var inputs = document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], div[role="textbox"]');
  var bestBottom = -1;
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    if (!isVisible(el)) continue;
    var r = el.getBoundingClientRect();
    if (r.bottom >= bestBottom) {
      bestBottom = r.bottom;
      input = el;
    }
  }
}
if (!input) return { ok: false, reason: 'input_not_found' };
setInputValue(input, message);
var root = input.closest('form, footer, [class*="chat"], [class*="Chat"], [class*="composer"], [class*="input"]') || input.parentElement || document;
var buttons = root.querySelectorAll('button, [role="button"], img.btn-submit, .btn-submit');
var sendBtn = null;
for (var j = 0; j < buttons.length; j++) {
  var btn = buttons[j];
  if (!isVisible(btn)) continue;
  var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('alt') || '')).trim();
  if (/전송|보내기|submit|send/i.test(label) || btn.className.indexOf('submit') >= 0) {
    sendBtn = btn;
    break;
  }
}
if (!sendBtn) {
  var allBtns = document.querySelectorAll('button, [role="button"]');
  var ir = input.getBoundingClientRect();
  var best = null;
  var bestDist = 99999;
  for (var k = 0; k < allBtns.length; k++) {
    var b = allBtns[k];
    if (!isVisible(b)) continue;
    var br = b.getBoundingClientRect();
    if (br.left < ir.right - 8) continue;
    if (Math.abs(br.bottom - ir.bottom) > 72) continue;
    if (br.width < 28 || br.height < 28) continue;
    var dist = br.left - ir.right;
    if (dist < bestDist) { bestDist = dist; best = b; }
  }
  sendBtn = best;
}
if (sendBtn) {
  try {
    sendBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    sendBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
    sendBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    sendBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    sendBtn.click();
  } catch (e) { sendBtn.click(); }
  var cleared = !input.value || input.value.trim() === '';
  if (!cleared && input.textContent != null) cleared = !input.textContent.trim();
  return { ok: true, reason: cleared ? 'clicked_cleared' : 'clicked' };
}
try {
  ['keydown','keypress','keyup'].forEach(function(type) {
    input.dispatchEvent(new KeyboardEvent(type, {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true
    }));
  });
  return { ok: true, reason: 'enter' };
} catch (e) {
  return { ok: false, reason: 'send_button_not_found' };
}

};
SG["ensureComposer"] = function () {

(function() {
  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 8) return false;
    var st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
  }
  var inputs = document.querySelectorAll(
    'textarea[name="message-input"], textarea.message-input, textarea, '
    + '[contenteditable="true"], [contenteditable=""], div[role="textbox"]'
  );
  var best = null;
  var bestBottom = -1;
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    if (!isVisible(el)) continue;
    var r = el.getBoundingClientRect();
    if (r.bottom >= bestBottom) {
      bestBottom = r.bottom;
      best = el;
    }
  }
  if (!best) return false;
  var root = best.closest('form, footer, [class*="composer"], [class*="input"], [class*="chat"]')
    || best.parentElement;
  if (root && root.scrollIntoView) {
    root.scrollIntoView({ block: 'end', inline: 'nearest' });
  } else {
    best.scrollIntoView({ block: 'end', inline: 'nearest' });
  }
  return true;
})();

};
SG["installChatWatcher"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

var SOOMGO_HIRED_OTHER_MARKER = '다른 고수를 고용함';
function containsSoomgoHiredOther(text) {
  return (text || '').replace(/\s+/g, ' ').indexOf(SOOMGO_HIRED_OTHER_MARKER) >= 0;
}

if (!window.__soomgoBridgeChatListWatch) {
  window.__soomgoBridgeChatListWatch = {
    installed: true,
    events: [],
    lastScanAt: 0,
    scanTimer: null,
    watchChatIds: {},
    scanIntervalMs: 2000,
  };

  window.__soomgoBridgeSetWatchChatIds = function(ids) {
    var map = {};
    if (ids && ids.length) {
      for (var i = 0; i < ids.length; i++) map[String(ids[i])] = true;
    }
    window.__soomgoBridgeChatListWatch.watchChatIds = map;
    var ms = Object.keys(map).length ? 1000 : 2000;
    if (window.__soomgoBridgeChatListWatch.scanTimer) {
      clearInterval(window.__soomgoBridgeChatListWatch.scanTimer);
    }
    window.__soomgoBridgeChatListWatch.scanIntervalMs = ms;
    window.__soomgoBridgeChatListWatch.scanTimer = window.setInterval(function() {
      window.__soomgoBridgeRunChatScan();
    }, ms);
    window.__soomgoBridgeRunChatScan();
  };

  window.__soomgoExtractChatRowFromDom = function(anchorEl) {
    function norm(s) { return (s || '').replace(/\s+/g, ' ').trim(); }
    function stripDecor(s) {
      return norm(s).replace(/[\u{2600}-\u{27BF}\u{1F300}-\u{1FAFF}\u{FE00}-\u{FE0F}\u{200D}🤍❤️⭐]/gu, '').trim();
    }
    function isTimeText(t) {
      var s = norm(t);
      return /^(오전|오후)\s*\d{1,2}:\d{2}$/.test(s) || /^\d+분 전$/.test(s) || /^\d+시간 전$/.test(s) || s === '어제' || s === '방금';
    }
    function isSmart(t) { return /스마트\s*견적|총\s*[\d,]+\s*원\s*부터|총\s*[\d,]+\s*원/.test(norm(t)); }
    function isQuoteRead(t) { return /견적.*(읽|확인)|고객님이\s*견적|견적서를\s*확인|읽었습니다/.test(norm(t)); }
    function isSystem(t) { return /🏆|숨고\s*고용|숨고패스|자동\s*응답|숨고\s*알림/.test(norm(t)); }
    function isRegionLine(t) {
      var s = norm(t);
      if (!s || isSmart(s)) return false;
      if (/청소업체/.test(s) && (/[•·]/.test(s) || /[시군구읍면]/.test(s))) return true;
      if (/^(이사\/입주|입주\/이사|입주\s*청소|이사\s*청소)/.test(s) && (/[•·]/.test(s) || /[시군구읍면]/.test(s))) return true;
      return false;
    }
    function isNameText(t) {
      return isSoomgoDisplayName(t);
    }
    function splitHiredMeName(raw) {
      var t = normalizeSoomgoDisplayNameLine(raw);
      if (!t) return { name: null, hiredMe: false };
      if (!/^내\s*고용/.test(t)) {
        var plain = trustSoomgoNameSlot(t);
        return { name: plain && isSoomgoNameFallbackLine(plain) ? plain : null, hiredMe: false };
      }
      var rest = t.replace(/^내\s*고용/, '').trim();
      if (!rest) return { name: null, hiredMe: true };
      var nm = trustSoomgoNameSlot(rest);
      return { name: nm && isSoomgoNameFallbackLine(nm) ? nm : null, hiredMe: true };
    }
    function readPreviewFromEl(el) {
      if (!el) return { text: '', time: null };
      var clone = el.cloneNode(true);
      var spans = clone.querySelectorAll('span');
      var time = null;
      for (var si = 0; si < spans.length; si++) {
        var st = norm(spans[si].textContent);
        if (isTimeText(st)) {
          if (!time) time = st;
          spans[si].remove();
        }
      }
      var p = clone.querySelector('p');
      var text = norm((p || clone).textContent);
      var tm = text.match(/\s*((오전|오후)\s*\d{1,2}:\d{2})\s*$/);
      if (tm && tm.index != null) {
        if (!time) time = norm(tm[1]);
        text = text.slice(0, tm.index).trim();
      }
      return { text: text, time: time };
    }
    function findThreeLineBlock(root) {
      var best = null;
      var divs = root.querySelectorAll('div');
      for (var di = 0; di < divs.length; di++) {
        var parent = divs[di];
        var kids = parent.children;
        if (!kids || kids.length < 3) continue;
        var lineEls = [];
        var lineTexts = [];
        for (var k = 0; k < kids.length; k++) {
          var tag = (kids[k].tagName || '').toLowerCase();
          if (tag !== 'div') { lineEls = []; break; }
          var t = norm(kids[k].textContent);
          if (!t) continue;
          lineEls.push(kids[k]);
          lineTexts.push(t);
        }
        if (lineEls.length < 3) continue;
        var regionIdx = -1;
        for (var r = 0; r < lineTexts.length; r++) {
          if (isRegionLine(lineTexts[r])) { regionIdx = r; break; }
        }
        if (regionIdx < 1) continue;
        var score = 100;
        if (regionIdx === 1) score += 40;
        if (lineEls.length === 3) score += 20;
        if (isNameText(lineTexts[0])) score += 30;
        if (!best || score > best.score) {
          best = { score: score, lineEls: lineEls, lineTexts: lineTexts, regionIdx: regionIdx };
        }
      }
      return best;
    }
    function classifyKind(text) {
      if (!text) return 'unknown';
      if (isSmart(text)) return 'smart_quote';
      if (isQuoteRead(text)) return 'quote_read';
      if (isSystem(text)) return 'system';
      return 'message';
    }

    if (!anchorEl) return null;
    var block = findThreeLineBlock(anchorEl);
    if (!block) return null;

    var nameLine = normalizeSoomgoDisplayNameLine(block.lineTexts[0] || '');
    var hiredSplit = splitHiredMeName(nameLine);
    var name = hiredSplit.name;
    if (!name && isSoomgoNameFallbackLine(nameLine) && !isStatusLine(nameLine)) name = nameLine;
    if (!name) return null;
    var hiredMe = hiredSplit.hiredMe;
    var rowRoot = anchorEl;
    for (var ru = 0; ru < 12 && rowRoot; ru++) {
      var rtag = (rowRoot.tagName || '').toLowerCase();
      if (rtag === 'li' || rtag === 'article' || rowRoot.getAttribute('role') === 'listitem') break;
      rowRoot = rowRoot.parentElement;
    }
    var rowText = rowRoot ? (rowRoot.innerText || rowRoot.textContent || '') : (anchorEl.innerText || '');
    var hiredOther = containsSoomgoHiredOther(rowText) || containsSoomgoHiredOther(nameLine);

    var messageEl = null;
    var messageRaw = '';
    for (var mi = block.regionIdx + 1; mi < block.lineEls.length; mi++) {
      if (isSmart(block.lineTexts[mi])) continue;
      if (isRegionLine(block.lineTexts[mi])) continue;
      messageEl = block.lineEls[mi];
      messageRaw = block.lineTexts[mi];
      break;
    }
    if (!messageEl) return null;

    var msgRead = readPreviewFromEl(messageEl);
    var messagePreview = msgRead.text || norm(messageRaw);
    if (messagePreview && isSmart(messagePreview)) messagePreview = '';
    if (messagePreview && isRegionLine(messagePreview)) messagePreview = '';

    var previewKind = classifyKind(messagePreview);
    if (previewKind === 'smart_quote') messagePreview = '';

    var rawLines = [name];
    if (messagePreview) rawLines.push(messagePreview);

    return {
      customerName: name,
      hiredMe: hiredMe,
      hiredOther: hiredOther,
      serviceRegion: null,
      messagePreview: messagePreview || null,
      parseQuality: 'dom',
      previewKind: previewKind,
      listTimeLabel: msgRead.time,
      rawLines: rawLines
    };
  };

  window.__soomgoParseChatRow = function(rawLines, rawBlock, rowEl) {
    function norm(s) { return (s || '').replace(/\s+/g, ' ').trim(); }
    function isSkip(line) {
      var t = norm(line);
      return !t || /^\d{1,2}$/.test(t) || /^(오전|오후)\s*\d{1,2}:\d{2}$/.test(t) || /^\d+분 전$/.test(t) || /^\d+시간 전$/.test(t) || t === '어제' || t === '방금';
    }
    function isSmart(line) { return /스마트\s*견적|총\s*[\d,]+\s*원/.test(norm(line)); }
    function isQuoteRead(line) { return /견적.*(읽|확인)|고객님이\s*견적|견적서를\s*확인|읽었습니다/.test(norm(line)); }
    function isSystem(line) { return /🏆|숨고\s*고용|숨고패스|자동\s*응답|숨고\s*알림/.test(norm(line)); }
    function isRegionLine(line) {
      var t = norm(line);
      if (!t || isSmart(t)) return false;
      if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
      if (/^(이사\/입주|입주\/이사|입주\s*청소|이사\s*청소)/.test(t) && (/[•·]/.test(t) || /청소/.test(t))) return true;
      if (/[•·]/.test(t) && /(청소|입주|이사|업체)/.test(t) && t.length <= 80) return true;
      return false;
    }
    function fmtRegion(svc, reg) {
      return norm(svc).replace(/([가-힣a-zA-Z0-9])(이사\/입주|입주\/이사)/gi, '$1 $2') + ' • ' + norm(reg);
    }
    function splitRegionMsg(tail) {
      var t = norm(tail);
      var idx = t.search(/\s+(?:고객님이|고객님|안녕하세요|안녕하세|안녕|견적|문의|감사|반갑|확인|사진|주소|평수|네[,!]?)\s*/);
      if (idx >= 4) return { region: t.slice(0, idx).trim(), message: t.slice(idx).trim() };
      var glued = t.match(/^(.+?(?:\d+동|[가-힣]{1,5}동|[가-힣]{1,5}읍|[가-힣]{1,5}면|[가-힣]{1,5}리|[가-힣]{1,5}가))(.{4,})$/);
      if (glued && glued[1] && glued[2] && /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|[시군구읍면])/.test(glued[1]) && /(?:\d+동|[가-힣]{1,5}동|[가-힣]{1,5}읍|[가-힣]{1,5}면|[가-힣]{1,5}리|[가-힣]{1,5}가)$/.test(glued[1])) {
        return { region: glued[1].trim(), message: glued[2].trim() };
      }
      var spaced = t.match(/^(.+?(?:\d+동|[가-힣]{1,5}동|[가-힣]{1,5}읍|[가-힣]{1,5}면))\s+(.{4,})$/);
      if (spaced && spaced[1] && spaced[2] && /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|[시군구읍면])/.test(spaced[1])) {
        return { region: spaced[1].trim(), message: spaced[2].trim() };
      }
      return { region: t, message: null };
    }
    function splitHeader(line) {
      var t = stripDecor(line);
      var m = t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '\s*(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)\s*[•·]\s*(.+)$'))
        || t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)\s*[•·]\s*(.+)$'))
        || t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '\s*(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)(.+)$'))
        || t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)(.+)$'));
      if (m) {
        var peeled = splitRegionMsg(m[3]);
        return { name: m[1], region: fmtRegion(m[2], peeled.region), trailingMessage: peeled.message };
      }
      var svc = t.match(/^(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)\s*[•·]\s*(.+)$/)
        || t.match(/^(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)(.+)$/);
      if (svc) {
        var peeledSvc = splitRegionMsg(svc[2]);
        return { name: null, region: fmtRegion(svc[1], peeledSvc.region), trailingMessage: peeledSvc.message };
      }
      return null;
    }
    function stripTime(line) {
      var tm = line.match(/\s*((오전|오후)\s*\d{1,2}:\d{2}|\d+분 전|\d+시간 전|어제|방금|\d{1,2}:\d{2})\s*$/);
      if (tm && tm.index != null) return { text: line.slice(0, tm.index).trim(), time: norm(tm[1]) };
      return { text: line, time: null };
    }
    function stripDecor(s) {
      return norm(s).replace(/[\u{2600}-\u{27BF}\u{1F300}-\u{1FAFF}\u{FE00}-\u{FE0F}\u{200D}🤍❤️⭐]/gu, '').trim();
    }
    function isStatusLine(line) {
      var t = stripDecor(line);
      return /정상|누적\s*시공|건\s*이상|프로\s*모드|상담\s*(전|중|완료)|🟠|🟡|🔴/.test(t);
    }
    function isNameOnly(line) {
      return isSoomgoDisplayName(line);
    }
    function pickNameOnly(line) {
      var raw = normalizeSoomgoDisplayNameLine(line);
      if (raw && isSoomgoNameFallbackLine(raw) && !isStatusLine(raw)) return raw;
      var t = stripDecor(line);
      if (!t) return null;
      var h = splitHeader(t);
      if (h && h.name && isSoomgoNameFallbackLine(h.name)) return trustSoomgoNameSlot(h.name) || h.name;
      if (isNameOnly(t) && !isRegionLine(t) && !isStatusLine(t)) return normalizeSoomgoDisplayNameLine(t);
      return null;
    }
    function buildLines(linesIn, block) {
      var out = [];
      for (var i = 0; i < linesIn.length; i++) {
        if (!isSkip(linesIn[i])) out.push(norm(linesIn[i]));
      }
      if (out.length > 1) return out;
      var one = norm(block || out[0] || '');
      if (!one) return out;
      one = one.replace(/\s*총\s*[\d,]+\s*원.*스마트\s*견적\s*$/i, '').trim();
      var st = stripTime(one);
      var h = splitHeader(st.text);
      if (h) {
        out = [h.name];
        if (h.trailingMessage) out.push(h.trailingMessage);
        return out;
      }
      if (st.text) out = [st.text];
      return out;
    }

    var customerName = null;
    var messagePreview = '';
    var listTimeLabel = null;
    var parseQuality = 'fallback';
    var previewKind = 'unknown';
    var nameLineIdx = -1;

    var lines = buildLines(rawLines || [], rawBlock);

    for (var ni = 0; ni < Math.min(lines.length, 5); ni++) {
      if (isStatusLine(lines[ni]) || isSmart(lines[ni])) continue;
      var picked = pickNameOnly(lines[ni]);
      if (picked) {
        customerName = picked;
        nameLineIdx = ni;
        break;
      }
    }

    if (!customerName && rowEl) {
      var nameNodes = rowEl.querySelectorAll('strong, b, [class*="nickname" i], [class*="name" i], [class*="title" i]');
      for (var dn = 0; dn < nameNodes.length; dn++) {
        var pickedDom = pickNameOnly(nameNodes[dn].textContent || '');
        if (pickedDom) { customerName = pickedDom; break; }
      }
    }

    for (var j = 0; j < lines.length; j++) {
      var line = norm(lines[j]);
      if (!line || isSkip(line)) continue;
      var stripped = stripTime(line);
      if (stripped.time && !listTimeLabel) listTimeLabel = stripped.time;
      if (j <= nameLineIdx) continue;
      if (isRegionLine(line) || isSmart(line)) continue;
      var msg = norm(stripped.text);
      if (!msg || isSkip(msg) || isRegionLine(msg) || isSmart(msg)) continue;
      if (customerName && msg === customerName) continue;
      if (isQuoteRead(msg)) {
        if (!messagePreview) {
          messagePreview = msg;
          previewKind = 'quote_read';
          parseQuality = customerName ? 'full' : 'partial';
        }
        continue;
      }
      if (!messagePreview) {
        messagePreview = msg;
        previewKind = isSystem(msg) ? 'system' : 'message';
        parseQuality = customerName ? 'full' : 'partial';
      }
    }

    if (!messagePreview && rowEl) {
      var domSelectors = [
        '[class*="lastMessage" i]', '[class*="LastMessage" i]',
        '[class*="messagePreview" i]', '[class*="previewMessage" i]',
        '[class*="chatPreview" i]'
      ];
      for (var dsi = 0; dsi < domSelectors.length && !messagePreview; dsi++) {
        var nodes = rowEl.querySelectorAll(domSelectors[dsi]);
        for (var ni2 = 0; ni2 < nodes.length; ni2++) {
          var dt = norm(nodes[ni2].textContent);
          if (!dt || isRegionLine(dt) || isSmart(dt) || isSkip(dt) || isStatusLine(dt)) continue;
          if (customerName && dt.indexOf(customerName) === 0 && dt.length <= customerName.length + 2) continue;
          messagePreview = stripTime(dt).text;
          if (messagePreview) {
            parseQuality = customerName ? 'full' : 'partial';
            previewKind = isQuoteRead(messagePreview) ? 'quote_read' : (isSystem(messagePreview) ? 'system' : 'message');
            break;
          }
        }
      }
    }

    if (!listTimeLabel && rawBlock) {
      var tm2 = rawBlock.match(/(오전|오후)\s*\d{1,2}:\d{2}|\d+분 전|\d+시간 전|어제|방금/);
      if (tm2) listTimeLabel = norm(tm2[0]);
    }

    if (messagePreview && isSmart(messagePreview)) {
      messagePreview = '';
      previewKind = 'unknown';
    }

    if (previewKind === 'unknown' && messagePreview) previewKind = 'message';
    var hiredOther = containsSoomgoHiredOther(rawBlock || '')
      || (rawLines || []).some(function(l) { return containsSoomgoHiredOther(l); });
    if (rowEl) {
      hiredOther = hiredOther || containsSoomgoHiredOther(rowEl.innerText || rowEl.textContent || '');
    }
    return {
      customerName: customerName,
      hiredOther: hiredOther,
      serviceRegion: null,
      messagePreview: messagePreview || null,
      parseQuality: parseQuality,
      previewKind: previewKind,
      listTimeLabel: listTimeLabel
    };
  };

  window.__soomgoBridgeScanChatRows = function() {
    var out = [];
    var seen = {};
    var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var href = (a.getAttribute('href') || '').toLowerCase();
      var m = href.match(/\/pro\/chats\/(\d+)/);
      if (!m) continue;
      var chatId = m[1];
      if (seen[chatId]) continue;
      seen[chatId] = true;

      var row = a;
      for (var up = 0; up < 15 && row; up++) {
        var tag = (row.tagName || '').toLowerCase();
        var txt = (row.innerText || row.textContent || '').replace(/\s+/g, ' ').trim();
        if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') {
          if (txt.length >= 8) break;
        }
        var r = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
        if (r && r.height >= 48 && r.width >= 160 && txt.length >= 8) break;
        row = row.parentElement;
      }
      if (!row) row = a;

      var clone = row.cloneNode(true);
      var badgeNodesPre = clone.querySelectorAll('span, div, p, strong');
      for (var bp = 0; bp < badgeNodesPre.length; bp++) {
        var bel = badgeNodesPre[bp];
        var btxt = (bel.textContent || '').trim();
        if (!/^\d{1,2}$/.test(btxt)) continue;
        var brect = bel.getBoundingClientRect ? bel.getBoundingClientRect() : null;
        var rrect = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
        if (!brect || !rrect) continue;
        if (brect.width < 14 || brect.width > 44 || brect.height < 14 || brect.height > 44) continue;
        if (brect.left < rrect.left + rrect.width * 0.45) continue;
        bel.remove();
      }

      var rawBlock = (clone.innerText || clone.textContent || row.innerText || row.textContent || '');
      var rawLines = rawBlock.split(/\n+/).map(function(s) {
        return s.replace(/\s+/g, ' ').trim();
      }).filter(Boolean);

      if (rawLines.length <= 1 && rawBlock) {
        var sqSplit = rawBlock.replace(/\s+/g, ' ').trim().match(/^(.+?)\s*(총\s*[\d,]+\s*원\s*부터\s*•?\s*스마트\s*견적)\s*$/i);
        if (sqSplit) {
          rawLines = [sqSplit[1].trim(), sqSplit[2].trim()];
        }
      }

      var parsed = window.__soomgoExtractChatRowFromDom(a);
      if (!parsed || (!parsed.customerName && !parsed.messagePreview)) {
        parsed = window.__soomgoParseChatRow(rawLines, rawBlock, row);
      }
      if (parsed && parsed.parseQuality === 'dom' && parsed.rawLines && parsed.rawLines.length) {
        rawLines = parsed.rawLines.slice();
      }

      var unreadCount = 0;
      var badgeNodes = row.querySelectorAll('span, div, p, strong');
      var rowRect = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
      for (var b = 0; b < badgeNodes.length; b++) {
        var bt = (badgeNodes[b].textContent || '').trim();
        if (!/^\d{1,2}$/.test(bt)) continue;
        var br = badgeNodes[b].getBoundingClientRect ? badgeNodes[b].getBoundingClientRect() : null;
        if (!br || br.width < 14 || br.width > 44 || br.height < 14 || br.height > 44) continue;
        if (rowRect && br.left < rowRect.left + rowRect.width * 0.45) continue;
        var n = parseInt(bt, 10);
        if (n > unreadCount) unreadCount = n;
      }

      var messagePreview = parsed.messagePreview || '';
      var previewText = messagePreview || '(채팅 미리보기)';
      var previewKind = parsed.previewKind || 'unknown';
      if (previewKind === 'unknown' && /스마트\s*견적|총\s*[\d,]+\s*원/.test(previewText)) previewKind = 'smart_quote';

      out.push({
        chatId: chatId,
        customerName: parsed.customerName,
        hiredMe: parsed.hiredMe === true,
        hiredOther: parsed.hiredOther === true,
        serviceRegion: parsed.serviceRegion,
        previewText: previewText.slice(0, 500),
        messagePreview: messagePreview ? messagePreview.slice(0, 500) : null,
        parseQuality: parsed.parseQuality || 'fallback',
        previewKind: previewKind,
        unreadCount: unreadCount,
        listTimeLabel: parsed.listTimeLabel,
        rawLines: rawLines.slice(0, 12),
        capturedAt: Date.now(),
      });
    }
    return out;
  };

  window.__soomgoBridgePushChatEvents = function(rows) {
    if (!rows || !rows.length) return;
    var watchMap = window.__soomgoBridgeChatListWatch.watchChatIds || {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || !r.chatId) continue;
      if (!r.customerName && !r.messagePreview) continue;
      var watched = !!watchMap[String(r.chatId)];
      if ((r.unreadCount || 0) < 1 && r.previewKind !== 'quote_read' && !watched) continue;
      if (r.previewKind === 'smart_quote' && !watched) continue;
      window.__soomgoBridgeChatListWatch.events.push(r);
      if (window.__soomgoBridgeChatListWatch.events.length > 80) {
        window.__soomgoBridgeChatListWatch.events.shift();
      }
    }
  };

  window.__soomgoBridgeRunChatScan = function() {
    try {
      var rows = window.__soomgoBridgeScanChatRows();
      window.__soomgoBridgePushChatEvents(rows);
      window.__soomgoBridgeChatListWatch.lastScanAt = Date.now();
    } catch (e) {}
  };

  window.__soomgoBridgeDrainChatEvents = function() {
    var q = window.__soomgoBridgeChatListWatch.events.slice();
    window.__soomgoBridgeChatListWatch.events = [];
    return q;
  };

  var root = document.body;
  if (root && window.MutationObserver) {
    var mo = new MutationObserver(function() {
      window.__soomgoBridgeRunChatScan();
    });
    mo.observe(root, { childList: true, subtree: true, characterData: true });
  }

  window.__soomgoBridgeChatListWatch.scanTimer = window.setInterval(function() {
    window.__soomgoBridgeRunChatScan();
  }, 2000);

  window.__soomgoBridgeRunChatScan();
}
return true;

};
SG["setWatchChatIds"] = function () {

if (window.__soomgoBridgeSetWatchChatIds) {
  window.__soomgoBridgeSetWatchChatIds(arguments[0] || []);
}
return true;

};
SG["drainChatEvents"] = function () {

if (!window.__soomgoBridgeDrainChatEvents) return [];
return window.__soomgoBridgeDrainChatEvents();

};
SG["chatListSnapshot"] = function () {

if (window.__soomgoBridgeScanChatRows) {
  return window.__soomgoBridgeScanChatRows();
}
return [];

};
SG["installCallWatcher"] = function () {

if (!window.__soomgoBridgeCallWatch) {
  window.__soomgoBridgeCallWatch = true;
  window.__soomgoBridgePendingCall = null;
  document.addEventListener('click', function(e) {
    var node = e.target;
    if (!node || !node.closest) return;
    var btn = node.closest('button, a, [role="button"]') || node;
    var text = (btn.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text.includes('안심번호로 통화하기')) return;
    var root = btn.closest('[role="dialog"]')
      || btn.closest('[class*="modal"]')
      || btn.closest('[class*="Modal"]')
      || document.body;
    var bodyText = (root.innerText || root.textContent || '');
    var m = bodyText.match(/050\d[-\s]?\d{3,4}[-\s]?\d{4}/);
    if (!m) return;
    window.__soomgoBridgePendingCall = { phone: m[0], at: Date.now() };
  }, true);
}
return true;

};
SG["displayNameHelpers"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

return { trustSoomgoNameSlot: trustSoomgoNameSlot, isSoomgoDisplayName: isSoomgoDisplayName };
};

function customerMessagesInPage() {
  var msgs = [];
  var allLi = document.querySelectorAll('li');
  for (var i = 0; i < allLi.length; i++) {
    var li = allLi[i];
    if (window.getComputedStyle(li).textAlign === 'right') continue;
    var text = (li.textContent || '').replace(/오전|오후|안읽음|읽음/g, '').trim();
    if (text.length > 1) msgs.push(text);
  }
  return msgs;
}
function hasRequestItemsInPage(sel) {
  return document.querySelectorAll(sel).length > 0;
}
function putSendTextInPage(text) {
  function vis(el) {
    var r = el.getBoundingClientRect();
    var st = getComputedStyle(el);
    return r.width >= 20 && r.height >= 8 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  var input = document.querySelector('textarea[name="message-input"], textarea.message-input');
  if (!input || !vis(input)) {
    var list = document.querySelectorAll('textarea');
    var bottom = -1;
    input = null;
    for (var i = 0; i < list.length; i++) {
      if (!vis(list[i])) continue;
      var r = list[i].getBoundingClientRect();
      if (r.bottom >= bottom) { bottom = r.bottom; input = list[i]; }
    }
  }
  if (!input) return { ok: false };
  input.focus();
  var desc = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
  desc.set.call(input, text);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true };
}
function finishSendInPage(text, skipId) {
  var input = document.querySelector('textarea[name="message-input"], textarea.message-input') || document.querySelector('textarea');
  if (!input) return { state: 'no_input' };
  var cur = String(input.value || '').trim();
  if (!cur || cur !== String(text).trim()) return { state: 'sent' };
  function vis(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 16) return false;
    var st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }
  var ir = input.getBoundingClientRect();
  var best = null;
  var bestDist = 99999;
  var all = document.querySelectorAll('button, [role="button"], img.btn-submit, .btn-submit');
  // 같은 form 의 제출 단추가 있으면 그것(숨고 보내기 단추)
  var form = input.closest('form');
  var sub = form ? form.querySelector('button[type="submit"]') : null;
  if (sub && vis(sub) && !sub.disabled && !(skipId && sub.closest('#' + skipId))) best = sub;
  for (var i = 0; !best && i < all.length; i++) {
    var b = all[i];
    if (skipId && b.closest('#' + skipId)) continue;
    if (!vis(b) || b.disabled) continue;
    // 다른 화면으로 가는 링크·숨고 기능 단추(견적서·고용·숨고페이·일정)는 절대 누르지 않는다
    if (b.tagName === 'A' || b.closest('a[href]')) continue;
    var label = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '') + ' ' + (b.getAttribute('alt') || '')).trim();
    if (/견적|요청|숨고페이|일정|고용|예약|결제|첨부|사진|파일|이모|템플릿|자주/.test(label)) continue;
    var br = b.getBoundingClientRect();
    // 입력칸 오른쪽, 입력칸과 같은 높이에 있는 단추만
    var near = br.left >= ir.right - 8 && br.top < ir.bottom + 8 && br.bottom > ir.top - 8;
    if (!near) continue;
    var d = br.left - ir.right;
    if (d < bestDist) { bestDist = d; best = b; }
  }
  if (best) {
    best.click();
    return { state: 'reclicked' };
  }
  ['keydown', 'keypress', 'keyup'].forEach(function (type) {
    input.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  });
  return { state: 'entered' };
}
async function uploadImagesInPage(files) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    var st = window.getComputedStyle(el);
    return r.width > 6 && r.height > 6 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function findInput() {
    var list = document.querySelectorAll('input[type="file"], input[accept*="image"]');
    for (var i = 0; i < list.length; i++) if (!list[i].disabled) return list[i];
    return null;
  }
  var msg = document.querySelector('textarea[name="message-input"], textarea.message-input') || document.querySelector('textarea');
  if (msg) { try { msg.focus(); msg.click(); } catch (e) {} await wait(200); }
  var input = findInput();
  if (!input) {
    var sels = ['button[aria-label*="이미지"]', 'button[aria-label*="사진"]', 'button[aria-label*="첨부"]', '[class*="attach"]', 'img[alt*="첨부"]', 'img[alt*="이미지"]'];
    for (var s = 0; s < sels.length && !input; s++) {
      var els = document.querySelectorAll(sels[s]);
      for (var k = 0; k < els.length && !input; k++) {
        if (!visible(els[k])) continue;
        try { els[k].click(); } catch (e) {}
        await wait(350);
        input = findInput();
      }
    }
  }
  if (!input) return { ok: false, step: 'file_input' };
  var dt = new DataTransfer();
  files.forEach(function (f) {
    var bin = atob(f.b64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    dt.items.add(new File([arr], f.name, { type: f.type }));
  });
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(1100);
  // 첨부 뒤 보내기 단추 (입력칸 오른쪽 · 「전송」)
  var btn = null;
  var cands = document.querySelectorAll('button, [role="button"], img.btn-submit, .btn-submit');
  for (var j = 0; j < cands.length; j++) {
    var b = cands[j];
    if (!visible(b)) continue;
    var label = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '') + ' ' + (b.getAttribute('alt') || '')).trim();
    if (/전송|보내기|submit|send/i.test(label) || String(b.className || '').indexOf('submit') >= 0) { btn = b; break; }
  }
  if (!btn && msg) {
    var ir = msg.getBoundingClientRect();
    var best = null, bestDist = 1e9;
    var all = document.querySelectorAll('button, [role="button"]');
    for (var q = 0; q < all.length; q++) {
      var c = all[q];
      if (!visible(c)) continue;
      var br = c.getBoundingClientRect();
      if (br.left < ir.right - 8 || Math.abs(br.bottom - ir.bottom) > 72 || br.width < 28) continue;
      if (br.left - ir.right < bestDist) { bestDist = br.left - ir.right; best = c; }
    }
    btn = best;
  }
  if (!btn) return { ok: false, step: 'send_button', attached: true };
  btn.click();
  return { ok: true };
}
function closeOpenWindowsInPage() {
  function vis(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
  }
  var hosts = document.querySelectorAll('.modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [role="dialog"], [aria-modal="true"]');
  var closed = 0;
  for (var i = 0; i < hosts.length; i++) {
    var h = hosts[i];
    if (!vis(h)) continue;
    var btns = h.querySelectorAll('button, [role="button"], a');
    var hit = null;
    for (var j = 0; j < btns.length && !hit; j++) {
      var b = btns[j];
      if (!vis(b)) continue;
      var lab = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.className && b.className.baseVal == null ? b.className : '')).toLowerCase();
      var txt = (b.textContent || '').replace(/\s+/g, '').trim();
      if (/닫기|close|btn-close/.test(lab) || txt === '닫기' || txt === '×' || txt === '✕' || txt === 'X') hit = b;
    }
    if (hit) {
      hit.click();
      closed++;
    }
  }
  var ev = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true };
  try {
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', ev));
    document.dispatchEvent(new KeyboardEvent('keydown', ev));
  } catch (e) {}
  var bd = document.querySelector('.modal-backdrop, [class*="backdrop"]');
  if (bd && vis(bd)) {
    bd.click();
    closed++;
  }
  return closed;
}
function anyOpenWindowInPage() {
  var hosts = document.querySelectorAll('.modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [role="dialog"], [aria-modal="true"]');
  for (var i = 0; i < hosts.length; i++) {
    var r = hosts[i].getBoundingClientRect();
    var st = getComputedStyle(hosts[i]);
    if (r.width > 2 && r.height > 2 && st.display !== 'none' && st.visibility !== 'hidden') return true;
  }
  return false;
}

var REQ_ITEMS = `.modal.show li[data-name='request-item'], [id*='BV_modal_body'] li[data-name='request-item'], .mobile-full-modal li[data-name='request-item']`;
var DELAY = 450;
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
async function asafe(fn) { try { return await fn(); } catch (e) { return undefined; } }
function chatIdNow() { var m = location.pathname.match(/\/pro\/chats\/(\d+)/); return m ? m[1] : null; }

async function dismissOverlays(maxRounds) {
  for (var i = 0; i < (maxRounds || 2); i++) {
    if (!safe(function () { return SG.isBlockingOverlay(); })) break;
    var ok = safe(function () { return SG.dismissBlocking(); });
    if (!ok) ok = safe(function () { return SG.dismissMaintenance(); });
    if (!ok) break;
    await sleep(DELAY * 0.3);
  }
}
function readRequestOnce() {
  var raw = safe(function () { return SG.extractBvRequest(); });
  if (!raw || typeof raw !== 'object') raw = safe(function () { return SG.extractRequest(); });
  return SGP.shapeRequestRaw(raw);
}
function isOpen() { return Boolean(safe(function () { return SG.isRequestOpen(); })); }
function hasItems() { return Boolean(safe(function () { return hasRequestItemsInPage(REQ_ITEMS); })); }
async function waitRequestReady(ms) {
  var end = Date.now() + ms, stable = 0, last = -1;
  while (Date.now() < end) {
    if (!isOpen()) { stable = 0; await sleep(100); continue; }
    var d = readRequestOnce() || {};
    var n = SGP.cleanPairCount(d);
    if (SGP.isComplete(d)) {
      stable = n === last && n > 0 ? stable + 1 : 1;
      last = n;
      if (stable >= 2) return true;
      await sleep(250);
    } else { stable = 0; last = -1; await sleep(100); }
  }
  return SGP.isComplete(readRequestOnce() || {});
}
async function closeRequest() {
  for (var i = 0; i < 5; i++) {
    if (!isOpen()) return true;
    safe(function () { return SG.closeRequest(); });
    await sleep(DELAY * 0.28);
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  await sleep(DELAY * 0.22);
  return !isOpen();
}
async function tryOpenVia(fn, waitMs) {
  var clicked = safe(fn);
  if (!clicked) return false;
  await sleep(DELAY * 0.35);
  if (!hasItems()) { safe(function () { return SG.clickRequestDetailTab(); }); await sleep(DELAY * 0.25); }
  if (hasItems()) return true;
  return waitRequestReady(waitMs);
}
async function openRequest() {
  await dismissOverlays(2);
  if (isOpen()) { var d0 = readRequestOnce(); if (d0 && SGP.isComplete(d0)) return true; }
  var openers = [SG.openProfileRequest, SG.openCustomerRequestView, SG.openInlineRequestView, SG.openRequestByHeader];
  for (var k = 0; k < openers.length; k++) {
    if (!openers[k]) continue;
    await dismissOverlays(2);
    if (await tryOpenVia(openers[k], 4000)) return true;
    if (isOpen() && hasItems()) return true;
    if (isOpen() && !hasItems()) { await closeRequest(); await sleep(DELAY * 0.2); }
  }
  return isOpen() && hasItems();
}
async function closeAll(roomPath) {
  for (var i = 0; i < 4; i++) {
    if (!safe(function () { return anyOpenWindowInPage(); })) break;
    safe(function () { return closeOpenWindowsInPage(); });
    await sleep(200);
  }
  var now = location.pathname.replace(/\/$/, '');
  if (roomPath && now !== roomPath && now.indexOf(roomPath) === 0) { history.back(); await sleep(400); }
}

/** 이 방 고객 정보 — 요청서(평수·방·화장실·주소…) + 고객이 보낸 글. 고객에게 아무것도 보내지 않는다 */
async function extractRoom() {
  var chatId = chatIdNow();
  if (!chatId) return { ok: false, error: '고객 채팅방을 먼저 열어 주세요.' };
  var roomPath = location.pathname.replace(/\/$/, '');
  await dismissOverlays(1);
  var header = safe(function () { return SG.getHeaderName(); });
  var headerName = typeof header === 'string' && header.trim() ? header.trim() : null;
  var req = {};
  await closeRequest();
  await sleep(DELAY * 0.15);
  var opened = await openRequest();
  if (opened) {
    await waitRequestReady(8000);
    for (var i = 0; i < 6; i++) {
      if (i > 0) await sleep(300);
      if (!isOpen()) break;
      req = SGP.mergePayload(req, readRequestOnce() || {});
      var memo = SGP.buildMemo(req);
      if (memo) req.requestMemo = memo;
      if (SGP.isComplete(req)) break;
    }
    await closeRequest();
    await sleep(DELAY * 0.12);
  }
  await closeAll(roomPath);
  var messages = safe(function () { return customerMessagesInPage(); }) || [];
  var parsed = SGP.fieldsFromTexts(messages) || {};
  // 요청서를 못 열었거나 빈 칸이면 고객이 채팅에 쓴 글에서 「32평」·「방3」·「화장실2」를 찾는다
  var joined = messages.join('\n');
  function firstNum(re) { var m = joined.match(re); return m ? m[1] : null; }
  if (!parsed.pyeong) parsed.pyeong = firstNum(/(\d{1,3}(?:\.\d)?)\s*평/);
  if (!parsed.roomCount) parsed.roomCount = firstNum(/방\s*(?:은|이|개수)?\s*(\d)\s*(?:개|칸)?/);
  if (!parsed.bathroomCount) parsed.bathroomCount = firstNum(/화장실\s*(?:은|이|개수)?\s*(\d)/);
  var memoText = [req.requestMemo || '', messages.join('\n')].filter(Boolean).join('\n').slice(0, 3000);
  return {
    ok: true,
    chatId: chatId,
    nickname: req.customerName || headerName || null,
    requestOpened: Boolean(opened),
    pyeong: req.pyeong != null && String(req.pyeong).trim() ? String(req.pyeong) : (parsed.pyeong || null),
    roomCount: req.roomCount || parsed.roomCount || null,
    bathroomCount: req.bathroomCount || parsed.bathroomCount || null,
    verandaCount: req.verandaCount || parsed.verandaCount || null,
    buildingType: req.buildingType || null,
    serviceType: req.serviceType || null,
    region: req.region || parsed.address || null,
    phone: parsed.phone && String(parsed.phone).replace(/\D/g, '').indexOf('01') === 0 ? String(parsed.phone) : null,
    memoText: memoText
  };
}

/** 열린 방에 글 하나 보내기 — 방이 바뀌었으면 보내지 않는다 */
async function sendText(text, wantChatId) {
  var cur = chatIdNow();
  if (!cur) return { ok: false, error: '채팅방이 열려 있지 않아요.' };
  if (wantChatId && cur !== String(wantChatId)) return { ok: false, error: '채팅방이 바뀌어 보내지 않았어요.' };
  await dismissOverlays(1);
  var put = safe(function () { return putSendTextInPage(text); });
  if (!put || !put.ok) return { ok: false, error: '숨고 입력칸을 찾지 못했어요.' };
  for (var i = 0; i < 6; i++) {
    await sleep(i === 0 ? 200 : 400);
    var r2 = safe(function () { return finishSendInPage(text, 'cb-app-none'); });
    if (!r2 || r2.state === 'sent') return chatIdNow() === cur ? { ok: true } : { ok: false, error: '보내는 중에 채팅방을 벗어났어요.' };
  }
  return { ok: false, error: '글을 넣었지만 보내졌는지 확인하지 못했어요. 입력칸을 확인해 주세요.' };
}

/** 사진 보내기 — 앱이 받아 둔 사진(base64) */
async function sendImages(files, wantChatId) {
  var cur = chatIdNow();
  if (!cur || (wantChatId && cur !== String(wantChatId))) return { ok: false, error: '채팅방이 바뀌어 사진을 보내지 않았어요.' };
  await dismissOverlays(1);
  var r = await asafe(function () { return uploadImagesInPage(files); });
  if (!r || !r.ok) return { ok: false, error: r && r.attached ? '사진은 넣었는데 보내기 단추를 못 찾았어요. 숨고 화면에서 확인해 주세요.' : '사진 첨부 칸을 찾지 못했어요.' };
  await sleep(1500);
  return { ok: true };
}

// 앱 ↔ 화면: 일을 시키고 결과는 window.__cbSgJobs[id] 에 남긴다(앱이 읽어 감)
window.__cbSgJobs = window.__cbSgJobs || {};
window.__cbSgRun = function (id, cmd, args) {
  window.__cbSgJobs[id] = null;
  var p = cmd === 'extract' ? extractRoom()
    : cmd === 'sendText' ? sendText(args.text, args.chatId)
    : cmd === 'sendImages' ? sendImages(args.files, args.chatId)
    : cmd === 'header' ? Promise.resolve({ ok: true, chatId: chatIdNow(), name: (function () { try { var h = SG.getHeaderName(); return typeof h === 'string' ? h.trim() : ''; } catch (e) { return ''; } })() })
    : Promise.resolve({ ok: false, error: '모르는 요청' });
  p.then(function (r) { window.__cbSgJobs[id] = r || { ok: false }; },
    function (e) { window.__cbSgJobs[id] = { ok: false, error: String((e && e.message) || e) }; });
  return true;
};
window.__cbSgTake = function (id) {
  var r = window.__cbSgJobs[id];
  if (r == null) return '';
  delete window.__cbSgJobs[id];
  return JSON.stringify(r);
};

})();
