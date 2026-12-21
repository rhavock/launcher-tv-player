var isTV = typeof window.tizen !== 'undefined';
window.onerror = function (msg, src, line) {
  var t = document.getElementById('toast');
  if (t) { t.textContent = 'Erro: ' + msg + ' (linha ' + line + ')'; t.className = 'on'; }
};
/* =====================================================================
   CONFIGURACAO — edite só este bloco
   ===================================================================== */
/* As chaves pessoais ficam em segredos.js, que existe só no app instalado na TV */
var S = window.SEGREDOS || {};
var CONFIG = {
  /* URL https onde você hospedou o arquivo hospedar/player.html */
  PLAYER_URL: 'https://rhavock.github.io/launcher-tv-player/',
  /* ID da playlist do YouTube (pública ou não listada). É o trecho depois de "list=" no link */
  PLAYLIST_ID: 'PLP6jF0kQsWGg',
  /* Ao ligar a TV, abre a playlist no app oficial do YouTube (Premium, sem anúncios).
     O player de fundo do launcher fica mudo para não tocar junto. */
  AUTO_YOUTUBE: false,
  PRIMEIRO_VIDEO: 'ZyXVuAvaDxg',
  /* Chave gratuita da API do TMDB (themoviedb.org > Configurações > API) para as imagens dos quadrados */
  TMDB_KEY: S.TMDB_KEY || '',
  /* Sessão da sua conta TMDB (rhavock): os carrosséis mostram primeiro as séries
     que você marcou como Favorita no themoviedb.org */
  TMDB_SESSION: S.TMDB_SESSION || '',
  TMDB_ACCOUNT: S.TMDB_ACCOUNT || 0,
  /* Login do YouTube por código (Google Cloud > Clients > TV Sala) */
  YT_CLIENT_ID: S.YT_CLIENT_ID || '',
  YT_CLIENT_SECRET: S.YT_CLIENT_SECRET || '',
  REGIAO: 'BR',
  SEGUNDOS_POR_IMAGEM: 6,

  /* Quadrados. "provider" = ID do serviço no TMDB (null = sem carrossel de catálogo).
     "match" = como achar o app instalado na TV pelo nome/ID. "ids" = IDs conhecidos, tentados primeiro. */
  APPS: [
    { nome: 'Apple TV',    cor: '#3a3f4b', provider: [350, 2243],  match: /apple.?tv|aria-video/i,        ids: ['com.samsung.tv.aria-video'] },
    { nome: 'Netflix',     cor: '#c1121f', provider: [8, 1796],  match: /netflix/i,                    ids: ['RN1MCdNq8t.Netflix', 'org.tizen.netflix-app'] },
    { nome: 'Prime Video', cor: '#1273c4', provider: [119, 2100, 582, 531],  match: /prime.?video|amazon/i,        ids: ['evKhCgZelL.AmazonIgnitionLauncher2', 'org.tizen.ignition'] },
    { nome: 'Disney+',     cor: '#12357a', provider: [337],  match: /disney/i,                     ids: ['MCmYXNxgcu.DisneyPlus'] },
    { nome: 'Max',         cor: '#5b21b6', provider: [1899, 384], match: /hbo|\bmax\b/i,                ids: [] },
    { nome: 'Globoplay',   cor: '#d9480f', provider: [307],  match: /globo/i,                      ids: [] },
    { nome: 'Claro tv+',   cor: '#da291c', provider: [484, 167], match: /claro/i,                ids: [] },
    { nome: 'Crunchyroll', cor: '#f47521', provider: [283, 1968], match: /crunchyroll/i,           ids: [] },
    { nome: 'YouTube',     cor: '#b91c1c', provider: null, match: /^youtube$/i, ids: ['9Ur5IzDKqV.TizenYouTube', '111299001912'] },
    { nome: 'Plex',        cor: '#3a3a3a', provider: [538], match: /plex/i,                       ids: [] }
  ],
  /* Botões de entrada HDMI acima dos quadrados (confira o número da porta atrás da TV) */
  HDMI: [
    { nome: 'PlayStation', porta: 1, icone: '🎮' },
    { nome: 'Switch 2',    porta: 2, icone: '🕹️' }
  ],
  /* Previsão do tempo (Open-Meteo, sem chave) — Vila Curuçá, Santo André */
  CLIMA: { lat: -23.64, lon: -46.49, cidade: 'Santo André' }
};
/* ===================================================================== */

var $ = function (id) { return document.getElementById(id); };
var focusRow = 2, hdmiIdx = 0, focusIdx = 0, tiles = [], installed = [], playerOn = false;

/* ---------- escala (na TV é sempre 1920x1080; no PC encolhe para caber) ---------- */
function fit() {
  var w = window.innerWidth || document.documentElement.clientWidth || 1920;
  var h = window.innerHeight || document.documentElement.clientHeight || 1080;
  var s = Math.min(w / 1920, h / 1080);
  if (!s || s < 0.2 || isTV) s = 1;
  $('stage').style.transform = 'scale(' + s + ')';
}
window.addEventListener('resize', fit); fit();

/* ---------- relógio ---------- */
function tick() {
  var d = new Date();
  var hh = ('0' + d.getHours()).slice(-2), mm = ('0' + d.getMinutes()).slice(-2);
  $('clock').textContent = hh + ':' + mm;
  try { var t = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); $('date').textContent = t.charAt(0).toUpperCase() + t.slice(1); } catch (e) {}
}
tick(); setInterval(tick, 15000);

function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.className = 'on';
  clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = ''; }, 3200);
}
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

/* ---------- player (retoma de onde parou) ---------- */
function playerMsg(html) { $('playerMsg').innerHTML = html; $('playerMsg').style.display = 'block'; $('playerFrame').style.display = 'none'; }
function startPlayer() {
  if (!CONFIG.PLAYER_URL || !CONFIG.PLAYLIST_ID) {
    playerMsg('<b>Player ainda não configurado.</b><br><br>Abra o index.html e preencha, no bloco CONFIG:<br>• PLAYER_URL — endereço https do player.html hospedado<br>• PLAYLIST_ID — ID da sua playlist do YouTube');
    $('nowTitle').textContent = 'Sua playlist aparece aqui';
    return;
  }
  var fila = store('fila') || '', chave = fila ? 'fila:' + fila.length + ':' + fila.slice(0, 11) : CONFIG.PLAYLIST_ID, same = store('lp.list') === chave;
  var url = CONFIG.PLAYER_URL + (CONFIG.PLAYER_URL.indexOf('?') < 0 ? '?' : '&') +
    (fila ? 'videos=' + fila : 'list=' + encodeURIComponent(CONFIG.PLAYLIST_ID)) +
    '&index=' + (same ? (store('lp.index') || 0) : 0) +
    '&t=' + (same ? (store('lp.time') || 0) : 0) +
    '&mute=' + ((isTV && !CONFIG.AUTO_YOUTUBE) ? 0 : 1) + (store('shuffle') === '1' ? '&shuffle=1' : '');
  store('lp.list', chave);
  $('playerFrame').src = url; playerOn = true;
}
function cmd(c) { if (!playerOn) return; try { $('playerFrame').contentWindow.postMessage({ cmd: c }, '*'); } catch (e) {} }
window.addEventListener('message', function (ev) {
  var m = ev.data || {};
  if (m.type === 'state') {
    if (m.title) $('nowTitle').textContent = m.title;
    $('nowAuthor').textContent = (m.author || '').replace(/ - Topic$/, '');
    $('nowLabel').textContent = m.playing ? 'Tocando agora' : 'Pausado';
    store('lp.index', m.index); store('lp.time', m.time);
  } else if (m.type === 'error') {
    if (m.code === 153) toast('YouTube recusou o player (erro 153): confira se o PLAYER_URL é https');
    else if (m.code !== 100 && m.code !== 101 && m.code !== 150) toast('Erro do YouTube: ' + m.code);
  }
});

