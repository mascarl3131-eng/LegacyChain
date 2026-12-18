# Activation de LegacyChain Premium

Vérifier ces secrets côté serveur dans chaque environnement Vercel. Utiliser des clés de test pour la préproduction et des clés distinctes pour la production.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `SUPABASE_SERVICE_ROLE_KEY`

## 1. Supabase

Exécuter le fichier suivant dans le SQL Editor du projet Supabase :

`supabase/migrations/20260620_premium_entitlements.sql`

Copier ensuite la clé `service_role` depuis les paramètres API du projet et l’ajouter à Vercel
sous le nom `SUPABASE_SERVICE_ROLE_KEY`. Cette clé ne doit jamais commencer par `VITE_`.

## 2. Stripe

Ajouter la clé secrète Stripe à Vercel sous le nom `STRIPE_SECRET_KEY`.

Créer un endpoint webhook Stripe :

`${APP_URL}/api/stripe-webhook`

Événements à écouter :

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `charge.refunded`
- `refund.updated`
- `charge.dispute.created`

Copier le secret de signature du webhook dans `STRIPE_WEBHOOK_SECRET`.

## 3. Prix

Le prix est actuellement configuré à **9,99 EUR, paiement unique** :

- `PREMIUM_PRICE_CENTS=999`
- `PREMIUM_CURRENCY=eur`

En cas de prix ou de devise incompatibles, le serveur bloque le nouveau paiement avec une réponse HTTP 503. Toute évolution tarifaire doit aligner ces variables, le contrôle de l’API, les traductions et les métadonnées du site.

Définir `APP_URL` sur l’origine HTTPS de l’application dans chaque environnement. Les invitations et le retour de paiement dépendent de cette valeur. Autoriser aussi cette origine dans la configuration OAuth de Supabase.

## 4. Vérification

1. Lancer `npm test` avec Node 22.23 ou compatible et Chromium installé pour Playwright. Le test Stripe utilise des simulations locales.
2. Sur une préproduction isolée, confirmer que la migration est appliquée et que les secrets de test correspondent à cet environnement.
3. Se connecter avec Google, ouvrir Premium et effectuer un paiement de test. Vérifier la réception du webhook et le statut `active` dans `premium_entitlements`.
4. Vérifier que les droits persistent après reconnexion, puis contrôler le refus de paiement, l’annulation et le remboursement de test.
