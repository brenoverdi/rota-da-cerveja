// Bind one immutable release per HTTP request, including the Redis cache key.
const { withPreviewRelease } = require('./src/services/catalog/catalog-release')
process.env.ROTA_CATALOG_REDIS_URL = process.env.REDIS_URL || process.env.KV_URL
const production = process.env.VERCEL_ENV === 'production'
process.env.FRONTEND_URL = production ? 'https://www.rotadacerveja.beer' : 'https://' + process.env.VERCEL_URL
process.env.ROTA_PUBLIC_URL = process.env.FRONTEND_URL
process.env.EMAIL_FROM ||= production ? 'Rota da Cerveja <conta@rotadacerveja.beer>' : 'Rota da Cerveja <onboarding@resend.dev>'
// Never serve a sandbox checkout to customers or use live billing on a preview.
// The original variables are shared with Preview. Switch the live pair together,
// without having to replace either of the sandbox credentials during activation.
if (production && ('ROTA_STRIPE_LIVE_SECRET_KEY' in process.env || 'ROTA_STRIPE_LIVE_PRICE_ID' in process.env)) {
  process.env.ROTA_STRIPE_SECRET_KEY = process.env.ROTA_STRIPE_LIVE_SECRET_KEY || ''
  process.env.ROTA_STRIPE_PRICE_ID = process.env.ROTA_STRIPE_LIVE_PRICE_ID || ''
}
const allowedKey = production ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/
if (!allowedKey.test(process.env.ROTA_STRIPE_SECRET_KEY || '') ||
    (production && !process.env.ROTA_STRIPE_WEBHOOK_SECRET?.startsWith('whsec_'))) {
  delete process.env.ROTA_STRIPE_SECRET_KEY
}
process.env.ROTA_STRIPE_RETURN_URL = process.env.FRONTEND_URL
require('reflect-metadata')
require('express-async-errors')
const express = require('express')
const app = express()
app.set('trust proxy', 1)
app.use(require('helmet')())
app.use('/api', require('./src/modules/billing/routes').default)
app.use(async (req, res, next) => {
  // Guias e regras de rastreamento são estáticos e continuam disponíveis durante a atualização do catálogo.
  if (/^\/api\/(auth|users)(\/|$)/.test(req.path) || /^\/guias(\/|$)/.test(req.path) || req.path === '/robots.txt') return next()
  await withPreviewRelease(next)
})
app.use('/api/admin', require('./src/modules/backoffice/routes').default)
app.use(express.json({limit:'256kb'}))
app.use('/api', require('./src/modules/auth/auth.route').default)
app.use('/api', require('./src/modules/users/users.route').default)
app.use('/api', require('./src/modules/catalog/catalog.route').default)
app.use(require('./src/modules/seo/routes').default)
app.use(require('./src/middlewares/error.middleware').errorMiddleware)
module.exports = app
