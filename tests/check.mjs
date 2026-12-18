import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
assert.match(html, /<title>Rota da Cerveja<\/title>/)
assert.match(html, /if\(!state.age\)/)
assert.match(html, /Dados simulados/)
assert.doesNotMatch(html, /(?:Estudio-2027|Cobertura-UX|Pesquisa-Rota-da-Cerveja)\.html/)
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
assert.ok(scripts.length)
for (const [,source] of scripts) new Script(source)
const navigation = html.match(/const \{i,name,pages,groups,emblem,tag\}=(.+)/)
const {pages} = JSON.parse(navigation[1].slice(0, navigation[1].lastIndexOf('}') + 1))
const routes = new Set(pages.map(([route]) => route))
assert.equal(routes.size,pages.length)
for (const key of ['inicio','catalogo','comparar','favoritos','alertas','cesta','privacidade']) {
  assert.ok(routes.has(key), key)
}
console.log(scripts.length,'scripts válidos,',routes.size,'entradas de navegação distintas.')
