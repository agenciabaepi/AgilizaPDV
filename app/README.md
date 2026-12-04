# Agiliza PDV — app (Expo)

App de gestão do Agiliza PDV: dashboard, vendas, produtos (consulta, edição, leitor de código de barras) e contas a pagar/receber.
Mesma base do Portal Ilhabela (Expo SDK 58, expo-router, React Query).

- Login: `POST https://agilizapdv.app/api/auth/login-painel` (mesmo acesso do painel). O token (12 h, renovado sozinho) fica no chaveiro do aparelho.
- Dados: Supabase direto, com o token do login (role `authenticated` + `empresa_id`), igual ao painel web.
- Regras de escrita copiadas do painel: histórico de preço, ajuste de estoque como movimento `AJUSTE`, pagamento com sangria no caixa aberto, recebimento só com caixa aberto.

## Rodar

Precisa de Node 22+ (`nvm use 22`).

```bash
npm install
npx expo start        # i = simulador iOS, a = Android
```

Builds: `eas build -p ios --profile preview` (rodar `eas init` uma vez para criar o projeto no Expo).
