// The same entry policy covers Vue and server-rendered guides and product pages.
(() => {
  const ageKey = 'rota.age.v1', consentKey = 'rota.cookies.v1'
  const day = 86400000
  const get = key => { try { return JSON.parse(localStorage.getItem(key)) } catch { return null } }
  const set = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* session only */ } }
  const root = document.documentElement
  const path = location.pathname.replace('.html','').replace(/\/$/, '')
  if (!['','/index','/catalogo','/demo/catalog'].includes(path) || new URLSearchParams(location.search).has('rotulo')) {
    document.querySelector('.rota-intro')?.remove()
  }
  const info = ['/termos-de-uso','/politica-de-privacidade','/acesso-restrito'].includes(path)
  function element(tag, html) {
    const node = document.createElement(tag)
    node.className = 'rota-policy'
    node.innerHTML = html
    document.body.append(node)
    return node
  }
  const footer = element('footer', `
    <p><strong>Beba com moderação</strong> · Venda e consumo proibidos para menores de 18 anos</p>
    <p>A Rota da Cerveja compara preços. Não vendemos bebidas. A compra é concluída na loja escolhida.</p>
    <nav aria-label="Contato e políticas">
      <a href="mailto:contato@rotadacerveja.beer">contato@rotadacerveja.beer</a>
      <a href="/parcerias">Parcerias com lojas</a>
      <a href="/termos-de-uso">Termos de Uso</a>
      <a href="/politica-de-privacidade">Política de Privacidade</a>
      <button type="button">Configurar cookies</button>
    </nav>`)
  if (path === '/acesso-restrito') { footer.remove(); return }
  function cookies() {
    if (document.getElementById('rota-consent')) return
    const box = element('aside','<strong>Suas preferências</strong><p>Usamos armazenamento essencial para idade, sessão e segurança. Você escolhe se quer lembrar os filtros de busca neste dispositivo. <a href="/politica-de-privacidade">Saiba mais</a></p><label hidden><input type="checkbox"> Lembrar filtros de busca</label><nav><button>Aceitar</button><button>Configurar</button><button>Rejeitar não essenciais</button></nav>')
    box.id = 'rota-consent'
    box.setAttribute('aria-label','Preferências de cookies')
    const [yes,config,no] = box.querySelectorAll('button')
    const input = box.querySelector('input')
    input.checked = !!get(consentKey)?.preferences
    function save(preferences) {
      set(consentKey,{preferences,until:Date.now()+180*day})
      if (!preferences) { try { localStorage.removeItem('rota.filters') } catch {} }
      box.remove()
    }
    yes.onclick = () => save(true)
    no.onclick = () => save(false)
    config.onclick = () => {
      if (!input.parentElement.hidden) return save(input.checked)
      input.parentElement.hidden = false
      config.textContent = 'Salvar escolhas'
      input.focus()
    }
  }
  footer.querySelector('button').onclick = cookies
  function enter() {
    root.removeAttribute('data-age-check')
    window.dispatchEvent(new Event('rota-ready'))
    if (!(get(consentKey)?.until > Date.now())) cookies()
  }
  if (info) {root.removeAttribute('data-age-check');return}
  const expires = get(ageKey)
  if (Number.isSafeInteger(expires) && expires > Date.now() && expires <= Date.now()+30*day) return enter()
  const gate = element('dialog','<span>ROTA DA CERVEJA</span><h1 id="age-title">Você tem 18 anos ou mais?</h1><p>Este conteúdo é destinado exclusivamente a adultos. Sua escolha de acesso vale por 30 dias neste dispositivo.</p><button>Sim, tenho 18 anos ou mais</button><button>Menor de 18 anos</button><a href="/politica-de-privacidade">Política de Privacidade</a>')
  gate.setAttribute('aria-labelledby','age-title')
  gate.oncancel = e => e.preventDefault()
  const [yes,no] = gate.querySelectorAll('button')
  yes.onclick = () => {set(ageKey,Date.now()+30*day);gate.close();gate.remove();enter()}
  no.onclick = () => {set(ageKey,null);location.replace('/acesso-restrito')}
  gate.showModal()
})()