/* ---------- quadrados ---------- */
var VISIVEIS = 7, TILE_GAP = 24, TILE_H = 270,
    TILE_W = Math.floor((1840 - (VISIVEIS - 1) * TILE_GAP) / VISIVEIS);
function buildTiles() {
  var track = $('track');
  CONFIG.APPS.forEach(function (app, i) {
    var el = document.createElement('div'); el.className = 'tile';
    el.style.background = 'linear-gradient(150deg, ' + app.cor + ' 0%, #10141c 100%)';
    el.innerHTML = '<div class="slide a"></div><div class="slide b"></div><div class="big"></div>' +
      '<div class="shade"></div><div class="badge"></div><div class="tag"></div><div class="cap"></div>';
    el.querySelector('.badge').style.background = app.cor;
    el.querySelector('.badge').textContent = app.nome;
    el.querySelector('.big').textContent = app.nome;
    el.querySelector('.shade').style.display = 'none';
    el.querySelector('.badge').style.display = 'none';
    el.addEventListener('click', function () { focusRow = 2; focusIdx = i; paint(); launch(app); });
    el.style.width = TILE_W + 'px'; el.style.height = TILE_H + 'px';
    track.appendChild(el);
    tiles.push({ app: app, el: el, slides: [], pos: -1, front: 'a' });
  });
}

function show(t) {
  if (!t.slides.length) return;
  t.pos = (t.pos + 1) % t.slides.length;
  var s = t.slides[t.pos], img = new Image();
  img.onload = function () {
    var next = t.front === 'a' ? 'b' : 'a';
    t.el.querySelector('.slide.' + next).style.backgroundImage = 'url("' + s.img + '")';
    t.el.querySelector('.slide.' + next).className = 'slide ' + next + ' on';
    t.el.querySelector('.slide.' + t.front).className = 'slide ' + t.front;
    t.front = next;
    t.el.querySelector('.big').style.display = 'none';
    t.el.querySelector('.shade').style.display = 'block';
    t.el.querySelector('.badge').style.display = 'block';
    t.el.querySelector('.tag').textContent = s.tag;
    t.el.querySelector('.cap').textContent = s.titulo;
  };
  img.src = s.img;
}

function iso(d) { return d.toISOString().slice(0, 10); }
function tmdb(path, extra) {
  var url = 'https://api.themoviedb.org/3' + path + '?api_key=' + CONFIG.TMDB_KEY + '&language=pt-BR' +
    '&watch_region=' + CONFIG.REGIAO + '&with_watch_monetization_types=flatrate&sort_by=popularity.desc' + extra;
  return fetch(url).then(function (r) { return r.ok ? r.json() : { results: [] }; })
    .catch(function () { return { results: [] }; });
}
function mix(t) {
  var fav = (t.fav || []).slice(), cat = (t.cat || []).slice(), out = [];
  /* favoritas primeiro e repetidas a cada 2 do catálogo, para aparecerem bastante */
  if (!fav.length) out = cat;
  else if (!cat.length) out = fav;
  else { var k = 0; while (cat.length) { out.push(fav[k++ % fav.length]); out.push(cat.shift()); if (cat.length) out.push(cat.shift()); } }
  if (out.length) { var first = !t.slides.length; t.slides = out; if (first) { t.pos = -1; show(t); } }
}
function loadCatalog(t) {
  var p = t.app.provider; if (!p || !CONFIG.TMDB_KEY || t.pessoal) return;
  var hoje = new Date(), antes = new Date(hoje.getTime() - 21 * 864e5);
  var ps = p.join('|');
  Promise.all([
    tmdb('/discover/tv', '&with_watch_providers=' + ps + '&air_date.gte=' + iso(antes) + '&air_date.lte=' + iso(hoje)),
    tmdb('/discover/movie', '&with_watch_providers=' + ps)
  ]).then(function (res) {
    var pick = function (list, n, tag) {
      return (list || []).filter(function (x) { return x.poster_path || x.backdrop_path; }).slice(0, n).map(function (x) {
        return { titulo: x.name || x.title || '', tag: tag,
          img: 'https://image.tmdb.org/t/p/w500' + (x.poster_path || x.backdrop_path) };
      });
    };
    var tv = pick(res[0].results, 4, 'Episódio novo'), mv = pick(res[1].results, 3, 'Filme'), out = [];
    while (tv.length || mv.length) { if (tv.length) out.push(tv.shift()); if (mv.length) out.push(mv.shift()); }
    if (!t.pessoal) { t.cat = out; mix(t); }
  });
}

