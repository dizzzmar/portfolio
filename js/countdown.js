/* CUENTA ATRÁS · horas, minutos y segundos hasta la fecha del atributo «datetime» de [data-countdown] (estilos en css/archive.css).
   Al llegar a cero lanza el evento «countdown:end» sobre el elemento (lo escucha js/album-pack.js, que abre el sobre).
   Se recalcula con el reloj en cada segundo, así que no se desfasa aunque la pestaña haya estado en segundo plano. */
(() => {
  const el = document.querySelector('[data-countdown]');
  if (!el) return;
  const target = Date.parse(el.dateTime);
  const two = (n) => String(n).padStart(2, '0');

  const tick = () => {
    const ms = Math.max(0, target - Date.now());
    const s = Math.ceil(ms / 1000);
    const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(two);
    el.innerHTML = parts.map((p) => `<span>${[...p].map((d) => `<i>${d}</i>`).join('')}</span>`).join('<b>:</b>');
    if (ms > 0) setTimeout(tick, ms % 1000 || 1000);   // justo al cambiar el segundo
    else el.dispatchEvent(new Event('countdown:end'));
  };
  tick();
})();
