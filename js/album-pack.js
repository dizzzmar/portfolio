// SOBRE «2026» · Favorite albums of 2026 (/archive/favorite-albums-of-2026/).
// Cuando la cuenta atrás (js/countdown.js) llega a cero aparece un sobre de cartas coleccionables. Se rasga por arriba arrastrando (o con un clic, Intro o espacio),
// sale el taco y las cartas se ven de una en una, del último puesto al número 1: clic, arrastrar a la izquierda o flecha derecha para la siguiente;
// arrastrar a la derecha o flecha izquierda para la anterior. El número 1 llega boca abajo, gira y se descubre con un estallido de luz.
// Cada carta lleva la portada y, debajo, el título y el artista. Los álbumes salen de items.json, en el orden en que se ven; con "src": null se dibuja una portada provisional.
// Orden: arranque · luz y material · sobre · cartas · final · gestos · bucle.
const main = document.querySelector('.album-pack');
const clock = main?.querySelector('[data-countdown]');
const stage = main?.querySelector('.pack-stage');
const caption = main?.querySelector('.pack-caption');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const loadParts = () => Promise.all([
  import('three'),
  import('three/addons/postprocessing/EffectComposer.js'),
  import('three/addons/postprocessing/RenderPass.js'),
  import('three/addons/postprocessing/UnrealBloomPass.js'),
  import('three/addons/postprocessing/OutputPass.js'),
  fetch(main.dataset.items).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  document.fonts.load('600 100px "Funnel Display"', '2026'), document.fonts.load('400 60px "Funnel Sans"', 'A'),
]);

if (clock) {
  const left = Date.parse(clock.dateTime) - Date.now();
  let parts = null;
  const get = () => (parts ??= loadParts());
  const begin = () => get().then(open).catch(() => plainList());
  if (left <= 0) begin();
  else {
    setTimeout(() => get().catch(() => { parts = null; }), Math.max(0, left - 30000));   // medio minuto antes ya se va descargando
    clock.addEventListener('countdown:end', begin, { once: true });
  }
}

// Sin WebGL (o si algo no se descarga): los álbumes en una lista de texto
async function plainList() {
  stage.hidden = true; caption.hidden = true;
  const items = await fetch(main.dataset.items).then((r) => r.json()).catch(() => null);
  if (!items) return;
  const ol = document.createElement('ol');
  ol.className = 'pack-list';
  for (const a of items) {
    const li = document.createElement('li');
    li.textContent = `${a.rank}. ${a.title}, ${a.artist}`;
    ol.append(li);
  }
  main.append(ol);
  main.classList.add('is-open');
}

