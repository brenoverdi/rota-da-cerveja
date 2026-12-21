<script setup>
defineProps({ hasPremium: Boolean })
</script>

<template>
  <aside class="promos" aria-label="Ferramentas da Rota Premium">
    <RouterLink class="promo bundle" :to="hasPremium ? '/premium#pacote' : '/premium#montador'">
      <div>
        <h3>Monte seu pacote</h3>
        <p>Defina quanto gastar e quantas cervejas levar. Escolha por estilo, preço ou nota.</p>
        <span>{{ hasPremium ? 'Montar pacote' : 'Conhecer o montador' }} <span aria-hidden="true">→</span></span>
      </div>
    </RouterLink>
    <RouterLink class="promo optimize" :to="hasPremium ? '/premium#comparar' : '/premium#otimizador'">
      <div>
        <h3>Compare sua compra</h3>
        <p>Veja quanto você economiza ao dividir o pacote entre lojas, antes do frete.</p>
        <span>{{ hasPremium ? 'Comparar preços' : 'Conhecer o otimizador' }} <span aria-hidden="true">→</span></span>
      </div>
      <img src="/rota-comparar.jpg" width="360" height="240" alt="" loading="lazy">
    </RouterLink>
  </aside>
</template>

<style scoped>
.promos { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:4px 0 23px; }
.promo { position:relative; isolation:isolate; display:flex; align-items:center; min-height:146px; padding:19px clamp(15px,3vw,30px); border-radius:12px; overflow:hidden; text-decoration:none; transition:box-shadow .16s ease; }
.promo:hover { box-shadow:0 6px 16px #16362d27; }
.promo:focus-visible { outline:3px solid #9a5d19; outline-offset:3px; }
.promo h3 { margin:0 0 6px; font:700 clamp(1.43rem,2.4vw,2rem)/1 Georgia,serif; letter-spacing:-.04em; }
.promo p { margin:0 0 10px; max-width:32ch; font-size:.88rem; line-height:1.36; }
.promo div > span { font-size:.82rem; font-weight:800; text-decoration:underline; text-underline-offset:3px; }
.bundle { color:#fff9eb; background:#15342a; border:1px solid #214636; }
.bundle::before { content:""; position:absolute; inset:0; z-index:-1; background:linear-gradient(90deg,#15342af7 8%,#15342add 55%,#15342a45 100%),url('/rota-cerveja-hero.jpg') right 59% / cover; }
.bundle h3 { color:#f6d893; }
.optimize { color:#263622; background:#f6dfa3; border:1px solid #e3c781; display:grid; grid-template-columns:minmax(0,1.3fr) minmax(100px,.7fr); gap:12px; }
.optimize img { display:block; width:100%; height:auto; border-radius:9px; object-fit:contain; aspect-ratio:3/2; }
@media(max-width:620px) { .promos { grid-template-columns:1fr; gap:8px; } .promo { min-height:0; padding-block:14px; } }
@media(prefers-reduced-motion:reduce) { .promo { transition:none; } }
</style>