/* ---------- YouTube: inscrições + curtidos (login por código) ---------- */
var YT = { api: 'https://www.googleapis.com/youtube/v3', token: null, exp: 0 };
function ytStore(k, v) { return store('yt.' + k, v); }
function form(o) { return Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }
function post(url, data) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(data) })
    .then(function (r) { return r.json(); });
}
function codeBox(html) {
  var b = $('codeBox');
  if (!b) { b = document.createElement('div'); b.id = 'codeBox'; $('stage').appendChild(b); }
  b.innerHTML = html || ''; b.style.display = html ? 'block' : 'none';
}
function ytConnect() {
  if (!CONFIG.YT_CLIENT_ID || !CONFIG.YT_CLIENT_SECRET) { toast('Falta configurar o login do YouTube'); return; }
  post('https://oauth2.googleapis.com/device/code', { client_id: CONFIG.YT_CLIENT_ID, scope: 'https://www.googleapis.com/auth/youtube.readonly' })
    .then(function (d) {
      if (!d.user_code) { toast('Google recusou: ' + (d.error || 'erro')); return; }
      codeBox('<div class="cbT">Conectar o YouTube</div><div class="cbS">No celular, abra</div>' +
        '<div class="cbU">' + (d.verification_url || 'google.com/device') + '</div><div class="cbS">e digite o código</div>' +
        '<div class="cbC">' + d.user_code + '</div><div class="cbS">Aperte Voltar para cancelar</div>');
      var stop = Date.now() + (d.expires_in || 1800) * 1000, wait = (d.interval || 5) * 1000;
      (function poll() {
        if (!$('codeBox') || $('codeBox').style.display === 'none') return;
        if (Date.now() > stop) { codeBox(''); toast('O código expirou, aperte o verde de novo'); return; }
        post('https://oauth2.googleapis.com/token', { client_id: CONFIG.YT_CLIENT_ID, client_secret: CONFIG.YT_CLIENT_SECRET,
          device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })
          .then(function (t) {
            if (t.access_token) {
              if (t.refresh_token) ytStore('refresh', t.refresh_token);
              YT.token = t.access_token; YT.exp = Date.now() + (t.expires_in - 60) * 1000;
              codeBox(''); toast('YouTube conectado!'); loadYouTube();
            } else if (t.error === 'authorization_pending' || t.error === 'slow_down') {
              if (t.error === 'slow_down') wait += 5000; setTimeout(poll, wait);
            } else { codeBox(''); toast('Login cancelado: ' + t.error); }
          }).catch(function () { setTimeout(poll, wait); });
      })();
    }).catch(function () { toast('Sem conexão com o Google'); });
}
function ytToken() {
  if (YT.token && Date.now() < YT.exp) return Promise.resolve(YT.token);
  var rt = ytStore('refresh'); if (!rt || !CONFIG.YT_CLIENT_SECRET) return Promise.resolve(null);
  return post('https://oauth2.googleapis.com/token', { client_id: CONFIG.YT_CLIENT_ID, client_secret: CONFIG.YT_CLIENT_SECRET,
    refresh_token: rt, grant_type: 'refresh_token' }).then(function (t) {
      if (!t.access_token) return null;
      YT.token = t.access_token; YT.exp = Date.now() + (t.expires_in - 60) * 1000; return YT.token;
    }).catch(function () { return null; });
}
function ytGet(path, tok) {
  return fetch(YT.api + path, { headers: { Authorization: 'Bearer ' + tok } })
    .then(function (r) { return r.ok ? r.json() : { items: [] }; }).catch(function () { return { items: [] }; });
}
function thumb(sn) {
  var t = sn.thumbnails || {}; return (t.high || t.medium || t['default'] || {}).url;
}
function loadYouTube() {
  var t = null; tiles.forEach(function (x) { if (x.app.nome === 'YouTube') t = x; });
  if (!t) return;
  ytToken().then(function (tok) {
    if (!tok) { t.el.querySelector('.big').innerHTML = 'YouTube<div class="hint">🟢 conectar conta</div>'; return; }
    Promise.all([
      ytGet('/subscriptions?part=snippet&mine=true&maxResults=50&order=relevance', tok),
      ytGet('/videos?part=snippet&myRating=like&maxResults=8', tok)
    ]).then(function (r) {
      var chans = (r[0].items || []).slice(0, 25).map(function (s) { return s.snippet.resourceId.channelId; });
      var liked = (r[1].items || []).map(function (v) {
        return { titulo: v.snippet.title, tag: 'Curtido', img: thumb(v.snippet) };
      });
      return Promise.all(chans.map(function (c) {
        return ytGet('/playlistItems?part=snippet&maxResults=2&playlistId=UU' + c.slice(2), tok);
      })).then(function (ups) {
        var semana = Date.now() - 7 * 864e5, vids = [];
        ups.forEach(function (u) { (u.items || []).forEach(function (i) {
          var p = new Date(i.snippet.publishedAt).getTime();
          if (p >= semana && thumb(i.snippet)) vids.push({ p: p, titulo: i.snippet.title,
            tag: 'Novo · ' + (i.snippet.videoOwnerChannelTitle || i.snippet.channelTitle || ''), img: thumb(i.snippet) });
        }); });
        vids.sort(function (a, b) { return b.p - a.p; });
        t.fav = vids.slice(0, 10); t.cat = liked; mix(t);
      });
    });
  });
}

/* ---------- séries favoritas da conta TMDB ---------- */
function tagFor(d) {
  var hoje = iso(new Date()), dia = 864e5, agora = new Date(hoje).getTime();
  var next = d.next_episode_to_air && d.next_episode_to_air.air_date;
  var last = d.last_episode_to_air && d.last_episode_to_air.air_date;
  if (next === hoje || last === hoje) return 'Episódio hoje';
  if (last && agora - new Date(last).getTime() <= 7 * dia) return 'Episódio novo';
  if (next && new Date(next).getTime() - agora <= 7 * dia) {
    var p = next.split('-'); return 'Novo ep. ' + p[2] + '/' + p[1];
  }
  return 'Sua favorita';
}
function loadFavorites() {
  if (!CONFIG.TMDB_SESSION || !CONFIG.TMDB_ACCOUNT) return;
  var base = 'https://api.themoviedb.org/3';
  var auth = '?api_key=' + CONFIG.TMDB_KEY + '&language=pt-BR';
  var favUrl = base + '/account/' + CONFIG.TMDB_ACCOUNT + '/favorite/tv' + auth + '&session_id=' + CONFIG.TMDB_SESSION + '&sort_by=created_at.desc';
  var pega = function (p) { return fetch(favUrl + '&page=' + p).then(function (r) { return r.ok ? r.json() : { results: [] }; }); };
  pega(1)
    .then(function (f1) {
      var extras = [];
      for (var p = 2; p <= Math.min(f1.total_pages || 1, 5); p++) extras.push(pega(p));
      return Promise.all(extras).then(function (rs) {
        return { results: rs.reduce(function (acc, r) { return acc.concat(r.results || []); }, f1.results || []) };
      });
    })
    .then(function (fav) {
      return Promise.all((fav.results || []).map(function (s) {
        return fetch(base + '/tv/' + s.id + auth + '&append_to_response=watch%2Fproviders')
          .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      }));
    })
    .then(function (shows) {
      tiles.forEach(function (t) { t.fav = []; });
      AGENDA = [];
      shows.forEach(function (d) {
        if (!d || !(d.poster_path || d.backdrop_path)) return;
        var wp = (d['watch/providers'] && d['watch/providers'].results && d['watch/providers'].results[CONFIG.REGIAO]) || {};
        var ids = (wp.flatrate || []).concat(wp.ads || []).map(function (x) { return x.provider_id; });
        var slide = { titulo: d.name, tag: tagFor(d), img: 'https://image.tmdb.org/t/p/w500' + (d.poster_path || d.backdrop_path) };
        AGENDA.push({ nome: d.name, next: d.next_episode_to_air, last: d.last_episode_to_air, ativa: d.in_production, prov: ids, servico: ((wp.flatrate || wp.ads || [])[0] || {}).provider_name || '' });
        tiles.forEach(function (t) {
          var p = t.app.provider || [];
          for (var i = 0; i < p.length; i++) if (ids.indexOf(p[i]) >= 0) { t.fav.push(slide); break; }
        });
      });
      tiles.forEach(mix);
    }).catch(function () {});
}
function startCarousels() {
  loadFavorites();
  setInterval(loadFavorites, 3 * 3600 * 1000);
  loadYouTube();
  setInterval(loadYouTube, 3600 * 1000);             /* YouTube a cada 1h */        /* favoritas a cada 3h */
  tiles.forEach(function (t, i) {
    loadCatalog(t);
    setTimeout(function () {
      setInterval(function () { show(t); }, CONFIG.SEGUNDOS_POR_IMAGEM * 1000);
    }, i * 900);                                   /* desencontra as trocas */
    setInterval(function () { loadCatalog(t); }, 6 * 3600 * 1000);   /* atualiza o catálogo a cada 6h */
  });
}

