# Checklist sandbox Mercado Pago

Usá este listado cuando tengas `MP_ACCESS_TOKEN` de prueba y las Edge Functions deployadas.

## Prep

- [ ] Ejecutar `023_mercadopago_billing.sql`
- [ ] `supabase secrets set` (`MP_ACCESS_TOKEN`, `MP_BACK_URL`, `MP_TRANSACTION_AMOUNT`, `MP_SANDBOX=true`, opcional `MP_WEBHOOK_SECRET`)
- [ ] Deploy `create-mp-subscription` y `pos-mp-webhook` con `--no-verify-jwt` (proyecto Niva unificado)
- [ ] Webhook URL en el panel MP apuntando a `.../functions/v1/pos-mp-webhook?secret=...` (secret: `POS_MP_WEBHOOK_SECRET`)
- [ ] Negocio de prueba con email de recuperación

## Flujos

- [ ] Trial → Suscribirme → redirect MP → pago test → return `?billing=return`
- [ ] Trial vencido → cobro bloqueado hasta suscribirse (sin plan Free)
- [ ] Webhook activa `plan=pro` y `subscription_ends_at` (no solo el return)
- [ ] Reenviar el mismo webhook → `billing_events` idempotente (`duplicate`)
- [ ] Modal de vencimiento / Pro! → Renovar con Mercado Pago
- [ ] Cancelar en MP → `subscription_status` cancelled/paused; al vencer, ventas bloqueadas
- [ ] Sin email de negocio → error claro pidiendo Configuración → General

## Comando local de helpers

```bash
deno run supabase/functions/_shared/mp_test.ts
```
