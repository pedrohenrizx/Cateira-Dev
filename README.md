# Verificador de Ingressos — Cinema

Um projeto full‑stack (frontend + backend) para emitir e verificar ingressos de cinema, com suporte a:
- Assinatura assimétrica (RS256 / JWS) para verificação offline segura.
- Compatibilidade com esquema legado HMAC (code:signature).
- Verificação atômica para evitar double‑scan (condição de corrida).
- Leitura de QR via câmera no frontend (PWA-friendly).
- Segurança básica no backend (helmet, rate‑limit, CORS).
- Endpoint público para fornecer a chave pública (verificadores offline).

Este README explica arquitetura, como rodar o projeto localmente, variáveis de ambiente, endpoints principais, exemplos de uso e recomendações de segurança.

---

## Sumário

- Visão geral
- Arquitetura
- Pré-requisitos
- Instalação e execução rápida
  - Backend
  - Frontend
- Variáveis de ambiente importantes
- Endpoints da API (exemplos)
- Formatos de token suportados
- Gerar chaves RSA (RS256)
- Seed / criação de ingresso de teste
- Boas práticas de segurança
- Próximos passos recomendados
- Troubleshooting

---

## Visão geral

O servidor (Node.js + Express + MongoDB) emite ingressos assinados e os guarda no banco. Ingressos podem ser:

- Legacy (HMAC): token no formato `CODE:SIGNATURE` (assinatura HMAC-SHA256 do código) — útil para compatibilidade.
- Moderno (RS256/JWT): token JWS (JWT) assinado com uma chave RSA privada; verificadores (apps de portaria) podem verificar localmente usando a chave pública.

A verificação é feita de forma atômica no banco (findOneAndUpdate condicional) para garantir que um ingresso só seja validado/consumido uma vez.

O frontend (React + Vite + Tailwind) permite colar o token ou escanear o QR pela câmera para verificar.

---

## Arquitetura

- Frontend: React (Vite) + TailwindCSS + `react-qr-reader`
- Backend: Node.js + Express + MongoDB + Mongoose
- Assinatura: RS256 (JWT) preferencial; HMAC-SHA256 compatível
- Logs: pino (configurável via env)

---

## Pré-requisitos

- Node.js >= 18
- npm
- MongoDB (local ou Atlas)
- (Opcional) OpenSSL para geração de chaves RSA

---

## Instalação e execução rápida

Clone o repositório e siga os passos abaixo:

Backend
1. Entre na pasta `backend`:
   ```
   cd backend
   ```
2. Copie o arquivo de exemplo de variáveis de ambiente:
   ```
   cp .env.example .env
   ```
   Edite `.env` (MONGO_URI etc.). Se for usar RS256, configure `PRIVATE_KEY_PATH` e `PUBLIC_KEY_PATH` ou defina `PRIVATE_KEY`/`PUBLIC_KEY` diretamente no `.env`.
3. Instale dependências:
   ```
   npm install
   ```
4. (Opcional) Rode o seed para criar um ingresso de teste:
   ```
   npm run seed
   ```
   O seed imprime o token gerado (ou o `code:signature`).
5. Rode o servidor:
   ```
   npm run dev
   ```
   O servidor expõe a API em `http://localhost:4000/api` por padrão.

Frontend
1. Entre na pasta `frontend`:
   ```
   cd frontend
   ```
2. Copie e ajuste a variável de ambiente:
   ```
   cp .env.example .env
   ```
3. Instale dependências:
   ```
   npm install
   ```
4. Rode a aplicação:
   ```
   npm run dev
   ```
5. Abra `http://localhost:5173` no navegador.

---

## Variáveis de ambiente (backend)

As variáveis de ambiente mais importantes (veja `backend/.env.example`):

- MONGO_URI — URI do MongoDB (ex: `mongodb://localhost:27017/ticket-auth`)
- HMAC_SECRET — segredo usado para gerar/verificar HMAC (legacy)
- ADMIN_KEY — chave simples (compatibilidade) para criar tickets via API (usar JWT admin em produção)
- ADMIN_JWT_SECRET — (opcional) secret para tokens admin
- PRIVATE_KEY_PATH / PRIVATE_KEY — chave privada RSA (PEM) usada para assinar JWT (RS256)
- PUBLIC_KEY_PATH / PUBLIC_KEY — chave pública RSA (PEM) para distribuição
- PORT — porta do backend (padrão 4000)
- FRONTEND_ORIGIN — origem permitida via CORS (ex: `http://localhost:5173`)
- RATE_LIMIT_WINDOW_MS / RATE_LIMIT_MAX — configurações de rate limiting
- LOG_LEVEL — nível do pino (ex: `info`, `debug`)

Frontend
- VITE_API_BASE — URL base da API (ex: `http://localhost:4000/api`)

---

## Endpoints principais

- Healthcheck
  - GET /healthz
  - Retorna: `{ ok: true }`

- Criar ingresso (admin)
  - POST /api/tickets/create
  - Headers:
    - `x-admin-key: <ADMIN_KEY>` (ou Authorization: Bearer <admin-jwt>)
  - Body (JSON):
    - `code` (opcional) — se não enviar, servidor gera
    - `movie`, `seat`, `showTime`, `purchaser` (opcionais)
    - `useRS256` (boolean) — solicita que o servidor use RS256 (se disponível)
  - Resposta:
    - `{ ticket: {...}, token: "<JWT>" }` (RS256) ou `{ token: "CODE:SIGNATURE" }` (HMAC)