/* ---------- abrir apps ---------- */
function loadInstalled() {
  if (!isTV) return;
  try { tizen.application.getAppsInfo(function (list) { installed = list || []; }, function () {}); } catch (e) {}
}
function launch(app) {
  if (app.acao === 'tv') {                   /* volta para a tela normal da Samsung */
    if (!isTV) { toast('Na TV isto voltaria para a tela da Samsung'); return; }
    try { tizen.application.getCurrentApplication().hide(); } catch (e) { toast('Aperte Home para ver a tela da TV'); }
    return;
  }
  if (!isTV) { toast('Na TV isto abriria: ' + app.nome); return; }
  var ids = app.ids.slice();                 /* IDs oficiais primeiro */
  installed.forEach(function (a) {
    if (app.match.test(a.name || '') || app.match.test(a.id || '')) { if (ids.indexOf(a.id) < 0) ids.push(a.id); }
  });
  (function tryNext() {
    if (!ids.length) { toast(app.nome + ' não foi encontrado nesta TV'); return; }
    var id = ids.shift();
    try {
      tizen.application.launch(id, function () { cmd('pause'); }, tryNext);
      launch.last = id;
    } catch (e) { tryNext(); }
  })();
}

/* ---------- foco e controle remoto ---------- */
function paint() {
  $('stage').className = focusRow === 0 ? 'videoOnly' : '';
  tiles.forEach(function (t, i) { t.el.className = 'tile' + (focusRow === 2 && i === focusIdx ? ' focus' : ''); });
  var hb = document.querySelectorAll('.hdmi');
  for (var h = 0; h < hb.length; h++) hb[h].className = 'hdmi' + (focusRow === 1 && h === hdmiIdx ? ' focus' : '');
  if ($('gear')) { $('gear').className = focusRow === 3 && topIdx === 1 ? 'focus' : ''; $('listBtn').className = focusRow === 3 && topIdx === 0 ? 'focus' : ''; }
  var step = TILE_W + TILE_GAP, visible = VISIVEIS;
  if (focusIdx < paint.first) paint.first = focusIdx;
  else if (focusIdx > paint.first + visible - 1) paint.first = focusIdx - visible + 1;
  $('track').style.transform = 'translateX(' + (-paint.first * step) + 'px)';
}
paint.first = 0;

var KEY = { RED: 403, GREEN: 404, YELLOW: 405, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 10009, PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, NEXT: 10233, PREV: 10232, FF: 417, RW: 412 };
document.addEventListener('keydown', function (e) {
  var k = e.keyCode;
  if (cfg.open) { cfgKey(k); e.preventDefault(); return; }
  if (hdmiOn) {                                   /* vendo o videogame: só o Voltar importa */
    if (k === KEY.BACK) { closeHdmi(); e.preventDefault(); }
    return;
  }
  if (k === KEY.UP) focusRow = ({ 2: 1, 1: 3, 3: 0, 0: 0 })[focusRow];
  else if (k === KEY.DOWN) focusRow = ({ 0: 3, 3: 1, 1: 2, 2: 2 })[focusRow];
  else if (k === KEY.LEFT) {
    if (focusRow === 2) focusIdx = Math.max(0, focusIdx - 1);
    else if (focusRow === 1) hdmiIdx = Math.max(0, hdmiIdx - 1); else if (focusRow === 3) topIdx = 0; else cmd('prev');
  }
  else if (k === KEY.RIGHT) {
    if (focusRow === 2) focusIdx = Math.min(tiles.length - 1, focusIdx + 1);
    else if (focusRow === 1) hdmiIdx = Math.min(CONFIG.HDMI.length - 1, hdmiIdx + 1); else if (focusRow === 3) topIdx = 1; else cmd('next');
  }
  else if (k === KEY.OK) {
    if (!okHold.timer && !okHold.fired) {
      okHold.timer = setTimeout(function () {
        okHold.timer = null; okHold.fired = true;
        toast('Abrindo o YouTube…'); launch(youtubeApp());
      }, 800);
    }
    e.preventDefault(); return;
  }
  else if (k === KEY.PLAYPAUSE) cmd('toggle');
  else if (k === KEY.PLAY) cmd('play');
  else if (k === KEY.PAUSE) cmd('pause');
  else if (k === KEY.NEXT || k === KEY.FF) cmd('next');
  else if (k === KEY.PREV || k === KEY.RW) cmd('prev');
  else if (k === KEY.RED) { loginYouTube(); return; }
  else if (k === KEY.GREEN) { ytConnect(); return; }
  else if (k === KEY.YELLOW) { plexConnect(); return; }
  else if (k === KEY.BACK && $('codeBox') && $('codeBox').style.display === 'block') { codeBox(''); }
  else if (k === KEY.BACK) { if (focusRow !== 2) focusRow = 2; else return; }
  else return;
  e.preventDefault(); paint();
});

var okHold = { timer: null, fired: false };
function youtubeApp() {
  for (var i = 0; i < CONFIG.APPS.length; i++) if (CONFIG.APPS[i].nome === 'YouTube') return CONFIG.APPS[i];
}
document.addEventListener('keyup', function (e) {
  if (e.keyCode !== KEY.OK) return;
  if (cfg.open) { clearTimeout(okHold.timer); okHold.timer = null; okHold.fired = false; return; }
  if (okHold.timer) {                         /* soltou antes de 0,8 s: clique normal */
    clearTimeout(okHold.timer); okHold.timer = null;
    if (focusRow === 2) launch(tiles[focusIdx].app);
    else if (focusRow === 1) openHdmi(CONFIG.HDMI[hdmiIdx]);
    else if (focusRow === 3) { if (topIdx === 0) openAgenda(); else openCfg(); }
    else cmd('toggle');
    paint();
  }
  okHold.fired = false;
  e.preventDefault();
});

if (isTV) {
  try { tizen.tvinputdevice.registerKeyBatch(['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaTrackNext', 'MediaTrackPrevious', 'MediaFastForward', 'MediaRewind']); } catch (e) {}
  /* ao voltar de outro app, retoma a música */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { cmd('play'); loadInstalled(); } });
}

