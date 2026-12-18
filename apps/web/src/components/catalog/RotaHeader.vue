<template>
  <header class="rota-header">
    <div class="rota-header-inner">
      <RouterLink class="rota-header-brand" to="/catalogo">
        <img width="40" height="40" src="/rota-lupulo.png" alt="">
        <span>Rota da Cerveja</span>
      </RouterLink>
      <nav class="rota-header-nav" aria-label="Principal">
        <a class="rota-nav-button" href="/guias">Guias</a>
        <slot>
          <a class="rota-nav-button" href="/lojas">Lojas</a>
        </slot>
        <RouterLink class="rota-nav-button" to="/premium">Premium <span aria-hidden="true">↗</span></RouterLink>
        <RouterLink class="rota-nav-button" to="/conta">Minha conta</RouterLink>
      </nav>
    </div>
  </header>
</template>
