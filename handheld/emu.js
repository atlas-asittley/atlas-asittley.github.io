/*
 * Emulator glue for the Handheld page.
 *
 * Adapted from binjgb's docs/simple.js, Copyright (C) 2020 Ben Smith, MIT
 * licence (licenses/binjgb-LICENSE.txt), which itself contains code from
 * GB Studio, Copyright (c) 2019 Chris Maltby, MIT (licenses/gbstudio-LICENSE.txt).
 * Rewind, palettes and the original on-screen pad were removed; input comes
 * from controls.js through window.Emu.setButton().
 */
"use strict";

(function () {
  const AUDIO_FRAMES = 4096;
  const AUDIO_LATENCY_SEC = 0.1;
  const MAX_UPDATE_SEC = 5 / 60;
  const CGB_COLOR_CURVE = 2;
  const SCREEN_WIDTH = 160, SCREEN_HEIGHT = 144;
  const CPU_TICKS_PER_SECOND = 4194304;
  const EVENT_NEW_FRAME = 1, EVENT_AUDIO_BUFFER_FULL = 2, EVENT_UNTIL_TICKS = 4;

  const audioCtx = new AudioContext();
  let emu = null;

  function wasmBuf(m, ptr, size) { return new Uint8Array(m.HEAP8.buffer, ptr, size); }

  class Emulator {
    constructor(m, rom, saveKey, canvas) {
      this.m = m;
      this.saveKey = saveKey;
      const size = (rom.byteLength + 0x7fff) & ~0x7fff;
      this.romPtr = m._malloc(size);
      wasmBuf(m, this.romPtr, size).fill(0).set(new Uint8Array(rom));
      this.e = m._emulator_new_simple(this.romPtr, size, audioCtx.sampleRate,
                                      AUDIO_FRAMES, CGB_COLOR_CURVE);
      if (this.e == 0) throw new Error('Invalid ROM');
      this.joyp = m._joypad_new();
      m._emulator_set_default_joypad_callback(this.e, this.joyp);
      this.audioBuf = wasmBuf(m, m._get_audio_buffer_ptr(this.e),
                              m._get_audio_buffer_capacity(this.e));
      this.frameBuf = wasmBuf(m, m._get_frame_buffer_ptr(this.e),
                              m._get_frame_buffer_size(this.e));
      this.ctx = canvas.getContext('2d');
      this.img = this.ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
      this.audioStart = 0;
      this.lastSec = 0;
      this.leftover = 0;
      this.raf = null;
      this.ramDirty = false;
      this.loadSave();
      setInterval(() => this.flushSave(), 2000);
    }

    withFile(ptr, cb) {
      const buf = wasmBuf(this.m, this.m._get_file_data_ptr(ptr), this.m._get_file_data_size(ptr));
      const r = cb(ptr, buf);
      this.m._file_data_delete(ptr);
      this.m._free(ptr);
      return r;
    }

    loadSave() {
      const s = localStorage.getItem(this.saveKey);
      if (!s) return;
      const data = new Uint8Array(JSON.parse(s));
      this.withFile(this.m._ext_ram_file_data_new(this.e), (ptr, buf) => {
        if (buf.byteLength === data.byteLength) {
          buf.set(data);
          this.m._emulator_read_ext_ram(this.e, ptr);
        }
      });
    }

    flushSave() {
      if (!this.ramDirty) return;
      this.ramDirty = false;
      const data = this.withFile(this.m._ext_ram_file_data_new(this.e), (ptr, buf) => {
        this.m._emulator_write_ext_ram(this.e, ptr);
        return Array.from(buf);
      });
      localStorage.setItem(this.saveKey, JSON.stringify(data));
    }

    get ticks() { return this.m._emulator_get_ticks_f64(this.e); }

    runUntil(t) {
      for (;;) {
        const ev = this.m._emulator_run_until_f64(this.e, t);
        if (ev & EVENT_NEW_FRAME) this.img.data.set(this.frameBuf);
        if (ev & EVENT_AUDIO_BUFFER_FULL) this.pushAudio();
        if (ev & EVENT_UNTIL_TICKS) break;
      }
      if (this.m._emulator_was_ext_ram_updated(this.e)) this.ramDirty = true;
    }

    pushAudio() {
      if (audioCtx.state !== 'running') return;
      const now = audioCtx.currentTime;
      this.audioStart = this.audioStart || now + AUDIO_LATENCY_SEC;
      if (this.audioStart < now) { this.audioStart = now + AUDIO_LATENCY_SEC; return; }
      const b = audioCtx.createBuffer(2, AUDIO_FRAMES, audioCtx.sampleRate);
      const c0 = b.getChannelData(0), c1 = b.getChannelData(1);
      const vol = 0.5 / 255;
      for (let i = 0; i < AUDIO_FRAMES; i++) {
        c0[i] = this.audioBuf[2 * i] * vol;
        c1[i] = this.audioBuf[2 * i + 1] * vol;
      }
      const src = audioCtx.createBufferSource();
      src.buffer = b;
      src.connect(audioCtx.destination);
      src.start(this.audioStart);
      this.audioStart += AUDIO_FRAMES / audioCtx.sampleRate;
    }

    frame(ms) {
      this.raf = requestAnimationFrame(this.frame.bind(this));
      const sec = ms / 1000;
      const d = Math.max(sec - (this.lastSec || sec), 0);
      const target = this.ticks + Math.min(d, MAX_UPDATE_SEC) * CPU_TICKS_PER_SECOND - this.leftover;
      this.runUntil(target);
      this.leftover = (this.ticks - target) | 0;
      this.lastSec = sec;
      this.ctx.putImageData(this.img, 0, 0);
    }

    start() { if (this.raf === null) { this.lastSec = 0; this.leftover = 0; this.raf = requestAnimationFrame(this.frame.bind(this)); } }
    stop() { if (this.raf !== null) { cancelAnimationFrame(this.raf); this.raf = null; } this.flushSave(); }
  }

  const SETTERS = {
    up: '_set_joyp_up', down: '_set_joyp_down', left: '_set_joyp_left', right: '_set_joyp_right',
    a: '_set_joyp_A', b: '_set_joyp_B', start: '_set_joyp_start', select: '_set_joyp_select',
  };

  window.Emu = {
    // src: a URL string, or { name, data: ArrayBuffer } for a file from the phone
    async boot(src, canvas) {
      const isUrl = typeof src === 'string';
      const [m, rom] = await Promise.all([
        Binjgb(),
        isUrl ? fetch(src).then(r => { if (!r.ok) throw new Error('ROM ' + r.status); return r.arrayBuffer(); })
              : Promise.resolve(src.data),
      ]);
      emu = new Emulator(m, rom, 'handheld-save:' + (isUrl ? src : 'mine:' + src.name), canvas);
      emu.start();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { emu.stop(); audioCtx.suspend(); }
        else { emu.start(); audioCtx.resume(); }
      });
      window.addEventListener('pagehide', () => emu.flushSave());
    },
    setButton(name, down) {
      if (emu) emu.m[SETTERS[name]](emu.e, down ? 1 : 0);
    },
    unlockAudio() { if (audioCtx.state !== 'running') audioCtx.resume(); },
  };
})();
