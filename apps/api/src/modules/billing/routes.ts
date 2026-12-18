import { Router, raw } from 'express';
import { acceptStripeWebhook } from './use-cases/stripe-webhook';

const router = Router();

router.post('/billing/stripe/webhook', raw({ type: 'application/json', limit: '256kb', inflate: false }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  await acceptStripeWebhook(req.body, req.get('Stripe-Signature'));
  res.sendStatus(204);
});

export default router;
