// Assets/scripts/ar_tugas2_playcanvas.js
// GABUNGAN LENGKAP TUGAS 2 (P4 - P7) — IDENTIK DENGAN VIDEO REFERENSI
// Pasang HANYA skrip ini pada Entity "Camera" di Hierarchy.

var ArTugas2Playcanvas = pc.createScript('arTugas2Playcanvas');

ArTugas2Playcanvas.attributes.add('namaMahasiswa', {
    type: 'string',
    default: 'PUJA ADELIA SURYADI'
});
ArTugas2Playcanvas.attributes.add('nimMahasiswa', {
    type: 'string',
    default: '42240211'
});
ArTugas2Playcanvas.attributes.add('cloudEndpointUrl', {
    type: 'string',
    default: 'https://raw.githubusercontent.com/pujaadelias/AR_Lanjut_P4_42240211/main/cloud_status.json'
});

ArTugas2Playcanvas.prototype.initialize = function () {
    this._cube = this.app.root.findByName('VirtualCube') || this.app.root.findByName('Box');
    this._plane = this.app.root.findByName('Plane');
    this._light = this.app.root.findByName('Light');

    // State default
    this._iotIndex = 0; // 0: AMAN, 1: SIAGA, 2: DARURAT
    this._iotStates = [
        { label: 'AMAN', suhu: 26.5, hum: 58, color: new pc.Color(0.09, 0.64, 0.29), msg: 'Simulator IoT: Kondisi normal (AMAN)' },
        { label: 'SIAGA', suhu: 33.8, hum: 67, color: new pc.Color(0.92, 0.55, 0.05), msg: 'Simulator IoT: Ambang tengah (SIAGA)' },
        { label: 'DARURAT', suhu: 41.2, hum: 74, color: new pc.Color(0.86, 0.15, 0.15), msg: 'Simulator IoT: Overheat aktif (DARURAT)' }
    ];

    this._syncSource = 'OFFLINE CACHE';
    this._lastInfo = 'Menunggu sinkronisasi...';
    this._isDim = false;
    this._scaleLocked = true;
    this._curScale = 0.25;
    this._isOrbitMode = false;

    this._deltaAvg = 0.016;
    this._fpsMin = 999;
    this._ray = new pc.Ray();
    this._floorPlane = new pc.Plane(new pc.Vec3(0, 1, 0), 0);
    this._hitPoint = new pc.Vec3();

    // Siapkan material kubus unik agar warna mudah diubah
    if (this._cube) {
        var comp = this._cube.render || this._cube.model;
        if (comp && comp.meshInstances && comp.meshInstances.length > 0) {
            this._cubeMat = comp.meshInstances[0].material.clone();
            comp.meshInstances[0].material = this._cubeMat;
        }
        this._cube.setLocalScale(this._curScale, this._curScale, this._curScale);
    }

    this._buildUi();
    this._bindTap();
    this.syncCloud();
};

