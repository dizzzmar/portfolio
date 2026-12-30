// SOBRE «2026» · Favorite albums of 2026 (/archive/favorite-albums-of-2026/).
// Cuando la cuenta atrás (js/countdown.js) llega a cero aparece un sobre cuadrado de papel metalizado. Se rasga por arriba arrastrando (o con un clic, Intro o espacio),
// sale el taco de carátulas y se ven de una en una, del último puesto al número 1: clic, arrastrar a la izquierda o flecha derecha para la siguiente;
// arrastrar a la derecha o flecha izquierda para la anterior. Los álbumes salen de items.json, en el orden en que se ven; con "src": null se dibuja una carátula provisional.
// Orden: arranque · luz y material · sobre · carátulas · gestos · bucle.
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
  document.fonts.load('600 100px "Funnel Display"', '2026'),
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
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uFlash, uHolo, uRim;')
        .replace('#include <opaque_fragment>', `
          vec3 hv = normalize(vViewPosition);
          float ph = vMapUv.x * .9 + vMapUv.y * .55 + normal.x * 1.3 + normal.y * .8 - hv.x * 1.2 + uTime * .05;
          float band = pow(.5 + .5 * cos(6.2832 * ph), 5.) + .5 * pow(.5 + .5 * cos(6.2832 * (ph * 2.3 + .3)), 9.);
          float hue = .5 + .5 * cos(6.2832 * ph * .8);
          vec3 tint = mix(vec3(.3, .28, 1.), vec3(1., .3, .72), hue);
          tint = mix(tint, vec3(1., .86, .95), pow(.5 + .5 * cos(6.2832 * (ph * 1.7 + .2)), 6.) * .7);
          float inked = smoothstep(.0, .25, dot(diffuseColor.rgb, vec3(.33)));      // la tinta negra no brilla
          outgoingLight += tint * band * uHolo * mix(.12, 1., inked) * (1. + uFlash * .7);
          if (uRim > 0.) {
            vec2 e = min(vMapUv, 1. - vMapUv);
            float line = 1. - smoothstep(.0, .012, min(e.x, e.y));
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
  const paint = (size, draw) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };

  /* ---------- El sobre ---------- */
  const W = 2.2, HALF = W / 2, CRIMP = 0.17, TEAR = HALF - 0.27, BULGE = 0.1;   // cuadrado; TEAR: altura de la línea por donde se rasga
  const jag = (x) => 0.012 * Math.sin(x * 31) + 0.009 * Math.sin(x * 73 + 1.3) + 0.006 * Math.sin(x * 157 + 0.4);   // el borde roto, igual en las dos mitades

  const digits = (g, s, ink) => {
    g.save();
    g.fillStyle = ink; g.font = '600 400px "Funnel Display"'; g.textBaseline = 'alphabetic'; g.letterSpacing = '-20px';
    const m = g.measureText('2026'), k = (s * .82) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
    g.translate(s / 2, s / 2); g.scale(k, k);
    g.fillText('2026', (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    g.restore();
  };
  const art = paint(1024, (g, s) => {
    const bg = g.createLinearGradient(0, 0, s, s);
    bg.addColorStop(0, '#ffe3f2'); bg.addColorStop(.35, '#ff7cc0'); bg.addColorStop(.7, '#f23d9f'); bg.addColorStop(1, '#7a35ff');
    g.fillStyle = bg; g.fillRect(0, 0, s, s);
    digits(g, s, '#040206');
  });
  // Qué es metal y qué es tinta impresa: verde = aspereza, azul = metal
  const print = paint(1024, (g, s) => { g.fillStyle = 'rgb(0,72,235)'; g.fillRect(0, 0, s, s); digits(g, s, 'rgb(0,150,0)'); });
  print.colorSpace = THREE.NoColorSpace;

  // Relieve: arrugas de papel metalizado y, en los dos cierres, las estrías verticales
  const relief = (() => {
    const N = 512, h = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
    const grid = Array.from({ length: 4 }, (_, o) => { const n = 4 << o; return { n, v: Float32Array.from({ length: (n + 1) ** 2 }, () => Math.random()) }; });
    const noise = ({ n, v }, x, y) => {
      const gx = x * n, gy = y * n, i = Math.floor(gx), j = Math.floor(gy), fx = smooth(gx - i, 0, 1), fy = smooth(gy - j, 0, 1);
      return lerp(lerp(v[j * (n + 1) + i], v[j * (n + 1) + i + 1], fx), lerp(v[(j + 1) * (n + 1) + i], v[(j + 1) * (n + 1) + i + 1], fx), fy);
    };
    const c = CRIMP / W;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, sealed = v < c || v > 1 - c;
      let e = 0;
      if (sealed) e = Math.sin(u * Math.PI * 2 * 64) * 0.9;
      else grid.forEach((g, o) => { e += Math.abs(noise(g, u, v) - .5) * 5 / (1 << o); });
      if (!sealed) {                                      // pliegues de tensión que nacen en los cierres y se pierden hacia el centro
        const near = Math.min(v - c, 1 - c - v), pull = Math.exp(-near * 9);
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

  const foil = holo(new THREE.MeshPhysicalMaterial({ map: art, normalMap: relief, normalScale: new THREE.Vector2(.5, .5), metalness: 1, metalnessMap: print, roughness: 1, roughnessMap: print, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: .3, iridescence: .6, iridescenceIOR: 1.5, side: THREE.DoubleSide }), .38);
  const lining = new THREE.MeshPhysicalMaterial({ color: '#d9c4e6', normalMap: relief, metalness: .9, roughness: .35, side: THREE.DoubleSide });

  // Cada mitad es una lámina: «grid» guarda la posición plana (x, y) y shape() la dobla según lo rasgado
  const sheet = (y0, y1, rows, face, material) => {
    const COLS = 96, geo = new THREE.PlaneGeometry(1, 1, COLS, rows), flat = [];
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const x = (uv.getX(i) - .5) * W;
      const top = y1 === TEAR ? TEAR + jag(x) : y1, bottom = y0 === TEAR ? TEAR + jag(x) : y0;
      // el borde de arriba y el de abajo, dentados como los de un sobre de cromos
      const tooth = (Math.abs(((x * 22) % 1 + 1) % 1 - .5) - .25) * .035;
      const y = lerp(y1 === HALF ? top + tooth : top, bottom, 1 - uv.getY(i) > 1 - 1e-6 ? 1 : 1 - uv.getY(i));
      flat.push(x, y);
      uv.setXY(i, x / W + .5, y / W + .5);
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false; mesh.userData = { flat, face };
    return mesh;
  };
  const puff = (x, y, mouth) => {        // cuánto se abomba el sobre en cada punto; mouth abre la boca al terminar de rasgar
    const side = 1 - Math.pow(Math.abs(x) / HALF, 10);
    const low = smooth(y, -HALF + CRIMP, -HALF + CRIMP + .12), high = 1 - smooth(y, HALF - CRIMP - .3, HALF - CRIMP);
    return BULGE * side * low * lerp(high, 1, mouth) + .004;
  };
  const pack = new THREE.Group(), strip = new THREE.Group();
  const body = [sheet(-HALF, TEAR, 40, 1, foil), sheet(-HALF, TEAR, 40, -1, lining)];
  const lid = [sheet(TEAR, HALF, 8, 1, foil), sheet(TEAR, HALF, 8, -1, lining)];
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

  /* ---------- Las carátulas ---------- */
  const SIDE = 1.72, THICK = .016;
  const HUES = [['#ff5fb0', '#2a0a3d'], ['#5b4bff', '#ffd3ea'], ['#16071f', '#ff5fb0'], ['#ffd3ea', '#7a35ff'], ['#a11cff', '#0b0410']];
  const placeholder = (i) => paint(512, (g, s) => {      // provisional: dos tintas y una forma, distinta en cada puesto
    const [a, b] = HUES[i % HUES.length], q = s / 4;
    g.fillStyle = a; g.fillRect(0, 0, s, s); g.fillStyle = b;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const t = (x * (i + 1) + y * (i + 2) + x * y) % 4;
      g.beginPath();
      if (t === 0) g.arc((x + .5) * q, (y + .5) * q, q / 2, 0, 7);
      else if (t === 1) { g.moveTo(x * q, y * q); g.arc(x * q, y * q, q, 0, Math.PI / 2); }
      else if (t === 2) g.rect(x * q, y * q, q, q / 2);
      g.fill();
    }
  });
  const loader = new THREE.TextureLoader();
  // El canto: luz de neón, blanca arriba, rosa a los lados y violeta abajo; el resplandor alrededor de la carátula sale de aquí
  const edge = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
  const edges = [edge('#ff4fa8', 2.6), edge('#ffb0dc', 2.6), edge('#ffffff', 3), edge('#7a35ff', 3)];
  const box = new THREE.BoxGeometry(SIDE, SIDE, THICK);
  const deck = new THREE.Group();
  deck.visible = false;
  float.add(deck);
  const cards = items.map((album, i) => {
    const face = holo(new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 0, roughness: .5, clearcoat: .4, clearcoatRoughness: .2, envMapIntensity: .55, emissive: '#ffffff', emissiveIntensity: .42 }), .28, 3.2);
    face.map = face.emissiveMap = album.src ? new THREE.Texture() : placeholder(i);   // con luz propia, para que la portada se lea siempre
    if (album.src) {
      loader.load(new URL(album.src, new URL(main.dataset.items, location.href)).href, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; face.map = face.emissiveMap = t; });
    }
    const mesh = new THREE.Mesh(box, [...edges, face, face]);
    mesh.visible = false; deck.add(mesh);
    return { mesh, x: 0, z: 0, turn: 0 };
  });

  /* ---------- Estado y gestos ---------- */
  let phase = 'sealed';                                   // sealed → rising → deck
  let torn = 0, dir = 1, auto = false, mouth = 0, rise = 0, index = 0;
  let grab = null, dragX = 0, unit = 200;                 // unit: píxeles por unidad 3D
  const aim = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };

  const show = () => {
    const a = items[index];
    caption.classList.remove('is-in');
    caption.querySelector('.pack-rank').textContent = a.rank;
    caption.querySelector('.pack-name').textContent = a.title;
    caption.querySelector('.pack-artist').textContent = a.artist;
    caption.hidden = false;
    void caption.offsetWidth;                             // reinicia la entrada del texto
    caption.classList.add('is-in');
    stage.setAttribute('aria-label', index < items.length - 1 ? 'Next album' : 'Favorite albums of 2026');
    shared.uFlash.value = index === items.length - 1 ? 2 : .8;   // un destello al salir cada carátula; el del número 1, mayor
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
    unit = Math.min(w / 2.9, h / 3.7);                    // el sobre cabe entero, con aire para el brillo y el pie
    const seen = h / unit;
    camera.position.set(0, -seen * .035, seen / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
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
      deck.position.y = lerp(0, 1.25, up) * (1 - away);         // el taco asoma por la boca y vuelve al centro cuando el sobre ya cae
      deck.position.z = away * .35; deck.scale.setScalar(lerp(1, 1.16, away));
      pack.position.y = -away * away * 5.5; pack.rotation.x = away * .5;
      if (rise >= 1) { phase = 'deck'; pack.visible = false; deck.position.set(0, 0, .35); show(); }
    }

    // Taco: la actual en el centro, dos detrás y las vistas fuera, a la izquierda
    if (deck.visible) cards.forEach((c, i) => {
      const k = i - index, off = innerWidth / unit / 2 + 1.6;
      const tx = k < 0 ? -off : k === 0 ? (dragX < 0 || index > 0 ? dragX : dragX * .25) : 0;
      const held = k === 0 && grab && dragged;
      c.x = held ? tx : ease(c.x, tx, 9, dt);
      c.z = ease(c.z, k > 0 ? -k * THICK * 1.7 : k < 0 ? .3 : 0, 12, dt);
      c.mesh.position.set(c.x, -Math.abs(c.x) * .06, c.z);
      c.mesh.rotation.set(0, c.x * .22, -c.x * .1);
      c.mesh.visible = k < 3 && !(k < 0 && c.x < -off + .1);
    });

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
