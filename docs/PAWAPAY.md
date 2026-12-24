# Mobile Money : pawaPay en direct

1. Secrets Supabase (Edge Functions → Secrets) : `PAWAPAY_API_TOKEN`, puis `PAWAPAY_MODE=production` pour les vrais paiements.
   Sans `PAWAPAY_MODE=production`, l'environnement de test est utilisé et le bloc Mobile Money n'est visible que par les administrateurs.
   Le jeton et le mode vont ensemble : un jeton de test ne marche pas en production, et inversement.
2. `supabase db push` (migration 34), puis déployer `payment-init`, `payment-webhook` et `admin`.
   `payment-init` garde la vérification JWT active (ne pas utiliser `--no-verify-jwt`).
3. Adresse de notification pawaPay : rien à régler. Le compte n'en accepte qu'une, déjà utilisée par DSF-IA.
   BoursafrikIA relit chaque paiement chez pawaPay au retour du client, puis toutes les 3 minutes tant qu'il est en attente.
4. Les pays et opérateurs affichés viennent du compte pawaPay (`/v2/active-conf`) : un pays activé chez pawaPay apparaît tout seul.