/* ---------- login no YouTube (Premium sem anúncios) ----------
   Abre o login do Google na própria janela do app. Depois de entrar,
   saia do app (botão Home) e abra o Meu Launcher de novo: o login fica salvo. */
function loginYouTube() {
  toast('Abrindo login do Google… depois de entrar, aperte Home e reabra o launcher');
  setTimeout(function () {
    location.href = 'https://accounts.google.com/v3/signin/identifier?continue=' +
      encodeURIComponent('https://www.youtube.com/signin?action_handle_signin=true&app=desktop&hl=pt&next=' +
        encodeURIComponent('https://www.youtube.com/')) +
      '&hl=pt-BR&service=youtube&flowName=GlifWebSignIn&flowEntry=ServiceLogin';
  }, 1500);
}

/* ---------- tocar a playlist no app oficial do YouTube ---------- */
function playOnYouTube() {
  var payload = (CONFIG.PRIMEIRO_VIDEO ? 'v=' + CONFIG.PRIMEIRO_VIDEO + '&' : '') + 'list=' + CONFIG.PLAYLIST_ID;
  var yt = youtubeApp(), ids = yt.ids.slice();
  function viaDial() {                       /* plano B: o mesmo comando do "transmitir" */
    fetch('http://127.0.0.1:8080/ws/apps/YouTube', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: payload })
      .then(function (r) { if (!r.ok) toast('YouTube recusou o comando (' + r.status + ')'); })
      .catch(function () { toast('Não consegui abrir o YouTube'); });
  }
  if (!isTV) { toast('Na TV isto tocaria a playlist no YouTube'); return; }
  (function next() {
    if (!ids.length) { viaDial(); return; }
    var id = ids.shift();
    try {
      var ac = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/default', null, null, null,
        [new tizen.ApplicationControlData('PAYLOAD', [payload])]);
      tizen.application.launchAppControl(ac, id, function () {}, next);
    } catch (e) { next(); }
  })();
}

/* ---------- entradas HDMI ---------- */
var hdmiOn = false, rc = null;
function buildBar() {
  var box = $('hdmiBox');
  CONFIG.HDMI.forEach(function (h, i) {
    var b = document.createElement('div'); b.className = 'hdmi';
    b.textContent = h.icone + '  ' + h.nome;
    b.addEventListener('click', function () { focusRow = 1; hdmiIdx = i; paint(); openHdmi(h); });
    box.appendChild(b);
  });
}
/* 1º jeito: troca a entrada da TV de verdade (modo jogo continua funcionando),
   mandando a tecla HDMI pelo controle remoto de rede da própria TV.
   Na primeira vez a TV pergunta se permite o "Meu Launcher": escolha Permitir. */
function remoteKey(key, ok, fail) {
  var tok = store('rc.token');
  var url = 'ws://127.0.0.1:8001/api/v2/channels/samsung.remote.control?name=' + btoa('Meu Launcher') + (tok ? '&token=' + tok : '');
  var done = false, ws;
  try { ws = new WebSocket(url); } catch (e) { fail(); return; }
  var t = setTimeout(function () { if (!done) { done = true; try { ws.close(); } catch (e) {} fail(); } }, 6000);
  ws.onmessage = function (ev) {
    var m = {}; try { m = JSON.parse(ev.data); } catch (e) {}
    if (m.event === 'ms.channel.connect') {
      if (m.data && m.data.token) store('rc.token', m.data.token);
      ws.send(JSON.stringify({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: key, Option: 'false', TypeOfRemote: 'SendRemoteKey' } }));
      done = true; clearTimeout(t); setTimeout(function () { try { ws.close(); } catch (e) {} }, 800); ok();
    } else if (m.event === 'ms.channel.unauthorized') { done = true; clearTimeout(t); fail(); }
  };
  ws.onerror = function () { if (!done) { done = true; clearTimeout(t); fail(); } };
}
/* 2º jeito: mostra o HDMI em tela cheia dentro do launcher (Voltar retorna) */
function showHdmiWindow(h) {
  try {
    tizen.systeminfo.getPropertyValue('VIDEOSOURCE', function (vs) { var lig = vs.connected || []; var src = lig.filter(function (s) { return s.type === 'HDMI' && s.number === h.porta; })[0]; if (!src) { toast('Nada ligado no HDMI ' + h.porta + ' (ligados: ' + lig.map(function (s) { return s.type + ' ' + s.number; }).join(', ') + ')'); return; }
    tizen.tvwindow.setSource(src, function () {
      tizen.tvwindow.show(function () {
        hdmiOn = true; document.body.style.background = 'transparent'; $('stage').style.visibility = 'hidden';
      }, function (e) { toast('Não consegui mostrar o HDMI ' + h.porta + ': ' + e.message); }, ['0px', '0px', '1920px', '1080px'], 'MAIN');
    }, function (e) { toast('HDMI ' + h.porta + ' indisponível: ' + e.message); }, 'MAIN');
    }, function (e) { toast('Não consegui listar as entradas: ' + e.message); });
  } catch (e) { toast('Esta TV não deixou trocar a entrada: ' + e.message); }
}
function openHdmi(h) {
  if (!isTV) { toast('Na TV isto abriria o ' + h.nome + ' (HDMI ' + h.porta + ')'); return; }
  cmd('pause');
  remoteKey('KEY_HDMI' + h.porta, function () {}, function () { showHdmiWindow(h); });
}
function closeHdmi() {
  try { tizen.tvwindow.hide(function () {}, function () {}, 'MAIN'); } catch (e) {}
  hdmiOn = false; document.body.style.background = ''; $('stage').style.visibility = ''; cmd('play'); paint();
}

/* ---------- previsão do tempo ---------- */
var CLIMA_ICONES = [[0, '☀️', 'Céu limpo'], [1, '🌤️', 'Poucas nuvens'], [2, '⛅', 'Parcialmente nublado'], [3, '☁️', 'Nublado'],
  [45, '🌫️', 'Neblina'], [51, '🌦️', 'Garoa'], [61, '🌧️', 'Chuva'], [66, '🌧️', 'Chuva congelada'], [71, '🌨️', 'Neve'],
  [80, '🌦️', 'Pancadas de chuva'], [95, '⛈️', 'Trovoadas']];
function climaInfo(code) { var r = CLIMA_ICONES[0]; CLIMA_ICONES.forEach(function (c) { if (code >= c[0]) r = c; }); return r; }
function loadClima() {
  var c = CONFIG.CLIMA;
  fetch('https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=America%2FSao_Paulo&forecast_days=1')
    .then(function (r) { return r.json(); })
    .then(function (d) {
      var i = climaInfo(d.current.weather_code);
      $('wIcon').textContent = i[1];
      $('wTemp').textContent = Math.round(d.current.temperature_2m) + '°';
      $('wDesc').textContent = i[2] + ' · ' + Math.round(d.daily.temperature_2m_max[0]) + '° / ' +
        Math.round(d.daily.temperature_2m_min[0]) + '° · chuva ' + (d.daily.precipitation_probability_max[0] || 0) + '%';
    }).catch(function () {});
}

