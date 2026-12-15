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

  /**
   * 요청서 기본 질문 중 아직 못 읽은 것 — 건물·방·화장실·면적·희망일·지역.
   * 숨고 요청서 두 양식(「방 개수를 선택해주세요」형·「방은 몇 개인가요?」형) 모두에 있는 질문이다.
   * 보는 말은 shared/soomgoRequestCheck.ts 와 같게 둔다.
   */
  function missingBasics(data) {
    var pairs = data && Array.isArray(data.requestPairs) ? data.requestPairs : [];
    var has = { building: false, room: false, bathroom: false, area: false, date: false, region: false };
    pairs.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var q = s(it.question).replace(/\s+/g, ' '), a = s(it.answer);
      if (!q || !a) return;
      var isDate = /희망일|날짜|받고\s*싶은\s*날|언제/.test(q);
      if (isAreaQuestion(q) && /\d/.test(a)) has.area = true;
      else if (/방\s*개수|방은|방이\s*몇|방\s*수/.test(q) && !/화장실|베란다/.test(q)) has.room = true;
      else if (/화장실/.test(q)) has.bathroom = true;
      else if (isDate) has.date = true;
      else if (/건물|주거\s*형태/.test(q)) has.building = true;
      else if (/지역|주소|위치|어디/.test(q)) has.region = true;
    });
    var names = { building: '건물', room: '방', bathroom: '화장실', area: '면적', date: '희망일', region: '지역' };
    return Object.keys(has).filter(function (k) { return !has[k]; }).map(function (k) { return names[k]; });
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
    missingBasics: missingBasics,
  };
})();
if (typeof module !== 'undefined') module.exports = SGP;
