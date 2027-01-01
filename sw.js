/* 朝夕记 · Service Worker
   首次打开时缓存全部静态资源，之后联网、断网都能正常打开。
   修改了 app 目录里的文件后，请把 CACHE_VERSION 加一，让旧缓存自动更新。 */

const CACHE_VERSION = 'zhixi-v9';
const APP_SHELL = [
  './',
  './index.html',
  './migrate.html',
  './css/style.css',
  './js/logic.js',
  './js/parser.js',
  './js/ocr.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/favicon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  // 截图识别的脚本入口很小，先随应用缓存；体积较大的识别核心与语言包在首次使用识别时再缓存
  './vendor/tesseract/tesseract.min.js',
  './vendor/tesseract/worker.min.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(function (cache) { return cache.addAll(APP_SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        const oldKeys = keys.filter(function (k) { return k !== CACHE_VERSION; });
        return caches.open(CACHE_VERSION).then(function (current) {
          // 升级时把旧版本缓存里的离线识别组件（约 16MB，首次下载很慢）搬到新缓存，避免每次更新都要重新下载
          return Promise.all(oldKeys.filter(function (k) { return k.indexOf('zhixi-') === 0; }).map(function (k) {
            return caches.open(k).then(function (old) {
              return old.keys().then(function (reqs) {
                return Promise.all(reqs.filter(function (req) { return req.url.indexOf('/vendor/tesseract/') !== -1; }).map(function (req) {
                  return current.match(req, { ignoreSearch: true }).then(function (hit) {
                    if (hit) return true;
                    return old.match(req, { ignoreSearch: true }).then(function (res) {
                      return res ? current.put(req, res).catch(function () { return false; }) : false;
                    });
                  }).catch(function () { return false; });
                }));
              });
            }).catch(function () { return []; });
          }));
        }).then(function () {
          return Promise.all(oldKeys.map(function (k) { return caches.delete(k); }));
        });
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：联网时用最新的 index.html；断网或站点暂时不可用（404 / 5xx）时
  // 都回退到缓存的应用外壳，保证已安装到主屏幕的应用始终能打开
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then(function (cache) { cache.put('./index.html', copy); });
            return res;
          }
          return caches.match('./index.html').then(function (cached) { return cached || res; });
        })
        .catch(function () {
          return caches.match('./index.html').then(function (cached) {
            return cached || caches.match('./') || Response.error();
          });
        })
    );
    return;
  }

  // 静态资源：先用缓存（离线秒开），同时在后台更新缓存
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      const network = fetch(req)
        .then(function (res) {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        })
        .catch(function () { return cached || Response.error(); });
      return cached || network;
    })
  );
});