Exemplo curl (legacy HMAC):
```
curl -X POST http://localhost:4000/api/tickets/create \
  -H "Content-Type: application/json" \
  -H "x-admin-key: SUA_ADMIN_KEY" \
  -d '{"code":"ABC123","movie":"Matrix","seat":"B4"}'
```

Exemplo curl (RS256):
```
curl -X POST http://localhost:4000/api/tickets/create \
  -H "Content-Type: application/json" \
  -H "x-admin-key: SUA_ADMIN_KEY" \
  -d '{"code":"ABC123","movie":"Matrix","seat":"B4","useRS256":true}'
```

- Verificar ingresso
  - POST /api/tickets/verify
  - Body (JSON):
    - `token` (preferido) — aceita JWT (contain `.`) ou `CODE:SIGNATURE`
    - ou `code` e `signature`
    - `markUsed` (boolean) — default `true` (marcar ingresso como usado)
  - Resposta:
    - `{ valid: true, reason: 'ingresso válido', ticket: {...} }`
    - ou `{ valid: false, reason: '...' }`

Exemplo (JWT):
```
curl -X POST http://localhost:4000/api/tickets/verify \
  -H "Content-Type: application/json" \
  -d '{"token":"<TOKEN_JWT>","markUsed":true}'
```

Exemplo (legacy):
```
curl -X POST http://localhost:4000/api/tickets/verify \
  -H "Content-Type: application/json" \
  -d '{"token":"ABC123:deadbeef...","markUsed":true}'
```

- Obter chave pública (para verificadores offline)
  - GET /api/keys/public
  - Retorna chave pública PEM como texto (status 200) ou 404 se não configurada.

---

## Formatos de token suportados

1. JWT / JWS (RS256)
   - Token padrão de formato JWT (contém pontos `.`).
   - O payload inclui pelo menos `code` e outros dados do ingresso.
   - Verificação offline possível usando a chave pública.

2. Legacy (HMAC)
   - Formato: `CODE:SIGNATURE` onde `SIGNATURE = HMAC_SHA256(code, HMAC_SECRET)`
   - Útil para compatibilidade com sistemas anteriores.

Observação: o servidor também armazena o token/JWT no banco e exige que o token verificado seja o mesmo salvo no DB — isso evita aceitar JWTs criados externamente com a mesma payload.

---

## Gerar chaves RSA (para RS256)

Gere um par de chaves RSA 2048 bits (local para desenvolvimento):

```
# Gera chave privada
openssl genpkey -algorithm RSA -out private.pem -pkeyopt rsa_keygen_bits:2048

# Extrai chave pública
openssl rsa -pubout -in private.pem -out public.pem
```

- Configure `PRIVATE_KEY_PATH=./keys/private.pem` e `PUBLIC_KEY_PATH=./keys/public.pem` no `.env`.
- **Nunca** versionar `private.pem`. Use um secret manager (Vault, Secrets Manager, GitHub Secrets) em produção.

---

## Seed / ingresso de teste

Rode o seed para criar um ingresso de teste:

```
cd backend
npm run seed
```

O script imprimirá:
- code
- token (JWT) se RS256 estiver disponível
- ou `code` e `signature` e `code:signature` para geração de QR

Use esse token no frontend para testar verificação.

---

## Boas práticas de segurança

- Mantenha `PRIVATE_KEY` somente em um secret manager; não comite em repositório.
- Use autenticação real para administração (login + JWT com rotação e 2FA) em vez de `x-admin-key`.
- Proteja endpoints sensíveis com TLS/HTTPS em produção.
- Use short‑lived tokens se for aceitável; implemente lista de revogação (blacklist) sincronizável para verificação offline.
- Monitore logs (pino, Sentry) e configure rate limiting/IDS.
- Rotacione chaves: implemente `kid` e um endpoint JWKS (`/.well-known/jwks.json`) para suportar rotação sem downtime.

---

## Próximos passos recomendados

- Implementar JWKS e rotação de chaves (endpoint bem conhecido).
- Implementar blacklist/replicação (Redis) para revogação offline.
- Criar painel administrativo (UI) com autenticação, geração de tickets em lote e registros auditáveis.
- Dockerize (Dockerfile / docker-compose) e configurar CI/CD (GitHub Actions).
- Adicionar testes automatizados (unit/integration/e2e).
- Fazer hardening final e auditoria de segurança.

---

## Troubleshooting rápido

- Erro: `PRIVATE_KEY not available` — verifique `PRIVATE_KEY` ou `PRIVATE_KEY_PATH` no `.env` (ou comente `useRS256`).
- Erro: `ingresso já utilizado` — o ticket já foi marcado como usado (verificação atômica). Para testes, gere um novo ticket via seed ou endpoint de criação.
- CORS bloqueado no frontend — ajuste `FRONTEND_ORIGIN` no backend `.env`.
- Problemas de conexão com Mongo — verifique `MONGO_URI` e se o MongoDB está rodando.

---
