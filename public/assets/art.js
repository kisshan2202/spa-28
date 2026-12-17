// Illustrated spa scenes in the theme's colours. Shown wherever there's no photo yet
// (slideshow, treatment cards); his own photos and videos replace them.
window.ART = (function () {
  var uid = 0;
  function svg(inner, defs) {
    return '<svg class="art" viewBox="0 0 400 560" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' + (defs || "") + "</defs>" + inner + "</svg>";
  }
  function lg(id, a, b, x2, y2) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (x2 || 0) + '" y2="' + (y2 == null ? 1 : y2) + '">' +
      '<stop offset="0" style="stop-color:' + a + '"/><stop offset="1" style="stop-color:' + b + '"/></linearGradient>';
  }
  function rg(id, a, b) {
    return '<radialGradient id="' + id + '" cx=".35" cy=".3" r=".8"><stop offset="0" style="stop-color:' + a + '"/><stop offset="1" style="stop-color:' + b + '"/></radialGradient>';
  }
  function flower(x, y, s, rot) {
    var p = "";
    for (var i = 0; i < 5; i++) {
      p += '<ellipse cx="0" cy="-20" rx="11" ry="22" fill="#FFF8EE" stroke="#EAD9BE" stroke-width="1" transform="rotate(' + (i * 72) + ')"/>';
    }
    return '<g transform="translate(' + x + " " + y + ") scale(" + s + ") rotate(" + (rot || 0) + ')">' + p +
      '<circle r="9" fill="#F4C55B"/><circle r="4" fill="#E9A23B"/></g>';
  }

  var scenes = {
    stones: function () {
      var k = ++uid;
      return svg(
        '<rect width="400" height="560" fill="url(#bg' + k + ')"/>' +
        '<circle cx="300" cy="150" r="90" style="fill:var(--i2)" opacity=".28"/>' +
        '<rect y="400" width="400" height="160" style="fill:var(--i1)" opacity=".18"/>' +
        '<path d="M0 420 Q100 405 200 420 T400 420" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>' +
        '<path d="M30 460 Q130 448 230 460 T430 460" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>' +
        '<ellipse cx="200" cy="405" rx="130" ry="44" fill="url(#s1' + k + ')"/>' +
        '<ellipse cx="195" cy="340" rx="100" ry="36" fill="url(#s2' + k + ')"/>' +
        '<ellipse cx="205" cy="285" rx="74" ry="28" fill="url(#s1' + k + ')"/>' +
        '<ellipse cx="200" cy="240" rx="50" ry="20" fill="url(#s2' + k + ')"/>' +
        '<path d="M250 235 C300 150 360 150 380 120 C370 190 320 230 250 235Z" style="fill:var(--i1)"/>' +
        '<path d="M252 233 C300 190 340 165 378 124" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>' +
        flower(120, 225, .9, 15),
        lg("bg" + k, "var(--i3)", "var(--i5)") +
        rg("s1" + k, "#8a8f8c", "#2f3432") + rg("s2" + k, "#6f7471", "#1f2321")
      );
    },
    cupping: function () {
      var k = ++uid;
      var cups = [[150, 250], [250, 250], [140, 360], [260, 360], [200, 300]].map(function (c) {
        return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="34" fill="#C2513F" opacity=".25"/>' +
          '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="30" fill="url(#g' + k + ')" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>' +
          '<ellipse cx="' + (c[0] - 10) + '" cy="' + (c[1] - 12) + '" rx="9" ry="5" fill="#fff" opacity=".75"/>' +
          '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="12" fill="#fff" opacity=".12"/>';
      }).join("");
      return svg(
        '<rect width="400" height="560" style="fill:var(--i4)"/>' +
        '<rect width="400" height="560" fill="url(#v' + k + ')"/>' +
        '<path d="M40 560 C40 420 60 250 110 170 C140 130 170 120 200 120 C230 120 260 130 290 170 C340 250 360 420 360 560Z" fill="url(#skin' + k + ')"/>' +
        '<path d="M200 140 C196 250 196 400 200 560" fill="none" stroke="#9a5f44" stroke-opacity=".35" stroke-width="3"/>' +
        '<path d="M0 500 L400 470 L400 560 L0 560Z" fill="#FFFFFF" opacity=".92"/>' +
        '<path d="M0 500 L400 470" stroke="#e8e2d8" stroke-width="6"/>' + cups,
        lg("skin" + k, "#E2AE88", "#B77A57", 1, 1) +
        '<radialGradient id="g' + k + '" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset="1" stop-color="#ffffff" stop-opacity=".08"/></radialGradient>' +
        '<radialGradient id="v' + k + '" cx=".5" cy=".2" r=".9"><stop offset="0" style="stop-color:var(--i1)" stop-opacity=".9"/><stop offset="1" style="stop-color:var(--i4)"/></radialGradient>'
      );
    },
    oil: function () {
      var k = ++uid;
      function towel(x, y, w) {
        return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="64" rx="32" fill="#FBF7F1"/>' +
          '<ellipse cx="' + (x + w - 30) + '" cy="' + (y + 32) + '" rx="28" ry="30" fill="#EFE7DB"/>' +
          '<path d="M' + (x + w - 30) + " " + (y + 32) + ' m-14 0 a14 14 0 1 0 28 0 a10 10 0 1 0 -20 0" fill="none" stroke="#D9CDBB" stroke-width="3"/>' +
          '<rect x="' + (x + 30) + '" y="' + y + '" width="12" height="64" style="fill:var(--i2)" opacity=".7"/>';
      }
      return svg(
        '<rect width="400" height="560" fill="url(#bg' + k + ')"/>' +
        '<rect y="430" width="400" height="130" style="fill:var(--i1)" opacity=".35"/>' +
        towel(30, 362, 230) + towel(60, 298, 200) +
        '<path d="M300 210 h44 v24 h10 c14 0 20 12 20 26 v150 c0 14 -10 24 -24 24 h-56 c-14 0 -24 -10 -24 -24 v-150 c0 -14 6 -26 20 -26 h10z" fill="url(#oil' + k + ')" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>' +
        '<rect x="306" y="186" width="32" height="28" rx="4" style="fill:var(--i4)"/>' +
        '<rect x="294" y="300" width="60" height="60" rx="6" fill="#fff" opacity=".85"/>' +
        '<path d="M312 335 c10 -18 22 -18 26 -4 c-12 -2 -18 2 -26 4z" style="fill:var(--i1)"/>' +
        '<rect x="286" y="250" width="10" height="120" rx="5" fill="#fff" opacity=".35"/>' +
        flower(120, 250, 1.05, 10) + flower(200, 230, .7, 40) +
        '<path d="M330 430 C360 380 400 380 410 350" fill="none" style="stroke:var(--i1)" stroke-width="6" stroke-linecap="round"/>',
        lg("bg" + k, "var(--i5)", "var(--i3)") + lg("oil" + k, "#F2C46B", "#C98A2E", 1, 1)
      );
    },
    candles: function () {
      var k = ++uid;
      function candle(x, h, w) {
        var y = 470 - h;
        return '<ellipse cx="' + x + '" cy="' + (y - 34) + '" rx="40" ry="52" fill="url(#glow' + k + ')"/>' +
          '<rect x="' + (x - w / 2) + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="url(#wax' + k + ')"/>' +
          '<ellipse cx="' + x + '" cy="' + y + '" rx="' + w / 2 + '" ry="6" fill="#FFF6E8"/>' +
          '<path d="M' + x + " " + (y - 36) + " c-9 14 -9 24 0 30 c9 -6 9 -16 0 -30z" + '" fill="#FFC861"/>' +
          '<path d="M' + x + " " + (y - 24) + " c-4 7 -4 12 0 16 c4 -4 4 -9 0 -16z" + '" fill="#FFF3C9"/>' +
          '<rect x="' + (x - 1) + '" y="' + (y - 8) + '" width="2" height="9" fill="#3a2b22"/>';
      }
      var petals = [[70, 500, 20], [140, 520, -30], [300, 505, 60], [350, 530, 10], [220, 535, -60]].map(function (p) {
        return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="14" ry="8" style="fill:var(--i2)" opacity=".9" transform="rotate(' + p[2] + " " + p[0] + " " + p[1] + ')"/>';
      }).join("");
      return svg(
        '<rect width="400" height="560" fill="url(#bg' + k + ')"/>' +
        '<rect y="470" width="400" height="90" style="fill:var(--i1)"/>' +
        '<rect y="470" width="400" height="3" fill="#fff" opacity=".15"/>' +
        candle(110, 170, 58) + candle(205, 240, 66) + candle(300, 130, 54) + petals,
        lg("bg" + k, "var(--i4)", "var(--i1)") + lg("wax" + k, "#FFF7EA", "#E9D8BF", 1, 0) +
        '<radialGradient id="glow' + k + '"><stop offset="0" stop-color="#FFD98A" stop-opacity=".55"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient>'
      );
    },
    leaves: function () {
      var k = ++uid;
      function leaf(x, y, r, s, c) {
        return '<g transform="translate(' + x + " " + y + ") rotate(" + r + ") scale(" + s + ')">' +
          '<path d="M0 0 C40 -60 40 -160 0 -220 C-40 -160 -40 -60 0 0Z" style="fill:' + c + '"/>' +
          '<path d="M0 -10 L0 -210" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>' +
          [40, 80, 120, 160].map(function (t) {
            return '<path d="M0 -' + t + " l-22 -22 M0 -" + t + ' l22 -22" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>';
          }).join("") + "</g>";
      }
      return svg(
        '<rect width="400" height="560" fill="url(#bg' + k + ')"/>' +
        leaf(60, 560, -30, 1.4, "var(--i1)") + leaf(330, 580, 25, 1.6, "var(--i4)") + leaf(200, 600, 0, 1.2, "var(--i1)") +
        leaf(400, 260, -70, 1, "var(--i2)") +
        '<circle cx="140" cy="170" r="70" fill="#fff" opacity=".35"/>' +
        '<ellipse cx="200" cy="330" rx="110" ry="40" fill="#fff" opacity=".9"/>' +
        '<ellipse cx="200" cy="322" rx="92" ry="26" fill="url(#bowl' + k + ')"/>' +
        flower(175, 318, .55, 5) + flower(228, 324, .45, 40),
        lg("bg" + k, "var(--i3)", "var(--i5)") + lg("bowl" + k, "var(--i2)", "var(--i1)")
      );
    },
    hands: function () {
      var k = ++uid;
      return svg(
        '<rect width="400" height="560" fill="url(#bg' + k + ')"/>' +
        '<path d="M-20 400 C80 360 160 380 420 330 L420 560 L-20 560Z" fill="url(#skin' + k + ')"/>' +
        '<path d="M-20 520 C120 500 260 500 420 470 L420 560 L-20 560Z" fill="#FFFFFF" opacity=".95"/>' +
        '<g transform="translate(130 250) rotate(-12)">' +
          '<path d="M0 60 C0 20 20 0 60 0 L150 0 C170 0 175 14 165 22 L110 30 L170 36 C190 38 190 56 170 58 L110 60 L165 70 C185 74 182 90 162 90 L100 88 L150 104 C166 110 160 126 142 122 L60 112 C20 108 0 90 0 60Z" fill="url(#hand' + k + ')" stroke="#9b6448" stroke-opacity=".35" stroke-width="2"/>' +
        "</g>" +
        '<g transform="translate(250 230) rotate(8) scale(-1 1)">' +
          '<path d="M0 60 C0 20 20 0 60 0 L150 0 C170 0 175 14 165 22 L110 30 L170 36 C190 38 190 56 170 58 L110 60 L165 70 C185 74 182 90 162 90 L100 88 L150 104 C166 110 160 126 142 122 L60 112 C20 108 0 90 0 60Z" fill="url(#hand' + k + ')" stroke="#9b6448" stroke-opacity=".35" stroke-width="2"/>' +
        "</g>" +
        '<circle cx="320" cy="110" r="60" style="fill:var(--i2)" opacity=".3"/>',
        lg("bg" + k, "var(--i1)", "var(--i4)") + lg("skin" + k, "#E5B591", "#BF835F", 1, 0) + lg("hand" + k, "#D79C76", "#B9785A", 1, 1)
      );
    }
  };
  var PLAY = '<span class="play"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>';
  return { scenes: scenes, PLAY: PLAY, get: function (n) { return scenes[n](); } };
})();
