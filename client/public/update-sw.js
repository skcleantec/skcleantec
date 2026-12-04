/*
 * 청소비서 — 서버 업데이트(재시작) 중 안내.
 * 페이지를 열 때(주소 이동)만 거들고, 서버가 잠깐 응답하지 못하면(502·503·504·연결 끊김)
 * 「새로운 업데이트가 진행 중입니다」 안내 쪽을 보여 준다. 그 밖의 요청·화면 파일은 건드리지 않는다(캐시 없음).
 */
var CACHE = 'cbiseo-updating-v1';
var PAGE = '/updating.html';

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (c) { return c.add(new Request(PAGE, { cache: 'reload' })); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('cbiseo-updating-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function fallback(original) {
  return caches.match(PAGE).then(function (cached) {
    if (!cached) return original || Response.error();
    return new Response(cached.body, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0 || url.pathname.indexOf('/uploads/') === 0) return;
  event.respondWith(
    fetch(req).then(function (res) {
      if (res.status === 502 || res.status === 503 || res.status === 504) return fallback(res);
      return res;
    }).catch(function () { return fallback(); })
  );
});
