# Activation de LegacyChain Premium

Vérifier ces secrets côté serveur dans chaque environnement Vercel. Utiliser des clés de test pour la préproduction et des clés distinctes pour la production.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `SUPABASE_SERVICE_ROLE_KEY`

Sur Vercel, seule la production accepte une clé live. En dehors de Vercel, le mode réel exige STRIPE_MODE=live. Pour les tests, utiliser une clé de test et une base Supabase locale ou un projet de test distinct. Sur une base distante, définir STRIPE_TEST_SUPABASE_URL avec la même URL que SUPABASE_URL dans cet environnement isolé. Ne jamais indiquer la base de production dans cette variable. Les clés et le secret de signature doivent correspondre au même environnement.

## 1. Supabase

Appliquer les migrations manquantes dans cet ordre, après la création des familles.

1. `supabase/migrations/20260620_premium_entitlements.sql`
2. `supabase/migrations/20260708_family_books.sql`
3. `supabase/migrations/20261219_premium_books_realtime.sql`

4. `supabase/migrations/202612200001_premium_payments.sql`

La troisième migration réserve les livres à l’API qui vérifie le droit Premium et la famille. Vérifier que la publication `supabase_realtime` inclut `public.premium_entitlements`. Après remboursement, laisser le livre ouvert et vérifier sa fermeture sans interaction. Si Realtime est indisponible, l’onglet visible vérifie le droit toutes les cinq secondes.

La quatrième migration ajoute une réservation de paiement par compte et un historique par session Stripe. La fonction serveur `record_premium_purchase` importe le droit existant à la première opération sur le compte, sous verrou. Aucun paiement existant ne doit être supprimé pendant la bascule. Vérifier dans l’historique Supabase avant de lancer une migration déjà appliquée.

Copier ensuite la clé `service_role` depuis les paramètres API du projet et l’ajouter à Vercel
sous le nom `SUPABASE_SERVICE_ROLE_KEY`. Cette clé ne doit jamais commencer par `VITE_`.

## 2. Stripe

Ajouter la clé secrète Stripe à Vercel sous le nom `STRIPE_SECRET_KEY`.

Créer un endpoint webhook Stripe :

`${APP_URL}/api/stripe-webhook`

Événements à écouter :

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `charge.refunded`
- `refund.created`
- `refund.updated`
- `charge.dispute.created`
- `charge.dispute.closed`

Copier le secret de signature du webhook dans `STRIPE_WEBHOOK_SECRET`.

## 3. Prix

Le prix est actuellement configuré à **9,99 EUR, paiement unique** :

- `PREMIUM_PRICE_CENTS=999`
- `PREMIUM_CURRENCY=eur`

En cas de prix ou de devise incompatibles, le serveur bloque le nouveau paiement avec une réponse HTTP 503. Toute évolution tarifaire doit aligner ces variables, le contrôle de l’API, les traductions et les métadonnées du site.

Les anciennes sessions non versionnées de 10 USD et les achats de 9,99 EUR sont reconnus. Vérifier les autres montants et les paiements différés dans Stripe avant bascule. Expirer les anciennes sessions encore ouvertes pour éviter le chevauchement avec les nouvelles réservations. Un paiement Premium signé dont le montant ou les métadonnées du PaymentIntent divergent exige une vérification manuelle et provoque une erreur du webhook. Les codes promotionnels sont désactivés pour les nouveaux paiements pour éviter une commande à zéro sans PaymentIntent.

Un remboursement réussi, même partiel, invalide uniquement l’achat concerné. Un autre achat valide maintient le droit. Un litige suspend l’achat jusqu’à confirmation de gain par Stripe. Un remboursement reste définitif. Tester avec un compte hors fondateur, qui ne dispose pas de la dérogation Premium.

Définir `APP_URL` sur l’origine HTTPS de l’application dans chaque environnement. Les invitations et le retour de paiement dépendent de cette valeur. Autoriser aussi cette origine dans la configuration OAuth de Supabase.

## 4. Vérification

1. Lancer `npm test` avec Node 22.23 ou une version 24 compatible et Chromium installé pour Playwright. Le test Stripe utilise des simulations locales.
2. Sur une préproduction isolée, confirmer que la migration est appliquée et que les secrets de test correspondent à cet environnement.
3. Se connecter avec Google, ouvrir Premium et effectuer un paiement de test. Vérifier la réception du webhook et le statut `active` dans `premium_entitlements`.
4. Vérifier que les droits persistent après reconnexion, puis contrôler le refus de paiement, l’annulation et le remboursement de test.
5. Tester deux ouvertures simultanées, la reprise après expiration et un litige gagné. Vérifier les réponses HTTP de livraison des neuf événements Stripe et la fermeture du Livre sans rechargement.
6. Après publication, recharger les anciens clients avant une sauvegarde du Livre. Le serveur exige la version `expectedUpdatedAt` et refuse les conflits (409), les clients sans version (428) et les champs dépassant 3 000 unités UTF-16 (422).