ArTugas2Playcanvas.prototype._buildUi = function () {
    // Hapus UI lama jika reload
    var oldRoot = document.getElementById('ar-t2-ui-root');
    if (oldRoot) oldRoot.remove();

    var root = document.createElement('div');
    root.id = 'ar-t2-ui-root';
    document.body.appendChild(root);

    // 1. HUD Pojok Kiri Atas (Format 4 Baris Identik Video)
    var hud = document.createElement('div');
    hud.id = 'ar-t2-hud';
    hud.style.cssText =
        'position:fixed; top:10px; left:10px; z-index:9999; max-width:440px;' +
        'background:rgba(15,23,42,0.88); color:#f8fafc; padding:10px 12px; border-radius:8px;' +
        'font-family:system-ui, -apple-system, sans-serif; font-size:11.5px; line-height:1.45; pointer-events:none;';
    root.appendChild(hud);
    this._hudEl = hud;

    // 2. Bar Tombol Bawah (2 Baris Rapi Seperti Video)
    var dock = document.createElement('div');
    dock.style.cssText =
        'position:fixed; bottom:12px; left:50%; transform:translateX(-50%); z-index:9999;' +
        'display:flex; flex-direction:column; gap:6px; align-items:center; width:96%; max-width:680px;';
    root.appendChild(dock);

    var row1 = document.createElement('div');
    row1.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; justify-content:center;';
    var row2 = document.createElement('div');
    row2.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; justify-content:center;';
    dock.appendChild(row1);
    dock.appendChild(row2);

    var self = this;
    var mkBtn = function (txt, bg, fn) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.style.cssText =
            'padding:7px 12px; border:0; border-radius:999px; color:#fff; font-weight:700;' +
            'font-size:11.5px; cursor:pointer; background:' + bg + '; box-shadow:0 2px 6px rgba(0,0,0,0.3);';
        b.addEventListener('click', function (e) {
            e.stopPropagation();
            fn();
        });
        return b;
    };

    // Baris 1 (5 Tombol)
    row1.appendChild(mkBtn('Sync Cloud', '#0284c7', function () { self.syncCloud(); }));
    row1.appendChild(mkBtn('Reset Posisi Kubus', '#475569', function () { self.resetCube(); }));
    row1.appendChild(mkBtn('Ganti Status IoT', '#d97706', function () { self.cycleIoT(); }));
    this._btnLight = mkBtn('Uji Cahaya Redup', '#7c3aed', function () { self.toggleLight(); });
    row1.appendChild(this._btnLight);
    this._btnLock = mkBtn('P7: Skala TERKUNCI', '#4f46e5', function () { self.toggleLock(); });
    row1.appendChild(this._btnLock);

    // Baris 2 (2 Tombol)
    row2.appendChild(mkBtn('P7: Uji +Skala', '#0284c7', function () { self.testScale(); }));
    this._btnOrbit = mkBtn('P7: Mode 3D Orbit', '#0d9488', function () { self.toggleOrbit(); });
    row2.appendChild(this._btnOrbit);
};

ArTugas2Playcanvas.prototype._bindTap = function () {
    var self = this;
    window.addEventListener('pointerdown', function (e) {
        if (e.target && e.target.tagName === 'BUTTON') return;
        if (!self.entity.camera || !self._cube) return;

        self.entity.camera.screenToWorld(e.clientX, e.clientY, self.entity.camera.nearClip, self._ray.origin);
        self.entity.camera.screenToWorld(e.clientX, e.clientY, self.entity.camera.farClip, self._hitPoint);
        self._ray.direction.sub2(self._hitPoint, self._ray.origin).normalize();

        if (self._floorPlane.intersectsRay(self._ray, self._hitPoint)) {
            var halfH = self._cube.getLocalScale().y * 0.5;
            self._cube.setPosition(self._hitPoint.x, halfH, self._hitPoint.z);
        }
    });
};

ArTugas2Playcanvas.prototype.syncCloud = function () {
    var self = this;
    var start = performance.now();
    var sep = this.cloudEndpointUrl.indexOf('?') !== -1 ? '&' : '?';

    fetch(this.cloudEndpointUrl + sep + 't=' + Date.now(), { cache: 'no-store' })
        .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        })
        .then(function (data) {
            var ms = Math.round(performance.now() - start);
            self._syncSource = 'SYNC ONLINE (' + ms + ' ms)';
            self._lastInfo = data.pesan || 'Data tersinkron dari GitHub Cloud JSON';
            if (self._cubeMat && data.status_alarm) {
                var st = data.status_alarm.toUpperCase();
                self._iotIndex = st === 'DARURAT' ? 2 : (st === 'SIAGA' ? 1 : 0);
                self._applyColor();
            }
        })
        .catch(function (err) {
            self._syncSource = 'OFFLINE CACHE';
            self._lastInfo = 'Offline & cache kosong (' + err.message + ')';
        });
};

ArTugas2Playcanvas.prototype.resetCube = function () {
    if (this._cube) {
        var halfH = this._cube.getLocalScale().y * 0.5;
        this._cube.setPosition(0, halfH, -1.2);
    }
    this._lastInfo = 'Reset posisi tepat 1.2 m di depan kamera';
};

ArTugas2Playcanvas.prototype.cycleIoT = function () {
    this._iotIndex = (this._iotIndex + 1) % this._iotStates.length;
    var st = this._iotStates[this._iotIndex];
    this._syncSource = 'SIMULATOR IOT';
    this._lastInfo = st.msg;
    this._applyColor();
};

ArTugas2Playcanvas.prototype._applyColor = function () {
    if (this._cubeMat) {
        this._cubeMat.diffuse = this._iotStates[this._iotIndex].color;
        this._cubeMat.update();
    }
};

