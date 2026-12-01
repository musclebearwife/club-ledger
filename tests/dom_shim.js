/* ClubLedger — minimal DOM harness for headless testing (QuickJS).
   Not a browser: just enough of the DOM for app.js's UI to initialise,
   handle events and render, so the real UI code can be exercised without
   Node or Chromium. Used by tests/dom.test.js. */
(function (global) {
  'use strict';

  function stripTags(html) {
    return String(html || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function ClassList(el) {
    this.el = el;
    this.map = {};
  }
  ClassList.prototype.add = function () {
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) this.map[arguments[i]] = true;
  };
  ClassList.prototype.remove = function () {
    for (var i = 0; i < arguments.length; i++) delete this.map[arguments[i]];
  };
  ClassList.prototype.contains = function (c) { return !!this.map[c]; };
  ClassList.prototype.toggle = function (c, force) {
    var on = force === undefined ? !this.map[c] : !!force;
    if (on) this.map[c] = true; else delete this.map[c];
    return on;
  };
  ClassList.prototype.toString = function () { return Object.keys(this.map).join(' '); };

  function El(tag, id) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.id = id || '';
    this.children = [];
    this.parentNode = null;
    this._html = '';
    this._text = null;
    this.style = {};
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.classList = new ClassList(this);
    this.value = '';
    this.files = null;
    this.disabled = false;
    this.open = false;
    this.hidden = false;
    this.type = '';
  }
  Object.defineProperty(El.prototype, 'innerHTML', {
    get: function () { return this._html; },
    set: function (v) { this._html = String(v); this.children = []; }
  });
  Object.defineProperty(El.prototype, 'textContent', {
    get: function () { return this._text !== null ? this._text : stripTags(this._html); },
    set: function (v) { this._text = String(v); this.children = []; }
  });
  Object.defineProperty(El.prototype, 'className', {
    get: function () { return this.classList.toString(); },
    set: function (v) { this.classList = new ClassList(this); if (v) this.classList.add.apply(this.classList, String(v).split(/\s+/)); }
  });
  El.prototype.appendChild = function (child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  };
  El.prototype.removeChild = function (child) {
    for (var i = 0; i < this.children.length; i++) {
      if (this.children[i] === child) { this.children.splice(i, 1); child.parentNode = null; return child; }
    }
    return null;
  };
  El.prototype.remove = function () { if (this.parentNode) this.parentNode.removeChild(this); };
  El.prototype.addEventListener = function (type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  };
  El.prototype.removeEventListener = function (type, fn) {
    var l = this.listeners[type] || [];
    var i = l.indexOf(fn);
    if (i !== -1) l.splice(i, 1);
  };
  El.prototype.dispatch = function (type, ev) {
    var event = ev || {};
    event.type = type;
    if (!event.target) event.target = this;
    if (!event.currentTarget) event.currentTarget = this;
    if (!event.preventDefault) event.preventDefault = function () {};
    var list = (this.listeners[type] || []).slice();
    for (var i = 0; i < list.length; i++) list[i].call(this, event);
    return event;
  };
  El.prototype.click = function () { this.dispatch('click'); };
  El.prototype.focus = function () {};
  El.prototype.blur = function () {};
  El.prototype.scrollIntoView = function () {};
  El.prototype.setAttribute = function (k, v) { this.attributes[k] = String(v); };
  El.prototype.getAttribute = function (k) { return this.attributes[k] === undefined ? null : this.attributes[k]; };
  El.prototype.removeAttribute = function (k) { delete this.attributes[k]; };
  El.prototype.hasAttribute = function (k) { return this.attributes[k] !== undefined; };
  El.prototype.querySelectorAll = function () { return []; };
  El.prototype.querySelector = function () { return null; };
  El.prototype.closest = function () { return null; };
  El.prototype.matches = function () { return false; };

  var doc = {
    readyState: 'complete',
    body: new El('body'),
    documentElement: new El('html'),
    activeElement: null,
    listeners: {},
    _byId: {}
  };
  doc.getElementById = function (id) {
    if (!this._byId[id]) {
      var el = new El('div', id);
      this._byId[id] = el;
      this.body.appendChild(el);
    }
    return this._byId[id];
  };
  doc.createElement = function (tag) { return new El(tag); };
  doc.createTextNode = function (t) { var e = new El('#text'); e.textContent = t; return e; };
  doc.querySelectorAll = function (sel) {
    if (sel === '.cur-btn') return doc._curButtons || [];
    return [];
  };
  doc.querySelector = function (sel) {
    var all = this.querySelectorAll(sel);
    return all.length ? all[0] : null;
  };
  doc.addEventListener = function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); };
  doc.removeEventListener = function () {};
  doc.dispatch = function (type, ev) {
    var event = ev || {};
    event.type = type;
    if (!event.preventDefault) event.preventDefault = function () {};
    (this.listeners[type] || []).forEach(function (fn) { fn(event); });
  };

  var localStorageMap = {};
  var localStorage = {
    getItem: function (k) { return localStorageMap[k] === undefined ? null : localStorageMap[k]; },
    setItem: function (k, v) { localStorageMap[k] = String(v); },
    removeItem: function (k) { delete localStorageMap[k]; },
    clear: function () { localStorageMap = {}; }
  };

  function Blob(parts, opts) {
    this.parts = parts || [];
    this.type = (opts && opts.type) || '';
  }

  var NumberFormat = function (locale, opts) {
    var o = opts || {};
    var min = o.minimumFractionDigits === undefined ? 0 : o.minimumFractionDigits;
    var max = o.maximumFractionDigits === undefined ? Math.max(min, 3) : o.maximumFractionDigits;
    this.format = function (n) {
      var v = Number(n);
      if (!isFinite(v)) return '0';
      var fixed = v.toFixed(max);
      if (fixed.indexOf('.') !== -1) {
        while (fixed.split('.')[1].length > min && fixed.charAt(fixed.length - 1) === '0') fixed = fixed.slice(0, -1);
        if (fixed.charAt(fixed.length - 1) === '.') fixed = fixed.slice(0, -1);
      }
      var parts = fixed.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return parts.join('.');
    };
  };

  global.document = doc;
  global.window = global;
  global.localStorage = localStorage;
  global.Intl = { NumberFormat: NumberFormat };
  global.Blob = Blob;
  global.URL = {
    createObjectURL: function (blob) { global.__lastBlob = blob; return 'blob:test'; },
    revokeObjectURL: function () {}
  };
  global.HTMLAnchorElement = function () {};

  // timers: collected so tests can flush them deliberately
  var timers = [];
  var timerId = 1;
  global.setTimeout = function (fn, ms) {
    var id = timerId++;
    timers.push({ id: id, fn: fn, delay: ms || 0 });
    return id;
  };
  global.clearTimeout = function (id) {
    timers = timers.filter(function (t) { return t.id !== id; });
  };
  global.setInterval = function () { return 0; };
  global.clearInterval = function () {};
  global.addEventListener = function () {};
  global.removeEventListener = function () {};
  global.scrollTo = function () {};
  global.print = function () { global.__printCount = (global.__printCount || 0) + 1; };
  global.alert = function () {};
  global.confirm = function () { return true; };

  // helpers for tests
  global.__dom = {
    el: function (id) { return doc.getElementById(id); },
    text: function (id) { return doc.getElementById(id).textContent; },
    fire: function (el, type, ev) { return el.dispatch(type, ev); },
    setCurButtons: function (codes) {
      doc._curButtons = codes.map(function (c) {
        var b = new El('button');
        b.dataset.cur = c;
        b.classList.add('cur-btn');
        return b;
      });
      return doc._curButtons;
    },
    makeTarget: function (matches) {
      // event target stub whose closest() answers for the given selectors
      return {
        closest: function (sel) {
          for (var k in matches) if (matches[k] !== null && matches[k] !== undefined) {
            if (sel.indexOf(k) !== -1 || k.indexOf(sel) !== -1) return matches[k];
          }
          return null;
        }
      };
    },
    flush: function (maxDelay) {
      var limit = maxDelay === undefined ? 0 : maxDelay;
      var run = timers.filter(function (t) { return t.delay <= limit; });
      timers = timers.filter(function (t) { return t.delay > limit; });
      run.forEach(function (t) { try { t.fn(); } catch (e) { throw e; } });
      return run.length;
    },
    pendingTimers: function () { return timers.length; },
    hex: function (arrayBuffer) {
      var u8 = new Uint8Array(arrayBuffer);
      var out = '';
      for (var i = 0; i < u8.length; i++) {
        var h = u8[i].toString(16);
        out += h.length === 1 ? '0' + h : h;
      }
      return out;
    }
  };
})(this);
