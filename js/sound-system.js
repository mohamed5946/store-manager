// ════════════════════════════════════════
// SOUND SYSTEM — Web Audio API
// ════════════════════════════════════════
const SFX = (function(){
  let ctx = null;
  function getCtx(){ if(!ctx) ctx = new (window.AudioContext||window.webkitAudioContext)(); return ctx; }

  function beep(freq, dur, vol, type, fadeOut){
    try {
      const c=getCtx(), o=c.createOscillator(), g=c.createGain();
      o.connect(g); g.connect(c.destination);
      o.type=type||'sine'; o.frequency.value=freq;
      g.gain.setValueAtTime(vol||0.15, c.currentTime);
      if(fadeOut) g.gain.exponentialRampToValueAtTime(0.001, c.currentTime+dur);
      o.start(c.currentTime); o.stop(c.currentTime+dur);
    } catch(e){}
  }

  function chord(notes, dur, vol){
    notes.forEach(function(f){ beep(f, dur, (vol||0.1)/notes.length, 'sine', true); });
  }

  return {
    //  حفظ / نجاح
    success: function(){
      beep(523, 0.08, 0.12, 'sine', true);
      setTimeout(function(){ beep(659, 0.08, 0.12, 'sine', true); }, 80);
      setTimeout(function(){ beep(784, 0.15, 0.14, 'sine', true); }, 160);
    },
    //  حذف
    del: function(){
      beep(300, 0.06, 0.12, 'sawtooth', true);
      setTimeout(function(){ beep(220, 0.12, 0.10, 'sawtooth', true); }, 60);
    },
    //  خطأ / تحذير
    error: function(){
      beep(200, 0.15, 0.15, 'square', true);
      setTimeout(function(){ beep(180, 0.20, 0.12, 'square', true); }, 130);
    },
    //  فاتورة بيع
    sale: function(){
      beep(440, 0.07, 0.10, 'sine', true);
      setTimeout(function(){ beep(554, 0.07, 0.10, 'sine', true); }, 70);
      setTimeout(function(){ beep(659, 0.07, 0.10, 'sine', true); }, 140);
      setTimeout(function(){ beep(880, 0.18, 0.13, 'sine', true); }, 210);
    },
    //  شراء
    purchase: function(){
      beep(330, 0.10, 0.10, 'triangle', true);
      setTimeout(function(){ beep(415, 0.15, 0.11, 'triangle', true); }, 100);
    },
    //  تنبيه عام
    notify: function(){
      beep(622, 0.08, 0.10, 'sine', true);
      setTimeout(function(){ beep(622, 0.12, 0.08, 'sine', true); }, 160);
    },
    //  تسجيل دخول
    login: function(){
      chord([523,659,784], 0.25, 0.15);
    },
    //  طباعة
    print: function(){
      beep(800, 0.04, 0.08, 'square', true);
      setTimeout(function(){ beep(600, 0.04, 0.06, 'square', true); }, 50);
      setTimeout(function(){ beep(800, 0.04, 0.06, 'square', true); }, 100);
    },
    //  مخزون منخفض
    lowStock: function(){
      beep(350, 0.12, 0.12, 'triangle', true);
      setTimeout(function(){ beep(280, 0.18, 0.10, 'triangle', true); }, 140);
    }
  };
})();