/* ---------- Plex: seu servidor (continuar assistindo + adicionados) ----------
   Conecta pelo código de 4 letras em plex.tv/link (botão amarelo). */
var PLEX = { cid: null };
function plexHeaders(tok) {
  if (!PLEX.cid) { PLEX.cid = store('plex.cid') || ('meu-launcher-' + Date.now().toString(36)); store('plex.cid', PLEX.cid); }
  var h = { 'Accept': 'application/json', 'X-Plex-Product': 'Meu Launcher', 'X-Plex-Client-Identifier': PLEX.cid };
  if (tok) h['X-Plex-Token'] = tok;
  return h;
}
function plexTile() { var t = null; tiles.forEach(function (x) { if (x.app.nome === 'Plex') t = x; }); return t; }
function plexConnect() {
  fetch('https://plex.tv/api/v2/pins?strong=false', { method: 'POST', headers: plexHeaders() })
    .then(function (r) { return r.json(); })
    .then(function (pin) {
      if (!pin.code) { toast('O Plex não respondeu, tente de novo'); return; }
      codeBox('<div class="cbT">Conectar o Plex</div><div class="cbS">No celular ou PC, abra</div>' +
        '<div class="cbU">plex.tv/link</div><div class="cbS">e digite o código</div>' +
        '<div class="cbC">' + pin.code + '</div><div class="cbS">Aperte Voltar para cancelar</div>');
      var fim = Date.now() + 15 * 60 * 1000;
      (function poll() {
        if (!$('codeBox') || $('codeBox').style.display === 'none') return;
        if (Date.now() > fim) { codeBox(''); toast('O código expirou, aperte o amarelo de novo'); return; }
        fetch('https://plex.tv/api/v2/pins/' + pin.id, { headers: plexHeaders() })
          .then(function (r) { return r.json(); })
          .then(function (p) {
            if (p.authToken) { store('plex.token', p.authToken); store('plex.server', ''); codeBox(''); toast('Plex conectado!'); loadPlex(); }
            else setTimeout(poll, 3000);
          }).catch(function () { setTimeout(poll, 5000); });
      })();
    }).catch(function () { toast('Sem conexão com o Plex'); });
}
function plexServer(tok) {
  var salvo = store('plex.server');
  if (salvo) { try { return Promise.resolve(JSON.parse(salvo)); } catch (e) {} }
  return fetch('https://plex.tv/api/v2/resources?includeHttps=1&includeRelay=1', { headers: plexHeaders(tok) })
    .then(function (r) { return r.json(); })
    .then(function (list) {
      var srv = (list || []).filter(function (r) { return /server/.test(r.provides || ''); })
        .sort(function (a, b) { return (b.owned ? 1 : 0) - (a.owned ? 1 : 0); })[0];
      if (!srv) return null;
      var cons = (srv.connections || []).slice().sort(function (a, b) {
        return (b.local ? 2 : 0) + (b.relay ? 0 : 1) - ((a.local ? 2 : 0) + (a.relay ? 0 : 1));
      });
      /* testa as conexões em ordem (rede de casa primeiro) e fica com a primeira que responder */
      return new Promise(function (ok) {
        (function tenta(i) {
          if (i >= cons.length) { ok(null); return; }
          var c = cons[i], tk = srv.accessToken || tok, done = false;
          var t = setTimeout(function () { if (!done) { done = true; tenta(i + 1); } }, 4000);
          fetch(c.uri + '/identity', { headers: plexHeaders(tk) }).then(function (r) {
            if (done) return; done = true; clearTimeout(t);
            if (r.ok) { var s = { uri: c.uri, token: tk, nome: srv.name }; store('plex.server', JSON.stringify(s)); ok(s); }
            else tenta(i + 1);
          }).catch(function () { if (!done) { done = true; clearTimeout(t); tenta(i + 1); } });
        })(0);
      });
    }).catch(function () { return null; });
}
function plexImg(s, path) {
  return s.uri + '/photo/:/transcode?width=400&height=600&minSize=1&upscale=1&url=' + encodeURIComponent(path) + '&X-Plex-Token=' + s.token;
}
function plexItem(s, m, tag) {
  var ep = m.type === 'episode';
  var titulo = ep ? (m.grandparentTitle + ' · T' + m.parentIndex + 'E' + m.index) : (m.parentTitle && m.type === 'season' ? m.parentTitle + ' · ' + m.title : m.title);
  var img = m.grandparentThumb && ep ? m.grandparentThumb : (m.parentThumb && m.type === 'season' ? m.parentThumb : m.thumb);
  return img ? { titulo: titulo, tag: tag, img: plexImg(s, img) } : null;
}
function loadPlex() {
  var t = plexTile(), tok = store('plex.token');
  if (!t) return;
  if (!tok) { t.el.querySelector('.big').innerHTML = 'Plex<div class="hint">🟡 conectar servidor</div>'; return; }
  plexServer(tok).then(function (s) {
    if (!s) { toast('Não achei o seu servidor Plex (ele está ligado?)'); store('plex.server', ''); return; }
    var get = function (p) {
      return fetch(s.uri + p, { headers: plexHeaders(s.token) }).then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (d) { return (d.MediaContainer && d.MediaContainer.Metadata) || []; }).catch(function () { return []; });
    };
    Promise.all([get('/library/onDeck?X-Plex-Container-Size=10'), get('/library/recentlyAdded?X-Plex-Container-Size=12')])
      .then(function (r) {
        t.pessoal = true;
        t.fav = r[0].map(function (m) { return plexItem(s, m, 'Continuar'); }).filter(Boolean);
        t.cat = r[1].map(function (m) { return plexItem(s, m, 'Novo no Plex'); }).filter(Boolean);
        t.slides = []; mix(t);
      });
  });
}

