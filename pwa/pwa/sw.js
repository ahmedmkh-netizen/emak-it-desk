var CACHE="emak-itdesk-v1";
var SHELL=["./","./index.html","./pwa/icon-192.png","./pwa/icon-512.png"];
self.addEventListener("install",function(e){e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(SHELL)}).then(function(){return self.skipWaiting()}))});
self.addEventListener("activate",function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(x){return x!==CACHE}).map(function(x){return caches.delete(x)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener("fetch",function(e){
var req=e.request;if(req.method!=="GET")return;var u=new URL(req.url);if(u.origin!==location.origin)return;
var isDoc=req.mode==="navigate"||/\.html?$/.test(u.pathname)||u.pathname==="/";
if(isDoc){e.respondWith(fetch(req).then(function(r){var c=r.clone();caches.open(CACHE).then(function(k){k.put(req,c)});return r}).catch(function(){return caches.match(req).then(function(r){return r||caches.match("./index.html")})}));return}
if(/\/pwa\//.test(u.pathname)){e.respondWith(caches.match(req).then(function(r){return r||fetch(req)}))}});
self.addEventListener("push",function(e){var d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data&&e.data.text()}}
e.waitUntil(self.registration.showNotification(d.title||"EMAK IT Desk",{body:d.body||"",icon:"./pwa/icon-192.png",data:d.url||"./"}))});
self.addEventListener("notificationclick",function(e){e.notification.close();e.waitUntil(clients.openWindow(e.notification.data||"./"))});
