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
  import('three/addons/postprocessing/Pass.js'),
  fetch(main.dataset.items).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  document.fonts.load('600 100px "Funnel Display"', '2026'), document.fonts.load('400 200px "Dela Gothic One"', 'A'), document.fonts.load('400 100px "Jacquarda Bastarda 9"', 'Fave 2026'), document.fonts.load('500 50px "Funnel Sans"', 'A'),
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

function open([THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { Pass, FullScreenQuad }, items]) {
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

  const shared = { uTime: { value: 0 }, uFlash: { value: 0 }, uSweep: { value: -1 } };   // uSweep: por dónde va la luz que cruza la carta (0 a 1)
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  // Añade a un material el brillo holográfico: bandas rosas, violetas y azules que se mueven con el ángulo y con el tiempo
  const holo = (material, strength, rim = 0, glow = '#ff5fb0', icon = blank, ground = '#000') => {   // rim: filo de neón en el borde, del que sale el resplandor (las carátulas)
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { uHolo: { value: strength }, uRim: { value: rim }, uGlow: { value: new THREE.Color(glow) }, uIcon: { value: icon }, uGround: { value: new THREE.Color(ground) } });
      const n = (v) => v.toFixed(4);
      s.defines = { ...s.defines, CARD_W: n(CARD.w), CARD_H: n(CARD.h), CARD_R: n(CARD.r), TEXT_TOP: n(CARD.text) };
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime, uFlash, uSweep, uHolo, uRim; uniform vec3 uGlow, uGround;
          uniform sampler2D uIcon;
          vec2 icons(vec2 p, float ph) {                                            // el patrón de iconos: x, la forma impresa; y, su brillo, que se enciende y se apaga según el ángulo
            vec2 dx = dFdx(p), dy = dFdy(p); p.x += .5 * mod(floor(p.y), 2.);
            vec2 c = floor(p); float r = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
            float ink = textureGrad(uIcon, (fract(p) - .5) * 1.45 + .5, dx * 1.45, dy * 1.45).a;
            float on = pow(.5 + .5 * cos(6.2832 * (r + ph * 1.6)), 5.);
            return vec2(ink, ink * on * (.7 + step(.86, r) * 2.2));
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
            vec2 icon = icons(op * 6., ph);
            float clear = art ? 1. : 1. - smoothstep(.03, .1, distance(diffuseColor.rgb, uGround));   // nunca encima de las letras
            float quiet = !art && vMapUv.y < TEXT_TOP && vMapUv.y > .035 && abs(vMapUv.x - .5) < .45 ? .3 : 1.;   // y casi apagados a su alrededor
            outgoingLight = mix(outgoingLight, uGlow * .8, icon.x * (art ? 0. : .14) * clear * quiet);
            outgoingLight += mix(uGlow, vec3(1.), .45) * icon.y * (art ? .2 : .65) * clear * quiet;
            outgoingLight += vec3(1., .97, .93) * exp(-pow((vMapUv.x * .8 + vMapUv.y * .35 - uSweep * 1.5 + .15) * 11., 2.)) * .5;   // la luz que la cruza
            vec2 q = abs(vMapUv - .5) * vec2(CARD_W, CARD_H) - vec2(CARD_W, CARD_H) * .5 + CARD_R;
            float inside = -(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - CARD_R);
            float line = 1. - smoothstep(.0, .016, inside);
            float turn = .5 + .5 * cos(6.2832 * (vMapUv.x * .5 - vMapUv.y * .5 + hv.x * .8 + normal.x * .5 + uTime * .06));
            outgoingLight += line * (uGlow * .55 + mix(uGlow, vec3(1.), .7) * (pow(turn, 6.) * .5 + pow(turn, 700.) * uRim) * (1. + uFlash));   // canto fino, con un punto de luz que lo recorre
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

  // El frente del sobre: un color liso y el título, con cada renglón estirado hasta llenar su franja. Lo usan el sobre y el reverso de las cartas
  const LOOK = { font: '"Jacquarda Bastarda 9"', ground: '#0f5a3c', ink: '#ffb8dc', lines: ['Fave', 'albums', 'of 2026'] };
  const front = (g, w, h, top, bottom, ground = LOOK.ground, ink = LOOK.ink) => {   // top y bottom: dónde empieza y acaba el texto, en partes del alto
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    const { lines } = LOOK, gap = w * .035, side = w * .075, tall = ((bottom - top) * h - gap * (lines.length - 1)) / lines.length;
    g.font = `400 300px ${LOOK.font}`; g.textBaseline = 'alphabetic'; g.fillStyle = ink;
    lines.forEach((text, n) => {
      const b = g.measureText(text), sx = (w - side * 2) / (b.actualBoundingBoxLeft + b.actualBoundingBoxRight), sy = tall / (b.actualBoundingBoxAscent + b.actualBoundingBoxDescent);
      g.save(); g.translate(side, top * h + n * (tall + gap)); g.scale(sx, sy);
      g.fillText(text, b.actualBoundingBoxLeft, b.actualBoundingBoxAscent); g.restore();
    });
  };
  const art = paint(1024, 1756, (g, w, h) => front(g, w, h, .125, .915));
  // Qué es metal y qué es tinta impresa: verde = aspereza, azul = metal
  const print = paint(1024, 1756, (g, w, h) => front(g, w, h, .125, .915, 'rgb(0,44,190)', 'rgb(0,100,20)'));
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
  // Los colores de cada carta, [fondo, tinta]: los de su «colors» en items.json o, si no trae, los que le tocan por orden
  const PAIRS = [['#2b5fe8', '#ffcf1f'], ['#5a2a0c', '#c7e04b'], ['#ffcf1f', '#c21f1f'], ['#ff5a1f', '#1d0a2e'], ['#2b34d9', '#ff8fc4'], ['#f07ab5', '#4a0a2a'], ['#1f7a3a', '#ffe27a'], ['#b5121b', '#8fe0f0']];
  const light = (c) => { const { r, g, b } = new THREE.Color(c); return r * .2 + g * .7 + b * .1; };
  const colors = (album, i) => album.colors ?? PAIRS[i % PAIRS.length];
  // Los iconos del patrón, dibujados en un cuadro de 100 × 100. Cada carta usa el de su «icon» en items.json o, si no trae, el que le toca por orden
  const disc = (g, x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); };
  const petals = (g, n, far, r, turn = 0) => { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + turn; disc(g, 50 + Math.cos(a) * far, 50 + Math.sin(a) * far, r); } };
  const hole = (g, draw) => { g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); draw(); g.fill(); g.beginPath(); };
  const ICONS = {
    heart: (g) => { g.moveTo(50, 86); g.bezierCurveTo(-6, 48, 14, 12, 36, 14); g.quadraticCurveTo(47, 16, 50, 28); g.quadraticCurveTo(53, 16, 64, 14); g.bezierCurveTo(86, 12, 106, 48, 50, 86); },
    window: (g) => { for (const x of [18, 53]) for (const y of [14, 52]) g.rect(x, y, 29, 34); },
    fig: (g) => { g.moveTo(47, 8); g.lineTo(55, 8); g.bezierCurveTo(54, 34, 84, 44, 82, 66); g.bezierCurveTo(80, 96, 20, 96, 18, 66); g.bezierCurveTo(16, 44, 46, 34, 47, 8); },
    note: (g) => { disc(g, 32, 76, 13); disc(g, 74, 68, 13); g.rect(37, 20, 8, 56); g.rect(79, 12, 8, 56); g.moveTo(37, 20); g.lineTo(87, 10); g.lineTo(87, 28); g.lineTo(37, 38); },
    smile: (g) => { disc(g, 50, 50, 38); hole(g, () => { disc(g, 37, 41, 5.5); disc(g, 63, 41, 5.5); g.moveTo(28, 56); g.quadraticCurveTo(50, 90, 72, 56); g.quadraticCurveTo(50, 74, 28, 56); }); },
    cactus: (g) => { g.roundRect(41, 8, 18, 84, 9); g.roundRect(14, 30, 12, 34, 6); g.roundRect(14, 52, 36, 12, 6); g.roundRect(74, 22, 12, 34, 6); g.roundRect(50, 44, 36, 12, 6); },
    star: (g) => { for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, d = k % 2 ? 18 : 43; g.lineTo(50 + Math.cos(a) * d, 53 + Math.sin(a) * d); } },
    moon: (g) => { disc(g, 48, 50, 38); hole(g, () => disc(g, 66, 40, 32)); },
    flower: (g) => { petals(g, 6, 25, 14.5); hole(g, () => disc(g, 50, 50, 11)); },
    dollar: (g) => { g.font = '800 96px "Funnel Display"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 50, 53); },
    flame: (g) => { g.moveTo(52, 6); g.bezierCurveTo(58, 30, 86, 40, 80, 68); g.bezierCurveTo(76, 98, 24, 98, 20, 68); g.bezierCurveTo(18, 52, 28, 44, 32, 32); g.bezierCurveTo(38, 42, 40, 44, 42, 46); g.bezierCurveTo(50, 34, 52, 22, 52, 6); },
    clover: (g) => { petals(g, 4, 23, 19, Math.PI / 4); g.moveTo(48, 50); g.lineTo(56, 50); g.lineTo(66, 96); g.lineTo(57, 96); },
    ghost: (g) => { g.moveTo(18, 88); g.lineTo(18, 44); g.bezierCurveTo(18, 0, 82, 0, 82, 44); g.lineTo(82, 88); for (const x of [71, 61, 50, 39, 29, 18]) g.lineTo(x, x % 2 ? 78 : 90); hole(g, () => { disc(g, 39, 42, 6); disc(g, 61, 42, 6); }); },
  };
  const iconMap = (album, i) => paint(128, 128, (g) => { g.scale(1.28, 1.28); g.fillStyle = '#ffffff'; g.beginPath(); (ICONS[album.icon] ?? Object.values(ICONS)[i % 13])(g); g.fill(); });

  // El título, sin deformar la letra: se prueba en uno, dos o tres renglones, todos del mismo cuerpo, y gana el reparto que cabe más grande
  const headline = (g, text, x, y, w, h) => {
    const BASE = 200, LEAD = .96; g.font = `400 ${BASE}px "Dela Gothic One"`; g.textBaseline = 'alphabetic';
    const words = text.split(' '), splits = [[text]];
    for (let a = 1; a < words.length; a++) {
      splits.push([words.slice(0, a).join(' '), words.slice(a).join(' ')]);
      for (let b = a + 1; b < words.length; b++) splits.push([words.slice(0, a).join(' '), words.slice(a, b).join(' '), words.slice(b).join(' ')]);
    }
    const { lines, k, up, tall } = splits.map((lines) => {
      const m = lines.map((line) => g.measureText(line)), up = m[0].actualBoundingBoxAscent;
      const tall = up + (lines.length - 1) * BASE * LEAD + m.at(-1).actualBoundingBoxDescent;
      return { lines, up, tall, k: Math.min(w / Math.max(...m.map((b) => b.actualBoundingBoxLeft + b.actualBoundingBoxRight)), h / tall, 1.15) };
    }).reduce((a, b) => (b.k > a.k * 1.04 ? b : a));
    g.save(); g.translate(x, y + (h - tall * k) / 2); g.scale(k, k);
    lines.forEach((line, n) => g.fillText(line, g.measureText(line).actualBoundingBoxLeft, up + n * BASE * LEAD));
    g.restore();
  };
  // Portada, título, artista y puesto: un fondo liso y una sola tinta. La ventana lleva las esquinas en escalera, como los píxeles de la letra
  const cardFace = (album, i) => paint(1024, 1430, (g, w, h) => {
    const P = 60, S = w - P * 2, end = P + S, Q = 14, [ground, ink] = colors(album, i);
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath();
    for (let n = 0; n < 4; n++) g.rect(P + Q * (3 - n), P + Q * n, S - Q * (3 - n) * 2, S - Q * n * 2);
    g.clip();
    if (album.image) g.drawImage(album.image, P, P, S, S); else placeholder(g, i, P, P, S);
    g.restore();
    g.fillStyle = ink;
    headline(g, album.title, P, end + 46, S, 238);
    g.font = '500 50px "Funnel Sans"';
    const place = `${album.rank}/${items.length}`, wide = g.measureText(place).width;
    g.fillText(place, w - P - wide, h - 66);
    g.fillText(fitText(g, album.artist, '500 $px "Funnel Sans"', 50, 38, S - wide - 40), P, h - 66);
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
  const edge = (glow) => new THREE.MeshBasicMaterial({ color: new THREE.Color(glow).lerp(new THREE.Color('#ffffff'), .25).multiplyScalar(.9) }), none = new THREE.MeshBasicMaterial({ visible: false });
  const glossy = (map, shine, rim, glow, icon, ground) => holo(new THREE.MeshPhysicalMaterial({ map, emissiveMap: map, metalness: 0, roughness: .5, clearcoat: .4, clearcoatRoughness: .2, envMapIntensity: .5, emissive: '#ffffff', emissiveIntensity: .62 }), shine, rim, glow, icon, ground);
  const reverse = glossy(paint(1024, 1430, (g, w, h) => {
    front(g, w, h, .09, .91);
    g.strokeStyle = '#0b0212'; g.lineWidth = 92; g.strokeRect(0, 0, w, h);
  }), .3, 12);
  const deck = new THREE.Group();
  deck.visible = false;
  float.add(deck);
  const loader = new THREE.ImageLoader();
  const cards = items.map((album, i) => {
    const card = { mesh: new THREE.Group(), x: 0, z: 0, map: null };
    if (album.src) loader.load(new URL(album.src, new URL(main.dataset.items, location.href)).href, (image) => { album.image = image; card.map?.redraw(); });
    // Cada carta se dibuja cuando le va a tocar (unas pocas por delante), para no gastar memoria ni frenar la apertura
    card.build = () => {
      const glow = colors(album, i).reduce((a, b) => (light(b) > light(a) ? b : a));   // la carta brilla con el más claro de sus dos colores
      card.map = cardFace(album, i);
      const front = new THREE.Mesh(plate, glossy(card.map, i === items.length - 1 ? .34 : .16, 16, glow, iconMap(album, i), colors(album, i)[0])), back = new THREE.Mesh(plate, reverse), rim = new THREE.Mesh(sides, [none, edge(glow)]);
      card.edge = rim.material[1]; card.tone = card.edge.color.clone();
      front.position.z = CARD.thick / 2; back.position.z = -CARD.thick / 2; back.rotation.y = Math.PI; rim.position.z = -CARD.thick / 2;
      card.mesh.add(front, back, rim);
    };
    card.mesh.visible = false; deck.add(card.mesh);
    if (i < 4) card.build();
    return card;
  });

  /* ---------- El final: el número 1 llega boca abajo y a oscuras, y se da la vuelta una sola vez, despacio; de canto, su filo es una línea de luz ---------- */
  const TURN = 2.6;                                       // segundos que tarda en darse la vuelta
  let finale = -1;                                        // segundos desde que empieza (-1: parado)
  const quint = (t) => (t < .5 ? 16 * t ** 5 : 1 - (2 - 2 * t) ** 5 / 2);

  /* ---------- Estado y gestos ---------- */
  let phase = 'sealed';                                   // sealed → rising → deck
  let sweep = 9;                                          // segundos desde que la luz empezó a cruzar la carta
  let torn = 0, dir = 1, auto = false, mouth = 0, rise = 0, index = 0;
  let grab = null, dragX = 0, unit = 200;                 // unit: píxeles por unidad 3D
  const aim = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };

  const show = () => {
    const a = items[index], last = index === items.length - 1;
    caption.hidden = false;                               // la carta ya lo muestra: este texto es para lectores de pantalla
    caption.textContent = `${a.rank}. ${a.title}, ${a.artist}`;
    stage.setAttribute('aria-label', last ? 'Favorite albums of 2026' : 'Next album');
    finale = last ? (calm ? TURN + 9 : 0) : -1; sweep = last || calm ? 9 : 0;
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .14, .5, 1);
  composer.addPass(bloom);

  // Destello de objetivo: los puntos más brillantes se alargan en estelas finas, una larga y otra corta en cruz (filtro de Kawase:
  // cada pasada estira cuatro veces más que la anterior). Se calcula en pequeño, a 270 px de alto, y se suma a la imagen
  class Glare extends Pass {
    constructor() {
      super(); this.needsSwap = false; this.cross = 0;    // cross: 0 domina la estela larga, 1 la que sigue el canto de la carta
      const half = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
      this.bright = half(); this.a = half(); this.b = half();
      const pass = (uniforms, fragmentShader, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, fragmentShader: `varying vec2 vUv; uniform sampler2D t; ${fragmentShader}`, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', depthTest: false, depthWrite: false, ...extra }));
      this.pick = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `uniform vec2 px;
        void main() { vec3 c = vec3(0.);
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec3 s = min(texture2D(t, vUv + (vec2(x, y) - 1.5) * .25 * px).rgb, 12.); c += s * smoothstep(1.3, 2.6, max(s.r, max(s.g, s.b))); }
          gl_FragColor = vec4(c / 16., 1.); }`);
      this.pull = pass({ t: { value: null }, go: { value: new THREE.Vector2() }, fade: { value: 1 } }, `uniform vec2 go; uniform float fade;
        void main() { vec3 c = vec3(0.); float w = 1.;
          for (int k = 0; k < 4; k++) { vec2 p = vUv + go * float(k); if (p == clamp(p, 0., 1.)) c += texture2D(t, p).rgb * w; w *= fade; }
          gl_FragColor = vec4(c, 1.); }`);
      this.add = pass({ t: { value: null }, power: { value: 1 } }, 'uniform float power; void main() { gl_FragColor = vec4(texture2D(t, vUv).rgb * vec3(.92, .96, 1.08) * power, 1.); }', { blending: THREE.AdditiveBlending, transparent: true });
    }
    setSize(w, h) { this.h = 270; this.w = Math.round(270 * w / h); for (const t of [this.bright, this.a, this.b]) t.setSize(this.w, this.h); }
    draw(quad, from, to, renderer) { quad.material.uniforms.t.value = from.texture; renderer.setRenderTarget(to); quad.render(renderer); }
    render(renderer, _, image) {
      const auto = renderer.autoClear; renderer.autoClear = false;
      this.pick.material.uniforms.px.value.set(1 / this.w, 1 / this.h); this.draw(this.pick, image, this.bright, renderer);
      const u = this.pull.material.uniforms;
      for (const [angle, fade, steps, power] of [[-.09, .965, 4, .055 * (1 - this.cross * .8)], [Math.PI / 2 - .09, .93, 3, .036 + this.cross * .12]]) for (const side of [1, -1]) {
        let from = this.bright, to = this.a;
        for (let n = 0; n < steps; n++) {
          const reach = 4 ** n;
          u.go.value.set(Math.cos(angle) / this.w, Math.sin(angle) / this.h).multiplyScalar(reach * side); u.fade.value = fade ** reach;
          this.draw(this.pull, from, to, renderer); from = to; to = to === this.a ? this.b : this.a;
        }
        this.add.material.uniforms.power.value = power; this.draw(this.add, from, image, renderer);
      }
      renderer.autoClear = auto;
    }
  }
  const glare = new Glare();
  composer.addPass(glare); composer.addPass(new OutputPass());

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
        else {
          const t = quint(clamp((finale - .35) / TURN, 0, 1)), near = 1 - Math.exp(-finale * .9);
          c.mesh.rotation.y += Math.PI * (1 + t);
          c.mesh.position.z += lerp(-.55, .12, near);     // se acerca muy despacio mientras gira
        }
      }
      c.mesh.visible = k < 3 && !(k < 0 && c.x < -off + .1);
    });

    // La luz: cruza cada carta al salir; en el final, primero se enciende el canto del número 1 y luego cruza la portada
    if (finale >= 0) finale += dt;
    const half = finale < 0 ? 0 : Math.exp(-((((finale - .35) / TURN - .5) * 7) ** 2));   // 1 cuando está de canto
    shared.uFlash.value = calm ? 0 : half * 2; glare.cross = calm ? 0 : half;
    cards.at(-1).edge?.color.copy(cards.at(-1).tone).multiplyScalar(1 + (calm ? 0 : half * 9));
    if (finale > TURN * .72 && sweep > 8 && finale < TURN) sweep = 0;
    sweep += dt; shared.uSweep.value = calm ? -1 : smooth(sweep, 0, finale < 0 ? 1.1 : 1.9) * 1.6 - .3;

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