/* ---------- configurações (engrenagem no canto superior direito) ---------- */
var AGENDA = [], topIdx = 1;
var cfg = { open: false, view: 'menu', sel: 0, moving: false, list: [], inicial: '', pls: null, marcadas: [] };
var plSalva = store('playlist'); if (plSalva) CONFIG.PLAYLIST_ID = plSalva;
function aplicarOrdem() {
  var o = null; try { o = JSON.parse(store('ordem') || 'null'); } catch (e) {}
  if (!o || !o.length) return;
  var pos = function (a, i) { var p = o.indexOf(a.nome); return p < 0 ? 1000 + i : p; };
  var idx = CONFIG.APPS.map(function (a, i) { return { a: a, p: pos(a, i) }; });
  idx.sort(function (x, y) { return x.p - y.p; });
  CONFIG.APPS = idx.map(function (x) { return x.a; });
}
function buildGear() {
  var g = document.createElement('div'); g.id = 'gear'; g.textContent = '⚙';
  g.addEventListener('click', function () { focusRow = 3; paint(); openCfg(); });
  $('stage').appendChild(g);
  var lb = document.createElement('div'); lb.id = 'listBtn'; lb.textContent = '☰';
  lb.addEventListener('click', function () { focusRow = 3; topIdx = 0; paint(); openAgenda(); });
  $('stage').appendChild(lb);
  var s = document.createElement('div'); s.id = 'settings';
  s.innerHTML = '<div class="panel"><div class="sTitle">Configurações</div>' +
    '<div class="sSub" id="sSub"></div><div id="sList"></div><div class="sHint" id="sHint"></div></div>';
  $('stage').appendChild(s);
}
function openCfg() {
  cfg.open = true; cfg.view = 'menu'; cfg.sel = 0; cfg.moving = false;
  $('settings').style.display = 'block'; renderCfg();
}
/* ---------- agenda: próximos episódios das séries favoritas ---------- */
var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function diaLabel(iso) {
  var p = iso.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]), h = new Date(); h.setHours(0, 0, 0, 0);
  var dif = Math.round((d - h) / 864e5), dm = p[2] + '/' + p[1];
  if (dif === 0) return 'Hoje';
  if (dif === 1) return 'Amanhã';
  if (dif === -1) return 'Ontem';
  return DIAS[d.getDay()] + ', ' + dm;
}
function epLabel(e) { return 'T' + e.season_number + 'E' + e.episode_number; }
function openAgenda() {
/* abre o app do serviço onde a série passa (episódio direto não é possível nos apps da TV) */
function abrirSerie(s) {
  var app = null;
  CONFIG.APPS.forEach(function (a) {
    if (app || !a.provider) return;
    for (var i = 0; i < a.provider.length; i++) if ((s.prov || []).indexOf(a.provider[i]) >= 0) { app = a; break; }
  });
  if (!app) { toast((s.servico || 'Este serviço') + ' não tem quadrado no launcher'); return; }
  closeCfg(); toast('Abrindo ' + s.nome + ' no ' + app.nome); launch(app);
}
  cfg.open = true; cfg.view = 'agenda'; cfg.sel = 0; cfg.moving = false;
  $('settings').style.display = 'block'; renderCfg();
}
function agendaItems() {
  if (!AGENDA.length) return [{ html: 'Nenhuma série favorita ainda — marque com ❤ no themoviedb.org', cls: ' reset' }];
  var hoje = iso(new Date()), semana = iso(new Date(Date.now() - 7 * 864e5)), prox = [], rec = [], sem = [];
  AGENDA.forEach(function (s) {
    if (s.next && s.next.air_date) prox.push({ s: s, e: s.next, d: s.next.air_date });
    if (s.last && s.last.air_date && s.last.air_date >= semana && s.last.air_date <= hoje) rec.push({ s: s, e: s.last, d: s.last.air_date });
    if ((!s.next || !s.next.air_date) && s.ativa) sem.push(s);
  });
  prox.sort(function (a, b) { return a.d < b.d ? -1 : 1; }); rec.sort(function (a, b) { return a.d > b.d ? -1 : 1; });
  var linha = function (x, tag) {
    return { html: '<span class="meta">' + esc(x.s.servico) + '</span><span class="quando' + (tag ? ' ' + tag : '') + '">' +
      diaLabel(x.d) + '</span>' + esc(x.s.nome) + ' <span class="ep">' + epLabel(x.e) + '</span>' };
      diaLabel(x.d) + '</span>' + esc(x.s.nome) + ' <span class="ep">' + epLabel(x.e) + '</span>', abre: x.s };
  var out = [];
  if (prox.length) { out.push({ html: 'Próximos episódios', cls: ' grupo' }); prox.forEach(function (x) { out.push(linha(x, x.d === hoje ? 'hoje' : '')); }); }
  if (rec.length) { out.push({ html: 'Saíram nos últimos 7 dias', cls: ' grupo' }); rec.forEach(function (x) { out.push(linha(x, 'saiu')); }); }
  if (sem.length) { out.push({ html: 'Sem data anunciada', cls: ' grupo' });
    sem.forEach(function (s) { out.push({ html: '<span class="meta">' + esc(s.servico) + '</span>' + esc(s.nome), cls: ' reset' }); }); }
    sem.forEach(function (s) { out.push({ html: '<span class="meta">' + esc(s.servico) + '</span>' + esc(s.nome), cls: ' reset', abre: s }); }); }
}
function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function cfgItems() {
  if (cfg.view === 'agenda') return agendaItems();
  if (cfg.view === 'menu') return [
    { html: '☰  Ordem dos quadrados' },
    { html: '♫  Playlist de fundo' }
  ];
  if (cfg.view === 'ordem') {
    var it = cfg.list.map(function (n, i) {
      var mv = i === cfg.sel && cfg.moving;
      return { html: '<span class="num">' + (i + 1) + '</span>' + esc(n) + (mv ? '<span class="arrows">▲▼</span>' : ''), cls: mv ? ' moving' : '' };
    });
    it.push({ html: '↺ Voltar para a ordem original', cls: ' reset' });
    return it;
  }
  var aleat = store('shuffle') === '1';
  var lista = [{ html: '🔀  Aleatório: <b>' + (aleat ? 'Ligado' : 'Desligado') + '</b>' }];
  if (cfg.pls === null) lista.push({ html: 'Carregando suas playlists…', cls: ' reset' });
  else if (cfg.pls === 'login') lista.push({ html: 'Conecte o YouTube: aperte 123 > verde e use o código', cls: ' reset' });
  else if (!cfg.pls.length) lista.push({ html: 'Nenhuma playlist encontrada na sua conta', cls: ' reset' });
  else cfg.pls.forEach(function (p) {
    var on = cfg.marcadas.indexOf(p.id) >= 0;
    lista.push({ html: '<span class="meta">' + p.qtd + ' vídeos' + (p.privada ? ' · privada' : '') + '</span>' +
      '<span class="chk' + (on ? ' on' : '') + '">' + (on ? '✓' : '') + '</span>' + esc(p.titulo), cls: on ? ' marcada' : '' });
  });
  return lista;
}
function renderCfg() {
  var subs = { agenda: 'Agenda das suas séries favoritas', menu: 'Escolha uma opção', ordem: 'Ordem dos quadrados',
    playlist: 'Playlists de fundo · marque as que devem tocar (' + cfg.marcadas.length + ' marcadas)' };
  var hints = { agenda: '▲▼ rolar · Voltar fecha', menu: '▲▼ escolher · OK abrir · Voltar fecha',
  var hints = { agenda: '▲▼ escolher · OK abre o app da série · Voltar fecha', menu: '▲▼ escolher · OK abrir · Voltar fecha',
    playlist: '▲▼ escolher · OK marca / desmarca · Voltar aplica' };
  $('sSub').textContent = subs[cfg.view]; $('sHint').textContent = hints[cfg.view];
  $('settings').querySelector('.sTitle').textContent = cfg.view === 'agenda' ? 'Lançamentos' : 'Configurações';
  var it = cfgItems(), MAX = 10, ini = Math.max(0, Math.min(cfg.sel - 4, it.length - MAX));
  $('sList').innerHTML = it.slice(ini, ini + MAX).map(function (x, k) {
    var i = ini + k;
    return '<div class="item' + (i === cfg.sel ? ' focus' : '') + (x.cls || '') + '">' + x.html + '</div>';
  }).join('') + (it.length > ini + MAX ? '<div class="more">▼ mais</div>' : '');
}
function loadPlaylists() {
  cfg.pls = null; renderCfg();
  ytToken().then(function (tok) {
    if (!tok) { cfg.pls = 'login'; renderCfg(); return; }
    ytGet('/playlists?part=snippet,contentDetails,status&mine=true&maxResults=50', tok).then(function (r) {
      cfg.pls = (r.items || []).map(function (p) {
        return { id: p.id, titulo: p.snippet.title, qtd: p.contentDetails ? p.contentDetails.itemCount : '?',
          privada: p.status && p.status.privacyStatus === 'private' };
      });
      if (cfg.view === 'playlist') renderCfg();
    });
  });
}
function marcadasSalvas() { try { return JSON.parse(store('pls.sel') || '[]'); } catch (e) { return []; } }
/* junta os vídeos das playlists marcadas numa fila única (até 150) e reinicia o fundo */
function montarFila(reiniciar) {
  var sel = marcadasSalvas();
  if (!sel.length) { store('fila', ''); if (reiniciar) startPlayer(); return; }
  ytToken().then(function (tok) {
    if (!tok) return;
    var ids = [];
    function pagina(pl, token, paginas) {
      return ytGet('/playlistItems?part=contentDetails,status&maxResults=50&playlistId=' + pl + (token ? '&pageToken=' + token : ''), tok)
        .then(function (r) {
          (r.items || []).forEach(function (i) {
            var v = i.contentDetails && i.contentDetails.videoId;
            if (v && !(i.status && i.status.privacyStatus === 'private') && ids.indexOf(v) < 0) ids.push(v);
          });
          if (r.nextPageToken && paginas < 3) return pagina(pl, r.nextPageToken, paginas + 1);
        });
    }
    sel.reduce(function (p, pl) { return p.then(function () { return pagina(pl, '', 0); }); }, Promise.resolve())
      .then(function () {
        if (!ids.length) { toast('As playlists marcadas não têm vídeos que dê para tocar'); return; }
        if (store('shuffle') === '1') for (var i = ids.length - 1; i > 0; i--) { var k = Math.floor(Math.random() * (i + 1)), t = ids[i]; ids[i] = ids[k]; ids[k] = t; }
        var nova = ids.slice(0, 150).join(',');
        var mudou = nova.split(',').sort().join() !== (store('fila') || '').split(',').sort().join();
        if (mudou || reiniciar) { store('fila', nova); if (reiniciar) { store('lp.index', 0); store('lp.time', 0); startPlayer(); } }
      });
  });
}
function aplicarMarcadas() {
  var antes = JSON.stringify(marcadasSalvas()), agora = JSON.stringify(cfg.marcadas);
  if (antes === agora) return;
  store('pls.sel', agora); toast(cfg.marcadas.length ? 'Montando a fila com ' + cfg.marcadas.length + ' playlists…' : 'Voltando para a playlist padrão');
  montarFila(true);
}
function closeCfg() {
  cfg.open = false; cfg.moving = false; $('settings').style.display = 'none'; paint();
}
function cfgKey(k) {
  var it = cfgItems(), n = it.length, s = cfg.sel;
  if (cfg.view === 'ordem') {
    var l = cfg.list, m = l.length;
    if (k === KEY.UP) {
      if (cfg.moving && s > 0 && s < m) { var t = l[s - 1]; l[s - 1] = l[s]; l[s] = t; }
      cfg.sel = Math.max(0, s - 1);
    } else if (k === KEY.DOWN) {
      if (cfg.moving && s < m - 1) { var u = l[s + 1]; l[s + 1] = l[s]; l[s] = u; cfg.sel = s + 1; }
      else if (!cfg.moving) cfg.sel = Math.min(m, s + 1);
    } else if (k === KEY.OK) {
      if (s === m) { store('ordem', ''); cfg.open = false; location.reload(); return; }
      cfg.moving = !cfg.moving;
    } else if (k === KEY.BACK) {
      if (cfg.moving) cfg.moving = false;
      else if (l.join('|') !== cfg.inicial) { store('ordem', JSON.stringify(l)); cfg.open = false; location.reload(); return; }
      else { cfg.view = 'menu'; cfg.sel = 0; }
    } else return;
    renderCfg(); return;
  }
  if (k === KEY.UP) cfg.sel = Math.max(0, s - 1);
  else if (k === KEY.DOWN) cfg.sel = Math.min(n - 1, s + 1);
  else if (k === KEY.BACK) {
    if (cfg.view === 'menu' || cfg.view === 'agenda') { closeCfg(); return; }
    if (cfg.view === 'playlist') aplicarMarcadas();
    cfg.view = 'menu'; cfg.sel = 0;
  } else if (k === KEY.OK) {
    if (cfg.view === 'menu') {
      if (s === 0) { cfg.view = 'ordem'; cfg.list = CONFIG.APPS.map(function (a) { return a.nome; }); cfg.inicial = cfg.list.join('|'); }
      else { cfg.view = 'playlist'; cfg.marcadas = marcadasSalvas(); loadPlaylists(); }
      cfg.sel = 0; cfg.moving = false;
    } else if (cfg.view === 'agenda') {
      if (it[s] && it[s].abre) { abrirSerie(it[s].abre); return; }
    } else if (cfg.view === 'playlist') {
      if (s === 0) { store('shuffle', store('shuffle') === '1' ? '0' : '1'); startPlayer(); }
      else if (cfg.pls && cfg.pls.length && cfg.pls[s - 1]) {
        var id = cfg.pls[s - 1].id, pos = cfg.marcadas.indexOf(id);
        if (pos >= 0) cfg.marcadas.splice(pos, 1); else cfg.marcadas.push(id);
      }
    }
  } else return;
  renderCfg();
}

aplicarOrdem(); buildGear();
setTimeout(function () { montarFila(false); }, 20000); setInterval(function () { montarFila(false); }, 6 * 3600 * 1000);
buildBar(); loadClima(); setInterval(loadClima, 30 * 60 * 1000);
buildTiles(); paint(); loadInstalled(); startPlayer(); startCarousels();
if (CONFIG.AUTO_YOUTUBE) setTimeout(playOnYouTube, 2500);
loadPlex(); setInterval(loadPlex, 30 * 60 * 1000);
