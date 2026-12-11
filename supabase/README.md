# Supabase

## 1. Crear el proyecto

1. Entrá a [supabase.com/dashboard](https://supabase.com/dashboard)
2. New project → elegí nombre, contraseña de la DB y región

## 2. Crear tablas y funciones

En **SQL Editor**, ejecutá en orden los archivos de `migrations/` (`001` … `023`) y, si querés datos de ejemplo, `seed.sql`.

## 3. Conectar la app

1. Project Settings → API
2. Copiá **Project URL** y **anon public**
3. En la raíz del repo:

```bash
cp .env.example .env.local
```

4. Completá:

```env
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

5. Reiniciá el front:

```bash
npm run dev
```

## 4. Recuperación de contraseña (Resend)

La función Edge `reset-staff-pin` genera una **contraseña nueva** (alfanumérica) y la envía al email del admin.

1. Creá cuenta en [resend.com](https://resend.com) (free: 100 emails/día, 3.000/mes).
2. Verificá un dominio o usá `onboarding@resend.dev` solo para pruebas.
3. Deploy de la función:

```bash
npx supabase functions deploy reset-staff-pin --no-verify-jwt
```

`--no-verify-jwt` es necesario: la recuperación de contraseña se usa **antes** de iniciar sesión.

4. Secrets (nunca en el frontend):

```bash
supabase secrets set RESEND_API_KEY=re_xxx
supabase secrets set RESEND_FROM="Ventas <onboarding@resend.dev>"
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente en la función.

5. Ejecutá también `migrations/013_pin_reset_email.sql` si todavía no está.

## 5. Suscripción Pro (Mercado Pago)

Checkout hospedado + webhooks. El front solo abre el `init_point`; **Pro se activa por webhook**, no por el return URL.

### 5.1 Cuenta y plan

1. Creá una app en [Mercado Pago Developers](https://www.mercadopago.com.ar/developers/es/docs/subscriptions/overview) (credenciales de prueba y producción).
2. (Opcional) Creá un plan mensual con `supabase/scripts/create-mp-preapproval-plan.sh` y guardá el `id`.
3. Si no usás plan asociado, la función crea un `preapproval` pending con `MP_TRANSACTION_AMOUNT` (default 9990 ARS).

### 5.2 Deploy de funciones

```bash
npx supabase functions deploy create-mp-subscription --no-verify-jwt
npx supabase functions deploy pos-mp-webhook --no-verify-jwt
npx supabase functions deploy sync-mp-subscription --no-verify-jwt
npx supabase functions deploy cancel-mp-subscription --no-verify-jwt
```


### 5.3 Secrets

```bash
supabase secrets set MP_ACCESS_TOKEN=TEST-xxx
# Sin ?query: MP agrega ?preapproval_id=... al volver (evitar ?billing=return?preapproval_id=)
supabase secrets set MP_BACK_URL="https://punto-de-venta-three-cyan.vercel.app/"
supabase secrets set MP_TRANSACTION_AMOUNT=9990
supabase secrets set MP_SANDBOX=true
# En sandbox, el email del negocio (real) NO sirve: usá un comprador de prueba de MP
# supabase secrets set MP_TEST_PAYER_EMAIL="TESTUSER_EMAIL@testuser.com"
# Opcional: plan asociado
# supabase secrets set MP_PREAPPROVAL_PLAN_ID=...
# Opcional: proteger el webhook (?secret=... o header x-webhook-secret)
# supabase secrets set MP_WEBHOOK_SECRET=un-secreto-largo
```


### 5.4 Webhook en el panel MP

URL (ajustá el project ref):

`https://<project-ref>.supabase.co/functions/v1/pos-mp-webhook?secret=TU_POS_MP_WEBHOOK_SECRET`

> **Niva unificado:** POS y Turnos comparten el proyecto `tyjyffdndinwrmzjtfvu`.
> Ver `turnero-saas/supabase/NIVA_UNIFIED_DB.md`.

Topics: `subscription_preapproval`, `subscription_authorized_payment` (y payment si aparece).

### 5.5 Migración

Ejecutá `migrations/023_mercadopago_billing.sql`.

### 5.6 Checklist sandbox

1. Negocio en Trial (o Pro) con email de recuperación cargado.
2. Admin → Suscribirme → redirect a MP → pagar con usuario de prueba.
3. Volver a `?billing=return` → la app refresca; Pro debe activarse cuando llega el webhook.
4. Renovar desde el modal de vencimiento.
5. Reenviar el mismo webhook → `billing_events` no duplica efecto.
6. Cancelar en MP → `subscription_status` paused/cancelled; al vencer la fecha, ventas bloqueadas (`022`).

## Qué guarda dónde

| Dato | Dónde |
|------|--------|
| Negocios | Supabase `businesses` |
| Productos | Supabase `products` |
| Ventas e ítems | Supabase `sales` + `sale_items` |
| Configuración del POS | Supabase `pos_settings` |
| Ticket abierto | `localStorage` de esa caja |
| Email recuperación admin | `businesses.email` / `staff.email` |
| Suscripciones MP | `billing_subscriptions` + `billing_events` |
| Plan / vencimiento | `businesses.plan`, `subscription_ends_at`, `subscription_status` |

El cobro usa la función `checkout_sale` para descontar stock y grabar el ticket en una sola transacción.
