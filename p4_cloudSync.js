// Assets/scripts/p4_cloudSync.js
// Pasang skrip ini pada Entity "VirtualCube" di Hierarchy.

var P4CloudSync = pc.createScript('p4CloudSync');

P4CloudSync.attributes.add('cloudEndpointUrl', {
    type: 'string',
    default: 'https://raw.githubusercontent.com/pujaadelias/AR_Lanjut_P4_42240211/main/cloud_status.json',
    title: 'Cloud JSON Endpoint',
    description: 'URL GitHub Raw / GitHub Pages cloud_status.json atau Firebase RTDB (.json)'
});

P4CloudSync.attributes.add('pollInterval', {
    type: 'number',
    default: 3.0,
    title: 'Interval Sync (detik)'
});

P4CloudSync.prototype.initialize = function () {
    this._timer = 0;
    this._syncCount = 0;
    this._simulateOffline = false;
    this._lastPayload = null;

    // Siapkan material unik pada VirtualCube agar warna mudah diubah via Cloud
    var comp = this.entity.render || this.entity.model;
    if (comp && comp.meshInstances && comp.meshInstances.length > 0) {
        this._cubeMat = comp.meshInstances[0].material.clone();
        comp.meshInstances[0].material = this._cubeMat;
    }

    this._createCloudHud();
    this.syncNow();
};

P4CloudSync.prototype._createCloudHud = function () {
    var box = document.createElement('div');
    box.id = 'p4-cloud-hud';
    box.style.cssText =
        'position:fixed; bottom:62px; left:10px; z-index:9998; max-width:340px;' +
        'background:rgba(15,23,42,0.88); color:#f8fafc; padding:10px 12px; border-radius:10px;' +
        'border:1px solid rgba(34,197,94,0.45); font-family:system-ui, sans-serif; font-size:12px; line-height:1.45;';

    box.innerHTML =
        '<strong style="color:#4ade80">CLOUD-AR SYNC (P4 PlayCanvas)</strong><br>' +
        'Jaringan: <span id="p4-net">CONNECTING...</span> | Latensi: <b id="p4-ms">- ms</b><br>' +
        'Alarm: <b id="p4-alarm">-</b> | Sync: <span id="p4-cnt">0</span><br>' +
        'Pesan: <span id="p4-msg">Memuat payload cloud...</span><br>' +
        '<div style="margin-top:6px; display:flex; gap:6px;">' +
        '<button id="p4-btn-sync" style="padding:5px 9px; border:0; border-radius:6px; background:#0284c7; color:#fff; font-size:11px; cursor:pointer;">Sync</button>' +
        '<button id="p4-btn-off" style="padding:5px 9px; border:0; border-radius:6px; background:#475569; color:#fff; font-size:11px; cursor:pointer;">Simulasi Offline: OFF</button>' +
        '</div>';
    document.body.appendChild(box);

    var self = this;
    document.getElementById('p4-btn-sync').addEventListener('click', function () {
        self.syncNow();
    });
    document.getElementById('p4-btn-off').addEventListener('click', function () {
        self._simulateOffline = !self._simulateOffline;
        this.textContent = 'Simulasi Offline: ' + (self._simulateOffline ? 'ON' : 'OFF');
        self.syncNow();
    });
};

P4CloudSync.prototype.update = function (dt) {
    this._timer += dt;
    if (this._timer >= this.pollInterval) {
        this._timer = 0;
        this.syncNow();
    }
};

P4CloudSync.prototype.syncNow = function () {
    var self = this;
    var start = performance.now();

    if (this._simulateOffline) {
        this._applyFallback('Simulasi jaringan terputus', 0);
        return;
    }

    var sep = this.cloudEndpointUrl.indexOf('?') !== -1 ? '&' : '?';
    fetch(this.cloudEndpointUrl + sep + 't=' + Date.now(), { cache: 'no-store' })
        .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        })
        .then(function (data) {
            var ms = Math.round(performance.now() - start);
            self._lastPayload = data;
            localStorage.setItem('pc_p4_cloud_cache', JSON.stringify(data));
            self._syncCount++;

            document.getElementById('p4-net').textContent = 'ONLINE';
            document.getElementById('p4-net').style.color = '#4ade80';
            document.getElementById('p4-ms').textContent = ms + ' ms';
            document.getElementById('p4-cnt').textContent = String(self._syncCount);
            self._applyVisual(data, false);
        })
        .catch(function (err) {
            var ms = Math.round(performance.now() - start);
            self._applyFallback(err.message, ms);
        });
};

P4CloudSync.prototype._applyFallback = function (errMsg, ms) {
    document.getElementById('p4-net').textContent = 'OFFLINE FALLBACK';
    document.getElementById('p4-net').style.color = '#fbbf24';
    document.getElementById('p4-ms').textContent = ms + ' ms';

    var cached = this._lastPayload || JSON.parse(localStorage.getItem('pc_p4_cloud_cache') || 'null');
    if (cached) {
        this._applyVisual(cached, true);
    } else {
        document.getElementById('p4-msg').textContent = 'Offline & cache kosong (' + errMsg + ')';
    }
};

P4CloudSync.prototype._applyVisual = function (data, isCached) {
    var status = (data.status_alarm || 'AMAN').toUpperCase();
    var color = new pc.Color(0.09, 0.64, 0.29); // AMAN: Hijau
    var badgeHex = '#4ade80';

    if (status === 'DARURAT') {
        color = new pc.Color(0.86, 0.15, 0.15); // DARURAT: Merah
        badgeHex = '#f87171';
    } else if (status === 'SIAGA') {
        color = new pc.Color(0.92, 0.70, 0.03); // SIAGA: Kuning
        badgeHex = '#facc15';
    }

    if (this._cubeMat) {
        this._cubeMat.diffuse = color;
        this._cubeMat.update();
    }

    var scaleVal = Number(data.model_scale) || 0.2;
    this.entity.setLocalScale(scaleVal, scaleVal, scaleVal);

    var alarmEl = document.getElementById('p4-alarm');
    alarmEl.textContent = status + (isCached ? ' (CACHE)' : '');
    alarmEl.style.color = badgeHex;
    document.getElementById('p4-msg').textContent = (data.pesan || '-') + ' | ' + (data.mahasiswa_nim || '');
};
