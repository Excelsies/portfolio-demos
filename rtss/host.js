(function () {
  var canvas = document.getElementById("canvas");
  var loading = document.getElementById("loading");
  var bar = document.getElementById("bar-full");
  var label = document.getElementById("loading-text");
  var message = document.getElementById("message");
  var full = document.getElementById("fullscreen");
  var picture = document.getElementById("picture");
  var view = document.getElementById("view");
  var strip = document.getElementById("strip");
  // Size. The game draws at its design size (the canvas keeps that many pixels) and is shown scaled to the stage the site gives it. The scale cannot be put on
  // anything inside this page: the game reads a click as if one CSS pixel were one canvas pixel, so a scaled canvas or ancestor sends clicks to the wrong place.
  // It is put on the frame this page is in, from here (same origin, so the parent can be reached): the frame is made the design size, plus a strip that is
  // 1/scale tall and a button scaled by 1/scale, and scaled down to the stage by a transform, which the browser undoes for the pointer. Where the parent
  // cannot be reached, or in fullscreen, nothing is scaled: the picture is the window (less the strip) at its own pixels, redone whenever the window changes size.
  var DESIGN_W = 800, DESIGN_H = 500, STRIP = 32;
  // Fullscreen is offered only where it can show the game at its design size or larger: the whole screen (screen.width by screen.height: fullscreen covers the screen,
  // taskbars included, in the same CSS pixels the canvas is sized in), less the strip, is at least the design size. On a smaller screen the page's own scaled picture
  // is better than a fullscreen canvas the game's interface does not fit. Judged when the game is ready, whenever the window is resized (a rotation does) and when fullscreen is entered or left.
  var ready = false;
  function offerFullscreen() {
    if (ready) full.hidden = !document.fullscreenElement && !(screen.width >= DESIGN_W && screen.height - STRIP >= DESIGN_H);
  }
  // While in fullscreen the button stays whatever the screen has become (it is the way out); the rule is judged again when fullscreen is left.
  document.addEventListener("fullscreenchange", offerFullscreen);
  // The frame this page is in, or null (not framed, or the parent's side refuses even to say).
  function frameOf() {
    try { return window.frameElement; } catch (_) { return null; }
  }
  function stageWidth() {
    try { return tracking && frameOf() && !document.fullscreenElement ? frameOf().parentElement.clientWidth : 0; } catch (_) { return 0; }
  }
  function fit() {
    var width = stageWidth(), s = width > 0 ? width / DESIGN_W : 0, w, h, stripHeight = STRIP;
    if (s > 0) {
      stripHeight = STRIP / s; w = DESIGN_W; h = DESIGN_H;
      var f = frameOf().style;
      f.position = "absolute"; f.left = "0"; f.top = "0"; f.right = "auto"; f.bottom = "auto";
      f.width = DESIGN_W + "px"; f.height = (DESIGN_H + stripHeight) + "px";
      f.transformOrigin = "0 0"; f.transform = "scale(" + s + ")";
      full.style.transformOrigin = "right center"; full.style.transform = "scale(" + (1 / s) + ")";
    } else {
      w = window.innerWidth; h = Math.max(1, window.innerHeight - STRIP);
      full.style.transform = "";
    }
    picture.style.width = w + "px"; picture.style.height = h + "px";
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    view.style.bottom = stripHeight + "px"; strip.style.height = stripHeight + "px";
    window.demoScale = s > 0 ? s : 1;
    offerFullscreen();
  }
  // The parent's resize is listened to only while this page is alive: the listener comes off on pagehide (Stop and leaving the project page remove the frame, and
  // Firefox fires pagehide then), so nothing of a stopped game stays registered on the parent (a leftover keeps the removed frame's window, and the game in it, reachable).
  var parentWindow = null, tracking = false;
  function unlisten() {
    try { if (parentWindow) parentWindow.removeEventListener("resize", fit); } catch (_) {}
    parentWindow = null;
    tracking = false;
  }
  try {
    if (window.parent !== window) {
      window.parent.addEventListener("resize", fit);
      parentWindow = window.parent;
      tracking = true;
      window.addEventListener("pagehide", unlisten);
    }
  } catch (_) { unlisten(); }  // (not tracked: the page is then left unscaled, as when the parent cannot be reached)
  fit();
  window.addEventListener("resize", fit);
  function fail(text) {
    loading.hidden = true;
    full.hidden = true;
    message.textContent = text;
    message.hidden = false;
    window.demoFailed = text;
  }
  // The keyboard way out. The game takes every key, so a key that none of the three games uses is the way out: Tab, as in any page that
  // holds the keyboard. It releases the mouse and hands focus to the Stop button of the page this frame is in. Only where that page can be
  // reached (a frame of the same origin, with such a button) does it act; anywhere else Tab is left alone and nothing here can throw.
  window.addEventListener("keydown", function (e) {
    if (e.key !== "Tab") return;
    var stop = null;
    try { stop = window.parent.document.getElementById("demo-stop"); } catch (_) { stop = null; }
    if (!stop) return;
    e.preventDefault();
    e.stopPropagation();
    if (document.pointerLockElement) document.exitPointerLock();
    stop.focus();
  }, true);
  // Run puts this page in a frame and the keyboard belongs in the game from then on, so that Space or Enter pressed after Run plays rather
  // than stops it. Only if the page that framed it is still where the keyboard was left (nothing, or the box it put the frame in): a
  // visitor who has already moved to Stop keeps it. The frame is focused without scrolling the page. Anywhere this cannot be done (not
  // framed, another origin) nothing happens.
  try {
    var parentPage = window.parent.document, held = parentPage.activeElement;
    if (window.frameElement && (held === parentPage.body || (held && held.id === "demo-stage"))) {
      window.frameElement.focus({ preventScroll: true });
      window.focus();
    }
  } catch (_) {}
  var probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) {
    fail("WebGL is not available in this browser, so this demo cannot start.");
    return;
  }
  var config = {
    dataUrl: "Build/ProjectRTSS.data.unityweb",
    frameworkUrl: "Build/ProjectRTSS.framework.js.unityweb",
    codeUrl: "Build/ProjectRTSS.wasm.unityweb",
    streamingAssetsUrl: "StreamingAssets",
    companyName: "GTI Games",
    productName: "Project RTSS",
    productVersion: "1.0",
    matchWebGLToCanvasSize: false, devicePixelRatio: 1,
    showBanner: function (text, type) { if (type === "error") fail(text); }
  };
  var script = document.createElement("script");
  script.src = "Build/ProjectRTSS.loader.js";
  script.onerror = function () { fail("The demo files could not be loaded."); };
  script.onload = function () {
    createUnityInstance(canvas, config, function (progress) {
      bar.style.width = (100 * progress) + "%";
      label.textContent = "Loading " + Math.round(100 * progress) + "%";
      window.demoProgress = progress;
    }).then(function (instance) {
      loading.hidden = true;
      ready = true;
      offerFullscreen();
      // The page itself goes fullscreen (not the canvas), so the rule above scales the picture to the screen and the strip stays there to leave by.
      full.onclick = function () {
        if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen();
      };
      window.demoReady = true;
      if (document.hasFocus()) canvas.focus({ preventScroll: true });
    }).catch(function (reason) {
      fail("The demo could not be loaded: " + reason);
    });
  };
  document.body.appendChild(script);
})();