function open([THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, items]) {
  const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });   // si no hay WebGL lanza un error y sale la lista
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 1);
  stage.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const float = new THREE.Group();      // lo que flota: el sobre y el taco giran juntos
  scene.add(float);

  const CARD = { w: 1.5, h: 2.095, r: .07, thick: .014, text: .33 };   // proporción de una carta coleccionable (63 × 88); text: altura a la que acaba la portada

  /* ---------- Luz y material ---------- */
  // Los reflejos: paneles de neón alrededor de un vacío negro (blanco arriba a la izquierda, rosa a la derecha, violeta y azul abajo)
  const studio = new THREE.Scene();
  const panel = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
  };
  panel('#ffffff', 4.5, 1.6, 6, -5, 4, 5);
  panel('#ff4fa8', 5, 1.6, 8, 6, 1, 4);
  panel('#7a2bff', 6, 9, 2, 0, -6, 3);
  panel('#3a4bff', 6, 2, 6, -7, -2, 1);
  panel('#ffd0ec', 4, 7, 1, 1, 7, 2);
  panel('#6a4a86', .55, 16, 12, 0, 0, 11);            // relleno tenue de frente: el metal nunca se queda negro del todo
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.03).texture;
  pmrem.dispose();

  const shared = { uTime: { value: 0 }, uFlash: { value: 0 } };
  // Añade a un material el brillo holográfico: bandas rosas, violetas y azules que se mueven con el ángulo y con el tiempo
  const holo = (material, strength, rim = 0) => {   // rim: filo de neón en el borde, del que sale el resplandor (las carátulas)
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { uHolo: { value: strength }, uRim: { value: rim } });
      const n = (v) => v.toFixed(4);
      s.defines = { ...s.defines, CARD_W: n(CARD.w), CARD_H: n(CARD.h), CARD_R: n(CARD.r), TEXT_TOP: n(CARD.text) };
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime, uFlash, uHolo, uRim;
          vec3 orbs(vec2 p, float ph) {                                             // lunares de papel holográfico que se encienden y se apagan según el ángulo
            vec2 c = floor(p), r = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453);
            float R = .05 + .3 * r.x * r.x, d = length(fract(p) - .5 - (r - .5) * .4);
            float on = pow(.5 + .5 * cos(6.2832 * (r.y * 3. + ph * 1.5)), 5.);
            return mix(vec3(.45, .4, 1.), vec3(1., .5, .85), fract(r.x * 7.)) * smoothstep(R, R - .035, d) * (.45 + .55 * smoothstep(R * .4, R, d)) * on;
          }`)
        .replace('#include <opaque_fragment>', `
          vec3 hv = normalize(vViewPosition);
          float zone = 1.;                                                          // en las cartas, el brillo baja a la mitad fuera de la portada
          bool art = vMapUv.y > TEXT_TOP && vMapUv.y < .95 && abs(vMapUv.x - .5) < .43;
          if (uRim > 0. && !art) zone = .5;
          float ph = vMapUv.x * .9 + vMapUv.y * .55 + normal.x * 1.3 + normal.y * .8 - hv.x * 1.2 + uTime * .05;
          float band = pow(.5 + .5 * cos(6.2832 * ph), 5.) + .5 * pow(.5 + .5 * cos(6.2832 * (ph * 2.3 + .3)), 9.);
          float hue = .5 + .5 * cos(6.2832 * ph * .8);
          vec3 tint = mix(vec3(.3, .28, 1.), vec3(1., .3, .72), hue);
          tint = mix(tint, vec3(1., .86, .95), pow(.5 + .5 * cos(6.2832 * (ph * 1.7 + .2)), 6.) * .7);
          float inked = smoothstep(.0, .25, dot(diffuseColor.rgb, vec3(.33)));      // la tinta negra no brilla
          outgoingLight += tint * band * uHolo * mix(.12, 1., inked) * zone * (1. + uFlash * .7);
          if (uRim > 0.) {
            vec2 op = vMapUv * vec2(CARD_W, CARD_H);
            outgoingLight += (orbs(op * 7., ph) + orbs(op * 13. + 4., ph + .3) * .8) * (1. + uFlash)
              * (art ? .1 : .6 * (1. - .85 * smoothstep(.03, .07, vMapUv.y) * smoothstep(.36, .32, vMapUv.y) * smoothstep(.98, .9, vMapUv.x)));   // casi nada detrás del texto
            vec2 q = abs(vMapUv - .5) * vec2(CARD_W, CARD_H) - vec2(CARD_W, CARD_H) * .5 + CARD_R;
            float inside = -(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - CARD_R);
            float line = 1. - smoothstep(.0, .016, inside);
            vec3 neon = mix(vec3(.45, .2, 1.), vec3(1., .3, .7), smoothstep(.1, .7, vMapUv.y));
            neon = mix(neon, vec3(1., .93, 1.), smoothstep(.9, 1.7, vMapUv.y + 1. - vMapUv.x));
            float sweep = .55 + .45 * cos(6.2832 * (vMapUv.x * .6 - vMapUv.y * .5 + hv.x * 1.5 + uTime * .12));
            outgoingLight += neon * line * sweep * uRim * (1. + uFlash);
          }
          #include <opaque_fragment>`);
    };
    return material;
  };

  // Un lienzo 2D como textura
  const paint = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.redraw = () => { draw(g, w, h); t.needsUpdate = true; };
    return t;
  };

  /* ---------- El sobre ---------- */
  const W = 1.72, H = 2.95, HALF = W / 2, TALL = H / 2, CRIMP = .15, TEAR = TALL - .27, BULGE = .085;   // vertical, como un sobre de cromos; TEAR: altura por donde se rasga
  const jag = (x) => 0.012 * Math.sin(x * 31) + 0.009 * Math.sin(x * 73 + 1.3) + 0.006 * Math.sin(x * 157 + 0.4);   // el borde roto, igual en las dos mitades

  // La ilustración: papeles de color recortados a mano, manchas de aerógrafo, brillos blancos y grano. La usan el sobre, las cartas y su reverso
  const INK = { blue: '#2b5fe8', olive: '#a3b52f', brown: '#7a4513', red: '#ea3323', blush: '#fbe3e6', pink: '#ee5f9f' };
  const spray = (g, x, y, rx, ry, color, soft = 0) => {   // mancha de aerógrafo; soft: parte del radio que va a color pleno
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const { r, g: gr, b } = new THREE.Color(color).convertLinearToSRGB(), rgb = [r, gr, b].map((v) => Math.round(v * 255)), k = g.createRadialGradient(0, 0, soft, 0, 0, 1);
    [1, .85, .5, .15, 0].forEach((a, n) => k.addColorStop(n / 4, `rgba(${rgb},${a})`));
    g.fillStyle = k; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
  };
  const gloss = (g, size, ...points) => {                 // pincelada blanca gruesa: [x, y, x, y, curva x, curva y]; con dos números, un punto
    g.save(); g.strokeStyle = g.fillStyle = '#ffffff'; g.lineCap = 'round'; g.lineWidth = size;
    for (const [x0, y0, x1, y1, x, y] of points) { g.beginPath(); if (x1 === undefined) { g.arc(x0, y0, size * .55, 0, 7); g.fill(); } else { g.moveTo(x0, y0); g.quadraticCurveTo(x, y, x1, y1); g.stroke(); } }
    g.restore();
  };
  const grain = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), d = g.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 26; }
    g.putImageData(d, 0, 0);
    return (to, w, h) => { to.save(); to.fillStyle = to.createPattern(c, 'repeat'); to.globalCompositeOperation = 'overlay'; to.fillRect(0, 0, w, h); to.restore(); };
  })();
  // «Fave albums of 2026» en letras gordas recortadas, cada una con su inclinación: [texto, centro y altura del renglón (partes del ancho), tamaño, separación]
  const TITLE = [['Fave', .49, -.315, .35], ['albums', .5, -.035, .238], ['of', .15, .19, .135], ['2026', .595, .255, .285]];
  const lettering = (g, w, h, print) => {
    const layer = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = c.getContext('2d'); t.lineJoin = 'round'; t.textBaseline = 'alphabetic'; return t; };
    const each = (t, draw) => TITLE.forEach(([text, x, y, size], row) => {
      t.font = `600 ${size * w}px "Funnel Display"`;
      const gap = size * w * .045, wide = [...text].map((l) => t.measureText(l).width + gap);
      let at = x * w - wide.reduce((a, b) => a + b) / 2;
      [...text].forEach((letter, k) => {
        t.save(); t.translate(at + wide[k] / 2, h / 2 + (y + Math.sin(row * 3 + k * 2.4) * .012) * w); t.rotate(Math.sin(row * 5 + k * 1.9) * .055);
        draw(letter, -t.measureText(letter).width / 2, size * w * .35, size * w); t.restore();
        at += wide[k];
      });
    });
    const t = layer();
    each(t, (l, x, y, s) => { t.fillStyle = t.strokeStyle = print || INK.red; t.lineWidth = s * .055; t.strokeText(l, x, y); t.fillText(l, x, y); });
    if (!print) {
      t.globalCompositeOperation = 'source-atop';         // el aerógrafo: rosa arriba a la izquierda y granate abajo a la derecha de cada letra
      each(t, (l, x, y, s) => { spray(t, s * .16, s * .34, s * .34, s * .26, '#a80f26'); spray(t, -s * .14, -s * .22, s * .24, s * .2, '#ff7d9c'); });
      const shine = layer();                              // el brillo: la letra menos ella misma desplazada, solo en su esquina de arriba
      each(shine, (l, x, y, s) => { shine.fillStyle = '#ffffff'; shine.fillText(l, x, y); });
      shine.globalCompositeOperation = 'destination-out';
      each(shine, (l, x, y, s) => { shine.fillText(l, x + s * .04, y + s * .045); });
      const spot = layer();
      each(spot, (l, x, y, s) => { spot.fillStyle = '#ffffff'; spot.beginPath(); spot.arc(-s * .15, 'aevumso'.includes(l) ? -s * .1 : -s * .27, s * .17, 0, 7); spot.fill(); });
      shine.globalCompositeOperation = 'destination-in'; shine.drawImage(spot.canvas, 0, 0);
      g.save(); g.shadowColor = 'rgba(214,40,110,.75)'; g.shadowBlur = w * .035; g.shadowOffsetY = w * .014; g.drawImage(t.canvas, 0, 0); g.restore();
      g.drawImage(shine.canvas, 0, 0);
    } else g.drawImage(t.canvas, 0, 0);
  };
  const fringe = (g, w, y, long, tips, seed) => {         // recorte que cuelga desde arriba, con mechones desiguales y más largo a los lados
    const wild = (k) => { const v = Math.sin(k * 12.9898 + seed) * 43758.5453; return v - Math.floor(v); };
    const wide = Array.from({ length: tips }, (_, k) => .45 + wild(k) * 1.3), sum = wide.reduce((a, b) => a + b);
    const droop = (x) => Math.pow(Math.abs(x / w * 2 - 1), 3) * long;
    let x = -9;
    g.beginPath(); g.moveTo(-9, -9); g.lineTo(-9, y + long * 1.5);
    wide.forEach((v, k) => {                              // cada mechón: sube de golpe y baja en curva hasta una punta
      const to = k === tips - 1 ? w + 9 : x + v / sum * w, d = to - x, up = y - long * (.1 + .5 * wild(k + 20)) + droop(x + d / 2) * .5;
      g.quadraticCurveTo(x + d * .08, up + long * .3, x + d * (.2 + .25 * wild(k + 40)), up);
      g.quadraticCurveTo(x + d * .85, up + long * .1, to, y + long * (.15 + 1.0 * wild(k + 60)) + droop(to));
      x = to;
    });
    g.lineTo(w + 9, -9); g.closePath();
  };
  const blob = (g, w, h, print) => {                      // la mancha rosa pálido sobre la que va el título
    const x = w / 2, y = h / 2, R = w * .47, T = w * .565;
    g.beginPath(); g.moveTo(x - R, y - T * .1);
    g.bezierCurveTo(x - R * 1.02, y - T * .75, x - R * .6, y - T * .98, x + R * .05, y - T);
    g.bezierCurveTo(x + R * .7, y - T * 1.02, x + R * .96, y - T * .62, x + R * .98, y - T * .05);
    g.bezierCurveTo(x + R * 1.03, y + T * .62, x + R * .72, y + T * .97, x + R * .02, y + T * .96);
    g.bezierCurveTo(x - R * .68, y + T * .97, x - R * .98, y + T * .6, x - R, y - T * .1);
    if (print) { g.fillStyle = print; g.fill(); return; }
    g.save(); g.clip(); g.fillStyle = INK.pink; g.fillRect(0, 0, w, h);
    spray(g, x - w * .02, y - w * .03, R * 1.12, T * 1.1, INK.blush, .5);
    g.restore();
  };
  const vinyl = (g, x, y, r) => {                         // un disco que asoma por detrás de la mancha
    g.fillStyle = '#150a1c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = r * .012;
    for (let q = .5; q < .97; q += .09) { g.beginPath(); g.arc(x, y, r * q, 0, 7); g.stroke(); }
    spray(g, x, y, r * .42, r * .42, INK.red, .75);
    g.fillStyle = INK.blush; g.beginPath(); g.arc(x, y, r * .06, 0, 7); g.fill();
    const a = (q, t) => [x + Math.cos(t) * r * q, y + Math.sin(t) * r * q];
    gloss(g, r * .075, [...a(.82, .35), ...a(.82, 1.05), ...a(.89, .7)], a(.82, 1.27));
  };
  const scene2d = (g, w, h) => {
    const cy = h / 2;
    g.fillStyle = INK.blue; g.fillRect(0, 0, w, h);
    vinyl(g, w * .69, cy + w * .5, w * .27);
    g.save(); g.translate(w, h); g.rotate(Math.PI); g.fillStyle = INK.brown; fringe(g, w, h * .1, h * .07, 7, 4); g.fill(); g.restore();
    blob(g, w, h);
    g.fillStyle = INK.olive; fringe(g, w, cy - w * .6, h * .075, 8, 1.3); g.fill();
    gloss(g, w * .02, [w * .075, cy + w * .2, w * .22, cy + w * .475, w * .09, cy + w * .4], [w * .285, cy + w * .51]);
  };
  const art = paint(1024, 1756, (g, w, h) => { scene2d(g, w, h); lettering(g, w, h); grain(g, w, h); });
  // Qué es metal y qué es tinta impresa: verde = aspereza, azul = metal
  const print = paint(1024, 1756, (g, w, h) => { g.fillStyle = 'rgb(0,72,150)'; g.fillRect(0, 0, w, h); blob(g, w, h, 'rgb(0,120,60)'); lettering(g, w, h, 'rgb(0,90,20)'); });
  print.colorSpace = THREE.NoColorSpace;

  // Relieve: arrugas de papel metalizado y, en los dos cierres, las estrías verticales
  const relief = (() => {
    const N = 512, h = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
    const grid = Array.from({ length: 4 }, (_, o) => { const n = 4 << o; return { n, v: Float32Array.from({ length: (n + 1) ** 2 }, () => Math.random()) }; });
    const noise = ({ n, v }, x, y) => {
      const gx = x * n, gy = y * n, i = Math.floor(gx), j = Math.floor(gy), fx = smooth(gx - i, 0, 1), fy = smooth(gy - j, 0, 1);
      return lerp(lerp(v[j * (n + 1) + i], v[j * (n + 1) + i + 1], fx), lerp(v[(j + 1) * (n + 1) + i], v[(j + 1) * (n + 1) + i + 1], fx), fy);
    };
    const c = CRIMP / H;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, sealed = v < c || v > 1 - c;
      let e = 0;
      if (sealed) e = Math.sin(u * Math.PI * 2 * 64) * 0.9;
      else grid.forEach((g, o) => { e += Math.abs(noise(g, u, v) - .5) * 5 / (1 << o); });
      if (!sealed) {                                      // pliegues de tensión que nacen en los cierres y se pierden hacia el centro
        const near = Math.min(v - c, 1 - c - v), pull = Math.exp(-near * 13);
        e = e * (1 - pull * .5) + pull * 5 * Math.pow(Math.abs(noise(grid[3], u, .5 + near * .15 * Math.sign(v - .5)) - .5) * 2, .8);
      }
      h[y * N + x] = e;
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const at = (a, b) => h[clamp(b, 0, N - 1) * N + clamp(a, 0, N - 1)];
      const nx = (at(x - 1, y) - at(x + 1, y)) * 1.1, ny = (at(x, y - 1) - at(x, y + 1)) * 1.1, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
      data[i] = (nx / l * .5 + .5) * 255; data[i + 1] = (ny / l * .5 + .5) * 255; data[i + 2] = (1 / l * .5 + .5) * 255; data[i + 3] = 255;
    }
    const t = new THREE.DataTexture(data, N, N);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  })();

  const foil = holo(new THREE.MeshPhysicalMaterial({ map: art, normalMap: relief, normalScale: new THREE.Vector2(.5, .5), metalness: 1, metalnessMap: print, roughness: 1, roughnessMap: print, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: .55, iridescence: .6, iridescenceIOR: 1.5, side: THREE.DoubleSide }), .26);
  const lining = new THREE.MeshPhysicalMaterial({ color: '#d9c4e6', normalMap: relief, metalness: .9, roughness: .35, side: THREE.DoubleSide });

  // Cada mitad es una lámina: «grid» guarda la posición plana (x, y) y shape() la dobla según lo rasgado
  const sheet = (y0, y1, rows, face, material) => {
    const COLS = 80, geo = new THREE.PlaneGeometry(1, 1, COLS, rows), flat = [];
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const x = (uv.getX(i) - .5) * W;
      const top = y1 === TEAR ? TEAR + jag(x) : y1, bottom = y0 === TEAR ? TEAR + jag(x) : y0;
      // el borde de arriba y el de abajo, dentados como los de un sobre de cromos
      const tooth = (Math.abs(((x * 22) % 1 + 1) % 1 - .5) - .25) * .035;
      const y = lerp(y1 === TALL ? top + tooth : top, bottom, 1 - uv.getY(i) > 1 - 1e-6 ? 1 : 1 - uv.getY(i));
      flat.push(x, y);
      uv.setXY(i, x / W + .5, y / H + .5);
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false; mesh.userData = { flat, face };
    return mesh;
  };
  const puff = (x, y, mouth) => {        // cuánto se abomba el sobre en cada punto; mouth abre la boca al terminar de rasgar
    const side = 1 - Math.pow(Math.abs(x) / HALF, 10);
    const low = smooth(y, -TALL + CRIMP, -TALL + CRIMP + .2), high = 1 - smooth(y, TALL - CRIMP - .35, TALL - CRIMP);
    return BULGE * side * low * lerp(high, 1, mouth) + .004;
  };
  const pack = new THREE.Group(), strip = new THREE.Group();
  const body = [sheet(-TALL, TEAR, 48, 1, foil), sheet(-TALL, TEAR, 48, -1, lining)];
  const lid = [sheet(TEAR, TALL, 8, 1, foil), sheet(TEAR, TALL, 8, -1, lining)];
  pack.add(...body, strip); strip.add(...lid);
  float.add(pack);

  const shape = (torn, dir, mouth) => {
    const front = -HALF + torn * W, K = 1.9;              // front: hasta dónde llega el rasgón; K: lo cerrado que se enrosca la tira
    for (const m of [...body, ...lid]) {
      const { flat, face } = m.userData, p = m.geometry.attributes.position, isLid = lid.includes(m);
      for (let i = 0; i < p.count; i++) {
        const x = flat[i * 2], y = flat[i * 2 + 1];
        const d = Math.max(0, front - x * dir);           // distancia al punto de rotura, por la parte ya rota
        let px = x, py = y, pz = face * puff(x, y, isLid ? 0 : Math.max(mouth, smooth(d, 0, .8) * .7));
        if (isLid && d > 0) {
          const a = Math.min(d * K, 2.6), rest = d - a / K;
          px = dir * (front - Math.sin(a) / K - Math.cos(a) * rest);
          const lift = (1 - Math.cos(a)) / K + Math.sin(a) * rest;
          py += lift * .55; pz += lift * .85;
        }
        p.setXYZ(i, px, py, pz);
      }
      p.needsUpdate = true; m.geometry.computeVertexNormals();
    }
  };

  /* ---------- Las cartas ---------- */
  const HUES = [['#ff5fb0', '#2a0a3d'], ['#5b4bff', '#ffd3ea'], ['#16071f', '#ff5fb0'], ['#ffd3ea', '#7a35ff'], ['#a11cff', '#0b0410']];
  const placeholder = (g, i, x0, y0, s) => {              // dos tintas y una forma, distinta en cada puesto
    const [a, b] = HUES[i % HUES.length], q = s / 4;
    g.save(); g.translate(x0, y0); g.beginPath(); g.rect(0, 0, s, s); g.clip();
    g.fillStyle = a; g.fillRect(0, 0, s, s); g.fillStyle = b;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const t = (x * (i + 1) + y * (i + 2) + x * y) % 4;
      g.beginPath();
      if (t === 0) g.arc((x + .5) * q, (y + .5) * q, q / 2, 0, 7);
      else if (t === 1) { g.moveTo(x * q, y * q); g.arc(x * q, y * q, q, 0, Math.PI / 2); }
      else if (t === 2) g.rect(x * q, y * q, q, q / 2);
      g.fill();
    }
    g.restore();
  };
  const fitText = (g, text, font, size, min, width) => {  // encoge el texto hasta que cabe; si ni así, lo corta con puntos suspensivos
    do { g.font = `${font.replace('$', size)}`; size -= 2; } while (g.measureText(text).width > width && size > min);
    while (g.measureText(text).width > width && text.length > 2) text = text.slice(0, -2).trimEnd() + '…';
    return text;
  };
  // El símbolo de rareza, como en las cartas: círculo, rombo y, para los tres primeros, estrella
  const rarity = (g, rank, x, y, s) => {
    g.beginPath();
    if (rank > 6) g.arc(x, y, s * .8, 0, 7);
    else if (rank > 3) { g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); }
    else for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? s * .48 : s * 1.15; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
    g.closePath(); g.fill();
  };
  // El metal del marco según el puesto: plata, azul y rosa, y oro para el número 1
  const METAL = {
    gold: ['#fff6c9', '#f5a623', '#fffbe6', '#e08a00', '#ffe08a', '#fff6c9'],
    prism: ['#ffffff', '#ff7cc0', '#b9a5ff', '#7fd4ff', '#ff9ad0', '#ffffff'],
    silver: ['#ffffff', '#8d80a8', '#f4eeff', '#75688f', '#d9cfe8', '#ffffff'],
  };
  const chamfer = (g, x, y, w, h, c) => {                 // rectángulo con dos esquinas cortadas (arriba a la derecha y abajo a la izquierda)
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - c, y); g.lineTo(x + w, y + c); g.lineTo(x + w, y + h); g.lineTo(x + c, y + h); g.lineTo(x, y + h - c); g.closePath();
  };
  // Papeles de la carta [fondo, recorte]: los del color que más pesa en la portada. Todos aguantan texto blanco encima
  const PAPERS = [['#d02c1e', '#63380f'], ['#63380f', '#a8481a'], ['#5f6a17', '#63380f'], ['#17665f', '#2453cf'], ['#2453cf', '#5f6a17'], ['#6a35c9', '#2453cf'], ['#b92c74', '#6a35c9']];
  const HUE = [2, 28, 75, 170, 222, 268, 328];            // tono de cada pareja
  const papers = (cover) => {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cover, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data, votes = HUE.map(() => 0), hsl = {}, color = new THREE.Color();
    for (let k = 0; k < d.length; k += 4) {
      color.setRGB(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, THREE.SRGBColorSpace).getHSL(hsl, THREE.SRGBColorSpace);
      const far = HUE.map((t) => { const q = Math.abs(t - hsl.h * 360); return Math.min(q, 360 - q); });
      votes[far.indexOf(Math.min(...far))] += hsl.s * (1 - Math.abs(hsl.l * 2 - 1));
    }
    const top = Math.max(...votes);
    return PAPERS[top < 12 ? 4 : votes.indexOf(top)];     // en blanco y negro, azul
  };
  const cardFace = (album, i) => paint(1024, 1430, (g, w, h) => {
    const M = 30, P = 74, S = w - P * 2, end = P + S;     // M: marco; P: margen de la portada; S: lado de la portada
    const metal = g.createLinearGradient(0, 0, w, h);
    METAL[album.rank === 1 ? 'gold' : album.rank < 4 ? 'prism' : 'silver'].forEach((c, k, all) => metal.addColorStop(k / (all.length - 1), c));
    // La portada, sola en su lienzo: va en su ventana y decide de qué papeles es la carta
    const cover = document.createElement('canvas'); cover.width = cover.height = 768;
    const k = cover.getContext('2d');
    if (album.image) k.drawImage(album.image, 0, 0, 768, 768); else placeholder(k, i, 0, 0, 768);
    const [ground, cut] = papers(cover);

    g.fillStyle = metal; g.fillRect(0, 0, w, h);
    g.save();
    g.beginPath(); g.roundRect(M, M, w - M * 2, h - M * 2, 30); g.clip();
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    g.fillStyle = cut; fringe(g, w, end + 45, 75, 9, i * 1.7); g.fill();   // asoma por debajo de la portada, como un flequillo
    spray(g, w - 150, h - 120, 330, 250, INK.pink, .1);
    grain(g, w, h);
    g.restore();
    g.strokeStyle = 'rgba(11,2,18,.55)'; g.lineWidth = 5; g.beginPath(); g.roundRect(M, M, w - M * 2, h - M * 2, 30); g.stroke();

    // Ventana de la portada: filo oscuro, metal y otro filo
    g.fillStyle = '#0b0212'; chamfer(g, P - 18, P - 18, S + 36, S + 36, 70); g.fill();
    g.fillStyle = metal; chamfer(g, P - 12, P - 12, S + 24, S + 24, 66); g.fill();
    g.save(); chamfer(g, P, P, S, S, 60); g.clip(); g.drawImage(cover, P, P, S, S); g.restore();
    g.strokeStyle = 'rgba(11,2,18,.6)'; g.lineWidth = 4; chamfer(g, P, P, S, S, 60); g.stroke();

    gloss(g, 15, [P + 26, P + 150, P + 128, P + 26, P + 30, P + 40], [P + 172, P + 22]);   // brillo de pegatina en la esquina

    // Tres niveles: el título manda (grande, seminegrita), el artista acompaña y el pie de la carta (puesto y rareza) queda en voz baja.
    // Un título largo pasa a dos líneas; todo el bloque ocupa siempre el hueco entre la portada y la línea del pie.
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.letterSpacing = '-4px'; g.fillStyle = '#ffffff';
    const font = '600 $px "Funnel Display"';
    let y = end + 146;
    g.font = font.replace('$', 92);
    if (g.measureText(album.title).width <= S) g.fillText(fitText(g, album.title, font, 128, 92, S), P - 4, y);
    else {
      const words = album.title.split(' '); let first = words.shift();
      g.font = font.replace('$', 84);
      while (words.length && g.measureText(`${first} ${words[0]}`).width <= S) first += ` ${words.shift()}`;
      y = end + 104;
      g.fillText(fitText(g, first, font, 84, 60, S), P - 4, y);
      if (words.length) g.fillText(fitText(g, words.join(' '), font, 84, 72, S), P - 4, y += 86);
    }
    g.letterSpacing = '0px'; g.fillStyle = album.rank === 1 ? '#ffe08a' : '#ffdcea';
    g.fillText(fitText(g, album.artist, '400 $px "Funnel Sans"', 58, 42, S), P, y + 84);

    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(P, h - M - 104, S, 2);
    g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '400 40px "Funnel Sans"';
    g.fillText(`${album.rank}/${items.length}`, P, h - M - 40);
    g.fillStyle = metal;
    const stars = album.rank === 1 ? 3 : 1;
    for (let n = 0; n < stars; n++) rarity(g, album.rank, w - P - 20 - n * 50, h - M - 54, 20);
  });
  const outline = new THREE.Shape(), cw = CARD.w / 2, ch = CARD.h / 2, cr = CARD.r;
  outline.moveTo(-cw + cr, -ch); outline.lineTo(cw - cr, -ch); outline.absarc(cw - cr, -ch + cr, cr, -Math.PI / 2, 0);
  outline.lineTo(cw, ch - cr); outline.absarc(cw - cr, ch - cr, cr, 0, Math.PI / 2);
  outline.lineTo(-cw + cr, ch); outline.absarc(-cw + cr, ch - cr, cr, Math.PI / 2, Math.PI);
  outline.lineTo(-cw, -ch + cr); outline.absarc(-cw + cr, -ch + cr, cr, Math.PI, Math.PI * 1.5);
  const plate = new THREE.ShapeGeometry(outline, 8);
  { const p = plate.attributes.position, uv = plate.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / CARD.w + .5, p.getY(i) / CARD.h + .5); }
  const sides = new THREE.ExtrudeGeometry(outline, { depth: CARD.thick, bevelEnabled: false, curveSegments: 8 });
  // El canto es luz de neón y da el resplandor alrededor de la carta; las tapas del volumen no se dibujan (las ponen el anverso y el reverso)
  const edge = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffa6da').multiplyScalar(2.6) }), none = new THREE.MeshBasicMaterial({ visible: false });
  const glossy = (map, shine, rim) => holo(new THREE.MeshPhysicalMaterial({ map, emissiveMap: map, metalness: 0, roughness: .5, clearcoat: .4, clearcoatRoughness: .2, envMapIntensity: .5, emissive: '#ffffff', emissiveIntensity: .52 }), shine, rim);
  const reverse = glossy(paint(1024, 1430, (g, w, h) => {
    scene2d(g, w, h); lettering(g, w, h); grain(g, w, h);
    g.strokeStyle = '#0b0212'; g.lineWidth = 92; g.strokeRect(0, 0, w, h);
  }), .3, 3.2);
  const deck = new THREE.Group();
  deck.visible = false;
  float.add(deck);
  const loader = new THREE.ImageLoader();
  const cards = items.map((album, i) => {
    const card = { mesh: new THREE.Group(), x: 0, z: 0, map: null };
    if (album.src) loader.load(new URL(album.src, new URL(main.dataset.items, location.href)).href, (image) => { album.image = image; card.map?.redraw(); });
    // Cada carta se dibuja cuando le va a tocar (unas pocas por delante), para no gastar memoria ni frenar la apertura
    card.build = () => {
      card.map = cardFace(album, i);
      const front = new THREE.Mesh(plate, glossy(card.map, i === items.length - 1 ? .5 : .28, 3.2)), back = new THREE.Mesh(plate, reverse), rim = new THREE.Mesh(sides, [none, edge]);
      front.position.z = CARD.thick / 2; back.position.z = -CARD.thick / 2; back.rotation.y = Math.PI; rim.position.z = -CARD.thick / 2;
      card.mesh.add(front, back, rim);
    };
    card.mesh.visible = false; deck.add(card.mesh);
    if (i < 4) card.build();
    return card;
  });

  /* ---------- El final: el número 1 llega boca abajo, tiembla, gira cada vez más deprisa y se descubre con un estallido ---------- */
  const SPIN = 2.5, BURST = 2.1;                          // vueltas que da y segundo en que estalla la luz
  let finale = -1, burst = -1;                            // segundos desde que empieza y desde el estallido (-1: parado)
  const rays = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uPower: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vP; uniform float uTime, uPower;
      void main() {
        float d = length(vP), a = atan(vP.y, vP.x);
        float r = pow(.5 + .5 * sin(a * 9. + uTime * .35), 3.) + .7 * pow(.5 + .5 * sin(a * 14. - uTime * .5 + 1.), 5.);
        vec3 c = mix(vec3(1., .75, .3), vec3(1., .3, .75), smoothstep(.1, .55, d + .12 * sin(a * 3.)));
        gl_FragColor = vec4(c * r * uPower * exp(-d * 3.4) * smoothstep(1., .5, d), 1.);
      }`,
  }));
  rays.position.z = -.9; rays.visible = false; scene.add(rays);
  const SPARKS = 170, sparkAt = new Float32Array(SPARKS * 3), sparkTo = Array.from({ length: SPARKS }, (_, i) => {
    const a = i * 2.39996, s = 1.2 + Math.random() * 3.4;
    return [Math.cos(a) * s, Math.sin(a) * s, (Math.random() - .3) * 3, .6 + Math.random() * .8];
  });
  const dot = paint(64, 64, (g) => { const k = g.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, '#fff'); k.addColorStop(.35, '#ffd0ec'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); });
  const sparks = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: dot, size: .11, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparks.geometry.setAttribute('position', new THREE.BufferAttribute(sparkAt, 3));
  sparks.frustumCulled = false; sparks.visible = false; scene.add(sparks);

  /* ---------- Estado y gestos ---------- */
  let phase = 'sealed';                                   // sealed → rising → deck
  let torn = 0, dir = 1, auto = false, mouth = 0, rise = 0, index = 0;
  let grab = null, dragX = 0, unit = 200;                 // unit: píxeles por unidad 3D
  const aim = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };

  const show = () => {
    const a = items[index], last = index === items.length - 1;
    caption.hidden = false;                               // la carta ya lo muestra: este texto es para lectores de pantalla
    caption.textContent = `${a.rank}. ${a.title}, ${a.artist}`;
    stage.setAttribute('aria-label', last ? 'Favorite albums of 2026' : 'Next album');
    finale = last ? (calm ? BURST : 0) : -1; burst = -1;
    if (!last) shared.uFlash.value = .8;                  // un destello al salir cada carta
  };
  const go = (step) => {
    const next = clamp(index + step, 0, items.length - 1);
    if (phase !== 'deck' || next === index) return;
    index = next; show();
  };
  const press = () => { if (phase === 'sealed') auto = true; else go(1); };

  let dragged = false;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    stage.setPointerCapture(e.pointerId);
    grab = { x: e.clientX, from: torn }; dragged = false;
  });
  addEventListener('pointermove', (e) => {
    aim.x = clamp(e.clientX / innerWidth * 2 - 1, -1, 1); aim.y = clamp(e.clientY / innerHeight * 2 - 1, -1, 1);
    if (!grab) return;
    const dx = e.clientX - grab.x;
    if (Math.abs(dx) > 6) dragged = true;
    if (!dragged) return;
    if (phase === 'sealed' && !auto) {
      if (!grab.from) dir = Math.sign(dx) || 1;           // se puede rasgar desde los dos lados
      torn = Math.max(torn, clamp(grab.from + dx * dir / (W * unit), 0, 1));
      if (torn > .92) auto = true;
    } else if (phase === 'deck') dragX = dx / unit;
  }, { passive: true });
  const drop = (e) => {
    if (!grab) return;
    grab = null;
    if (phase === 'sealed' && torn > .5) auto = true;     // pasada la mitad, se termina solo
    if (phase === 'deck' && e.type === 'pointerup' && Math.abs(dragX) > .35) go(dragX < 0 ? 1 : -1);
    dragX = 0;
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  stage.addEventListener('click', (e) => { if (e.detail === 0 || !dragged) press(); });   // detail 0: teclado o lector de pantalla
  addEventListener('keydown', (e) => {
    if (document.querySelector('[role="dialog"]:not([hidden]):not([aria-hidden="true"]) :focus')) return;   // con el menú abierto, las flechas son suyas
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') phase === 'sealed' ? press() : go(1);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(-1);
  });

  /* ---------- Bucle ---------- */
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .5, .6, .9);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  const fit = () => {
    const w = innerWidth, h = stage.clientHeight || innerHeight;
    renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
    camera.aspect = w / h;
    unit = Math.min(w / 2.5, h / 3.75);                   // el sobre cabe entero, con aire para el brillo
    const seen = h / unit;
    camera.position.set(0, seen * .02, seen / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
  };
  fit(); addEventListener('resize', fit);

  let last = performance.now(), time = 0, shown = '', fall = 0;
  const ease = (from, to, rate, dt) => lerp(from, to, calm ? 1 : 1 - Math.exp(-rate * dt));
  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, .05); last = now;
    if (!calm) time += dt;
    shared.uTime.value = time;
    shared.uFlash.value = calm ? 0 : ease(shared.uFlash.value, 0, 2.6, dt);
    bloom.strength = .5 + shared.uFlash.value * .25;

    // Rasgado
    if (auto && phase === 'sealed') {
      torn = calm ? 1 : Math.min(1, torn + dt * 1.5);
      if (torn >= 1) { phase = 'rising'; deck.visible = true; }
    }
    if (phase !== 'deck') {
      const hint = calm ? .07 : .07 + .02 * Math.sin(time * 2.2);   // una esquina ya levantada, que aletea: por ahí se tira
      const cut = Math.max(torn, phase === 'sealed' ? hint : 0) * 1.02;
      const key = `${cut.toFixed(4)} ${dir} ${mouth.toFixed(3)}`;
      if (key !== shown) { shape(cut, dir, mouth); shown = key; }
    }
    if (phase === 'rising') {
      fall += dt; mouth = ease(mouth, 1, 7, dt);
      strip.position.set(dir * fall * 1.6, fall * 1.4 - fall * fall * 4.5, fall * 1.2);
      strip.rotation.z = -dir * fall * 2.4;
      rise = calm ? 1 : clamp((fall - .25) / 1.3, 0, 1);
      const up = smooth(rise, 0, .55), away = smooth(rise, .35, 1);
      deck.position.y = lerp(-.2, 1.15, up) * (1 - away);         // el taco asoma por la boca y vuelve al centro cuando el sobre ya cae
      deck.position.z = smooth(rise, .6, 1) * .35; deck.scale.setScalar(lerp(1, 1.26, away));
      pack.position.y = -away * away * 5.5; pack.rotation.x = away * .5;
      if (rise >= 1) { phase = 'deck'; pack.visible = false; deck.position.set(0, 0, .35); show(); }
    }

    // Taco: la actual en el centro, dos detrás y las ya vistas fuera, a la izquierda
    if (deck.visible) cards.forEach((c, i) => {
      const k = i - index;
      if (k < 4 && !c.map) c.build();
      const off = innerWidth / unit / 2 + 1.6;
      const tx = k < 0 ? -off : k === 0 ? (dragX < 0 || index > 0 ? dragX : dragX * .25) : 0;
      const held = k === 0 && grab && dragged;
      c.x = held ? tx : ease(c.x, tx, 9, dt);
      c.z = ease(c.z, k > 0 ? -k * CARD.thick * 1.7 : k < 0 ? .3 : 0, 12, dt);
      c.mesh.position.set(c.x, -Math.abs(c.x) * .06, c.z);
      c.mesh.rotation.set(0, c.x * .22, -c.x * .1); c.mesh.scale.setScalar(1);
      if (i === cards.length - 1) {                       // el número 1 espera boca abajo hasta su final
        if (finale < 0) c.mesh.rotation.y += Math.PI;
        else if (burst < 0) {
          const wait = smooth(finale, 0, .75), spin = clamp((finale - .75) / (BURST - .75), 0, 1) ** 2.4;
          c.mesh.rotation.y += Math.PI + spin * SPIN * Math.PI * 2;
          c.mesh.rotation.z += Math.sin(finale * 46) * .022 * wait * (1 - spin);
          c.mesh.position.z += .2 * wait; c.mesh.scale.setScalar(1 - .1 * wait);
        } else {
          const land = Math.exp(-burst * 4.5);            // cae en su sitio con un rebote
          c.mesh.position.z += .2 * land; c.mesh.scale.setScalar(1 + .13 * land * Math.cos(burst * 13));
        }
      }
      c.mesh.visible = k < 3 && !(k < 0 && c.x < -off + .1);
    });

    // Final: la luz crece mientras gira y estalla al descubrirse; quedan los rayos y unas chispas que caen
    if (finale >= 0) {
      finale += dt;
      if (burst < 0 && finale < BURST) shared.uFlash.value = 1.6 * smooth(finale, .5, BURST);
      else if (burst < 0) { burst = 0; shared.uFlash.value = calm ? 0 : 2.4; }
      else burst += dt;
    }
    rays.visible = finale >= 0;
    rays.material.uniforms.uPower.value = burst < 0 ? .5 * smooth(finale, .5, BURST) : .75 + (calm ? 0 : 1.3 * Math.exp(-burst * 2.2));
    sparks.visible = burst >= 0 && burst < 3.2 && !calm;
    if (sparks.visible) {
      const out = 1 - Math.exp(-burst * 2.6);
      sparkTo.forEach(([x, y, z, w], i) => { sparkAt[i * 3] = x * out; sparkAt[i * 3 + 1] = y * out - .28 * w * burst * burst; sparkAt[i * 3 + 2] = z * out; });
      sparks.geometry.attributes.position.needsUpdate = true;
      sparks.material.opacity = 1 - smooth(burst, 1.4, 3.2);
    }

    // Flotar: balanceo lento, y además se inclina hacia el puntero
    tilt.x = ease(tilt.x, aim.x, 5, dt); tilt.y = ease(tilt.y, aim.y, 5, dt);
    const s = calm ? 0 : 1;
    float.rotation.set(-.1 + s * (Math.sin(time * .7) * .07 + tilt.y * .16), -.24 + s * (Math.sin(time * .9) * .2 + tilt.x * .26), -.09 + s * Math.sin(time * .5) * .025);
    float.position.y = s * Math.sin(time * 1.1) * .025;

    composer.render(dt);
    requestAnimationFrame(frame);
  };

  stage.hidden = false; fit();
  main.classList.add('is-open');
  requestAnimationFrame((now) => { last = now; frame(now); stage.classList.add('is-in'); });
}