ArTugas2Playcanvas.prototype.toggleLight = function () {
    this._isDim = !this._isDim;
    this._fpsMin = 999; // Reset FPS Min otomatis seperti video
    if (this._light && this._light.light) {
        this._light.light.intensity = this._isDim ? 0.35 : 1.30;
    }
    if (this._btnLight) {
        this._btnLight.textContent = this._isDim ? 'Kembali Cahaya Terang' : 'Uji Cahaya Redup';
        this._btnLight.style.background = this._isDim ? '#475569' : '#7c3aed';
    }
    this._lastInfo = this._isDim
        ? 'Mode Cahaya REDUP (Intensity 0.35) - FPS Min direset'
        : 'Mode Cahaya TERANG (Intensity 1.30) - FPS Min direset';
};

ArTugas2Playcanvas.prototype.toggleLock = function () {
    this._scaleLocked = !this._scaleLocked;
    if (this._scaleLocked) {
        this._curScale = 0.25;
        if (this._cube) this._cube.setLocalScale(0.25, 0.25, 0.25);
        this._lastInfo = 'P7: UX Kunci aktif (0.25 m)';
    } else {
        this._curScale = 0.36;
        if (this._cube) this._cube.setLocalScale(0.36, 0.36, 0.36);
        this._lastInfo = 'P7: UX Kunci dilepas (Skala BEBAS 0.36 m)';
    }
    if (this._btnLock) {
        this._btnLock.textContent = this._scaleLocked ? 'P7: Skala TERKUNCI' : 'P7: Skala BEBAS';
    }
};

ArTugas2Playcanvas.prototype.testScale = function () {
    if (this._scaleLocked) {
        this._lastInfo = 'P7: Uji DITOLAK (Skala 1:1 Terkunci)';
        return;
    }
    this._curScale = Math.abs(this._curScale - 0.36) < 0.02 ? 0.25 : 0.36;
    if (this._cube) this._cube.setLocalScale(this._curScale, this._curScale, this._curScale);
    this._lastInfo = 'P7: Skala diubah ke ' + this._curScale.toFixed(2) + ' m';
};

ArTugas2Playcanvas.prototype.toggleOrbit = function () {
    this._isOrbitMode = !this._isOrbitMode;
    if (this.entity && this.entity.camera) {
        this.entity.camera.clearColor = this._isOrbitMode
            ? new pc.Color(0.94, 0.97, 1.0, 1.0) // Latar putih kebiruan terang
            : new pc.Color(0, 0, 0, 0);          // Transparan AR
    }
    if (this._btnOrbit) {
        this._btnOrbit.textContent = this._isOrbitMode ? 'P7: Mode 3D AKTIF' : 'P7: Mode 3D Orbit';
        this._btnOrbit.style.background = this._isOrbitMode ? '#16a34a' : '#0d9488';
    }
    this._lastInfo = this._isOrbitMode
        ? 'P7: UX Mode 3D Orbit Aktif (Kamera Mati)'
        : 'P7: Siap Mode Kamera AR';
};

ArTugas2Playcanvas.prototype.update = function (dt) {
    this._deltaAvg += (dt - this._deltaAvg) * 0.1;
    var fps = this._deltaAvg > 0 ? Math.round(1.0 / this._deltaAvg) : 0;
    if (fps > 0 && fps < this._fpsMin) this._fpsMin = fps;

    var st = this._iotStates[this._iotIndex];
    var p = this._cube ? this._cube.getPosition() : { x: 0, y: 0, z: 0 };
    var lightTxt = this._isDim ? 'REDUP (0.35)' : 'TERANG (1.30)';
    var lockTxt = this._scaleLocked ? 'TERKUNCI 1:1' : 'BEBAS (' + this._curScale.toFixed(2) + 'm)';

    this._hudEl.innerHTML =
        '<strong>TUGAS 2 AR (P4-P7) | ' + this.namaMahasiswa + ' (' + this.nimMahasiswa + ')</strong><br>' +
        'FPS: ' + fps + ' (Min ' + (this._fpsMin === 999 ? fps : this._fpsMin) + ') | Cahaya: ' + lightTxt +
        ' | Pos: (' + p.x.toFixed(2) + ', ' + p.y.toFixed(2) + ', ' + p.z.toFixed(2) + ')m<br>' +
        'IoT: ' + st.label + ' (' + st.suhu.toFixed(1) + 'C, ' + st.hum + '%) | ' + this._syncSource + ' | Skala: ' + lockTxt + '<br>' +
        'Info: ' + this._lastInfo;
};
