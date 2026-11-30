/* Fungsi bersama Galeri Live Monfre: API, frame, layout cetak. */
(function () {
  var C = window.MONFRE_CONFIG || {};
  var M = { C: C };

  M.thumb = function (id, w) { return 'https://drive.google.com/thumbnail?id=' + id + '&sz=w' + w; };
  M.alt = function (id, w) { return 'https://lh3.googleusercontent.com/d/' + id + '=w' + w; };
  M.dl = function (id) { return 'https://drive.google.com/uc?export=download&id=' + id; };
  M.jam = function (t) { if (!t) return '-'; var d = new Date(t); return ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2); };
  M.store = function (k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  M.load = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  M.apiReady = function () { return !!(C.API_URL && C.API_URL.indexOf('http') === 0); };

  M.get = function (params) {
    var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return fetch(C.API_URL + '?' + q, { cache: 'no-store' }).then(function (r) { return r.json(); });
  };
  M.post = function (body) {
    return fetch(C.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  };

  /** Gambar dengan fallback alamat cadangan bila thumbnail Drive gagal. */
  M.setImg = function (im, id, w) {
    im.removeAttribute('data-f');
    im.onerror = function () { if (!im.dataset.f) { im.dataset.f = 1; im.src = M.alt(id, w); } };
    im.src = M.thumb(id, w);
  };

  M.imageFrom = function (src) {
    return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = src; });
  };

  var photoCache = {};
  /** Foto resolusi penuh (base64 dari Apps Script), aman digambar ke canvas. */
  M.loadPhoto = function (slug, id) {
    if (photoCache[id]) return photoCache[id];
    var p = M.get({ action: 'image', slug: slug, id: id }).then(function (r) {
      if (!r.ok) throw new Error(r.error || 'Gagal memuat foto');
      return M.imageFrom(r.data);
    });
    p.catch(function () { delete photoCache[id]; });
    var keys = Object.keys(photoCache);
    if (keys.length > 12) delete photoCache[keys[0]];
    photoCache[id] = p;
    return p;
  };

  var frameCache = {};
  /** Frame project: { L, P } berisi Image penuh, plus versi kecil untuk grid. */
  M.loadFrames = function (slug, ver) {
    var key = slug + '|' + ver;
    if (frameCache[key]) return frameCache[key];
    frameCache[key] = M.get({ action: 'frames', slug: slug }).then(function (r) {
      var out = { L: null, P: null, kecil: { L: null, P: null } };
      if (!r.ok) return out;
      var jobs = ['L', 'P'].map(function (k) {
        if (!r[k]) return null;
        return M.imageFrom(r[k]).then(function (im) {
          out[k] = im;
          out.kecil[k] = M.scaled(im, 500);
        });
      });
      return Promise.all(jobs).then(function () { return out; });
    });
    return frameCache[key];
  };

  M.scaled = function (im, w) {
    var c = document.createElement('canvas');
    c.width = w; c.height = Math.round(w * im.naturalHeight / im.naturalWidth);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  };

  M.isLandscape = function (im) { return im.naturalWidth >= im.naturalHeight; };
  M.frameFor = function (frames, im) { if (!frames) return null; return M.isLandscape(im) ? frames.L : frames.P; };

  function cover(ctx, im, x, y, w, h) {
    var s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
    var sw = w / s, sh = h / s;
    ctx.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  }

  /** Foto + frame pada ukuran asli foto (untuk download). */
  M.composeFramed = function (im, frame) {
    var scale = Math.min(1, 3000 / Math.max(im.naturalWidth, im.naturalHeight));
    var c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * scale); c.height = Math.round(im.naturalHeight * scale);
    var x = c.getContext('2d');
    x.drawImage(im, 0, 0, c.width, c.height);
    if (frame) x.drawImage(frame, 0, 0, c.width, c.height);
    return c;
  };

  /** Lembar 4R 300 dpi: 1800x1200 (landscape) atau 1200x1800 (portrait). */
  M.compose4R = function (im, frame) {
    var land = M.isLandscape(im);
    var c = document.createElement('canvas');
    c.width = land ? 1800 : 1200; c.height = land ? 1200 : 1800;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    cover(x, im, 0, 0, c.width, c.height);
    if (frame) x.drawImage(frame, 0, 0, c.width, c.height);
    return { canvas: c, landscape: land };
  };

  /** Lembar 4R portrait berisi 2 strip 2x6 inci identik (dipotong printer DNP). */
  M.composeStrip = function (imgs, proj) {
    var c = document.createElement('canvas'); c.width = 1200; c.height = 1800;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 1800);
    var pad = 34, foot = 230, gap = 18, w = 600 - pad * 2;
    var h = (1800 - pad - foot - gap * 2) / 3;
    for (var s = 0; s < 2; s++) {
      var x0 = s * 600;
      for (var i = 0; i < 3; i++) cover(x, imgs[i % imgs.length], x0 + pad, pad + i * (h + gap), w, h);
      var cx = x0 + 300, top = pad + 3 * h + gap * 2;
      x.fillStyle = '#1C1A17'; x.textAlign = 'center'; x.textBaseline = 'middle';
      var size = 54;
      do { x.font = '600 ' + size + 'px Georgia, serif'; size -= 2; } while (x.measureText(proj.nama || '').width > w && size > 24);
      x.fillText(proj.nama || '', cx, top + 70);
      x.fillStyle = '#6B6259'; x.font = '400 24px Inter, Arial, sans-serif';
      x.fillText(proj.tanggal || '', cx, top + 125);
      x.fillStyle = '#1C1A17'; x.font = '700 22px Inter, Arial, sans-serif';
      x.fillText('M O N F R É', cx, top + 175);
    }
    return { canvas: c, landscape: false };
  };

  M.downloadCanvas = function (canvas, filename) {
    return new Promise(function (res) {
      canvas.toBlob(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a'); a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
        res();
      }, 'image/jpeg', 0.95);
    });
  };

  /** Cetak satu lembar 4R lewat dialog print browser (atau senyap bila Chrome --kiosk-printing). */
  M.printSheet = function (sheet) {
    return new Promise(function (res) {
      var land = sheet.landscape;
      var data = sheet.canvas.toDataURL('image/jpeg', 0.95);
      var f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(f);
      var d = f.contentDocument;
      d.open();
      d.write('<!doctype html><html><head><style>@page{size:' + (land ? '6in 4in' : '4in 6in') + ';margin:0}' +
        'html,body{margin:0;padding:0}img{display:block;width:' + (land ? '6in' : '4in') + ';height:' + (land ? '4in' : '6in') + '}</style></head>' +
        '<body><img id="i" src="' + data + '"></body></html>');
      d.close();
      var im = d.getElementById('i');
      var go = function () {
        setTimeout(function () {
          f.contentWindow.focus();
          f.contentWindow.print();
          setTimeout(function () { f.remove(); res(); }, 800);
        }, 100);
      };
      if (im.complete) go(); else im.onload = go;
    });
  };

  /** Siapkan lembar cetak dari data permintaan. */
  M.buildSheet = function (slug, req, proj, frames) {
    var ids = req.fileIds.length ? req.fileIds : [];
    return Promise.all(ids.map(function (id) { return M.loadPhoto(slug, id); })).then(function (imgs) {
      if (req.ukuran === 'strip') return M.composeStrip(imgs, proj);
      var fr = req.pakaiFrame ? M.frameFor(frames, imgs[0]) : null;
      return M.compose4R(imgs[0], fr);
    });
  };

  window.Monfre = M;
})();
